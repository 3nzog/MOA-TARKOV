//! Keeping the app light next to the game.
//!
//! - Below-normal priority for the whole app: when the game and the app want
//!   the same core, the game gets it. The WebView2 processes the app starts
//!   (browser, renderer, GPU) inherit it, so this runs before the first window.
//! - A small async runtime: the network tasks (party, link, phone) wait on
//!   sockets almost all the time; two worker threads serve them, instead of one
//!   per logical core (12 on a 6-core i5) sleeping for nothing.
//! - While a window is hidden (tray, the game PC's relay) WebView2 is asked to
//!   drop the memory it can (decoded images, caches, GPU tiles); back to normal
//!   when it shows again.

/// Async worker threads (blocking work goes to `spawn_blocking`'s own pool).
pub const ASYNC_WORKERS: usize = 2;

/// First thing in `main`, before any window or thread.
pub fn lower_priority() {
    #[cfg(windows)]
    {
        use windows::Win32::System::Threading::{GetCurrentProcess, SetPriorityClass, BELOW_NORMAL_PRIORITY_CLASS};
        // SAFETY: the pseudo handle of this process; nothing else is passed.
        if let Err(e) = unsafe { SetPriorityClass(GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS) } {
            eprintln!("[perf] priority unchanged: {e}");
        }
    }
}

/// Gives Tauri a runtime with `ASYNC_WORKERS` threads (before the builder runs).
pub fn small_runtime() {
    match tokio::runtime::Builder::new_multi_thread()
        .worker_threads(ASYNC_WORKERS)
        .thread_name("moa-async")
        .enable_all()
        .build()
    {
        Ok(rt) => {
            // Lives as long as the app.
            let rt: &'static tokio::runtime::Runtime = Box::leak(Box::new(rt));
            tauri::async_runtime::set(rt.handle().clone());
        }
        Err(e) => eprintln!("[perf] default async runtime: {e}"),
    }
}

/// Hidden → WebView2 keeps as little memory as it can; shown → normal.
pub fn webview_memory_low<R: tauri::Runtime>(webview: &tauri::WebviewWindow<R>, low: bool) {
    #[cfg(windows)]
    {
        let _ = webview.with_webview(move |w| {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
            };
            use windows::core::Interface;
            let level = if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
            // SAFETY: COM calls on the webview's own thread (with_webview runs there).
            unsafe {
                if let Ok(core) = w.controller().CoreWebView2() {
                    // Older WebView2 runtimes lack the interface: nothing to do.
                    if let Ok(v19) = core.cast::<ICoreWebView2_19>() {
                        let _ = v19.SetMemoryUsageTargetLevel(level);
                    }
                }
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (webview, low);
}

/// The page tells when it is hidden or shown (document visibility, the relay
/// hiding itself).
#[tauri::command]
pub fn webview_memory(webview: tauri::WebviewWindow, low: bool) {
    webview_memory_low(&webview, low);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_runtime_runs_tasks_on_few_threads() {
        let rt = tokio::runtime::Builder::new_multi_thread().worker_threads(ASYNC_WORKERS).enable_all().build().unwrap();
        let names = rt.block_on(async {
            let mut set = Vec::new();
            for _ in 0..32 {
                set.push(tokio::spawn(async { std::thread::current().id() }));
            }
            let mut ids = Vec::new();
            for h in set {
                ids.push(h.await.unwrap());
            }
            ids.sort_by_key(|i| format!("{i:?}"));
            ids.dedup();
            ids.len()
        });
        assert!(names <= ASYNC_WORKERS);
    }

    #[test]
    fn priority_can_be_lowered() {
        lower_priority();
        #[cfg(windows)]
        {
            use windows::Win32::System::Threading::{GetCurrentProcess, GetPriorityClass, BELOW_NORMAL_PRIORITY_CLASS};
            assert_eq!(unsafe { GetPriorityClass(GetCurrentProcess()) }, BELOW_NORMAL_PRIORITY_CLASS.0);
        }
    }
}

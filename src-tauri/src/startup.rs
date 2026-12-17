// Starting with Windows, waiting in the tray, and showing up when the game
// starts.
//
// - "Start with Windows": a value in the user's own Run key (HKCU, no admin),
//   read, written and removed with the registry API (microseconds, no reg.exe
//   process). It starts this .exe with `--bandeja`: no window, only the tray
//   icon.
// - The tray icon brings the window back (click, or "Abrir"); "Sair" closes
//   the app.
// - The game started: the log reader sees a new session folder appear in the
//   game's logs (EFT makes one each time it starts) and says "game-launched".
//   That event also goes to a linked second PC (link.rs), so both screens open
//   together. Nothing here looks at the game's process or memory.
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use winreg::enums::{HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE};
use winreg::RegKey;

/// The argument the Run key starts the app with.
pub const TRAY_ARG: &str = "--bandeja";
/// Under HKEY_CURRENT_USER.
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE: &str = "Tarkov MoA";
/// The event the log reader sends when the game starts.
pub const GAME_LAUNCHED: &str = "game-launched";

static TRAY_UP: AtomicBool = AtomicBool::new(false);

/// The tray icon is there: closing the window hides it in the tray.
pub fn tray_up() -> bool {
    TRAY_UP.load(Ordering::SeqCst)
}

/// The .exe a Run value starts ("\"C:\\…\\tarkov-companion.exe\" --bandeja").
pub fn run_target(value: &str) -> Option<PathBuf> {
    let v = value.trim();
    let path = match v.strip_prefix('"') {
        Some(rest) => &rest[..rest.find('"')?],
        None => v.split_whitespace().next()?,
    };
    (!path.is_empty()).then(|| PathBuf::from(path))
}

/// What to do with the Run value on start: the first run turns "start with
/// Windows" on (the app is meant to wait for the game); a value whose .exe is
/// gone (a moved or rebuilt folder) is pointed at this one; one turned off in
/// Settings stays off.
#[derive(Debug, PartialEq, Eq)]
pub enum RunFix {
    Leave,
    Write,
}

pub fn run_fix(current: Option<&str>, first_run: bool, target_exists: impl Fn(&Path) -> bool) -> RunFix {
    match current {
        None if first_run => RunFix::Write,
        None => RunFix::Leave,
        Some(v) => match run_target(v) {
            Some(p) if target_exists(&p) => RunFix::Leave,
            _ => RunFix::Write,
        },
    }
}

/// Applies `run_fix` once per start (marker file in the app's config folder).
pub fn apply_default(config_dir: &Path) {
    let Ok(exe) = std::env::current_exe() else { return };
    let marker = config_dir.join("startup-default-v1");
    let first_run = !marker.exists();
    let current = read_value(RUN_KEY, RUN_VALUE);
    if run_fix(current.as_deref(), first_run, |p| p.exists()) == RunFix::Write {
        if let Err(e) = write_value(RUN_KEY, RUN_VALUE, &run_command(&exe)) {
            eprintln!("[startup] start with Windows: {e}");
            return;
        }
    }
    if first_run {
        let _ = std::fs::create_dir_all(config_dir);
        let _ = std::fs::write(&marker, b"1");
    }
}

/// Started by Windows at log-in: stay in the tray.
pub fn started_in_tray() -> bool {
    std::env::args().any(|a| a == TRAY_ARG)
}

/// For the opening animation: it never plays when Windows started the app
/// hidden in the tray (not at boot, not when the window is shown later).
#[tauri::command]
pub fn startup_in_tray() -> bool {
    started_in_tray()
}

/// What the Run value holds for this .exe.
pub fn run_command(exe: &Path) -> String {
    format!("\"{}\" {TRAY_ARG}", exe.display())
}

/// The value in `key` (under HKEY_CURRENT_USER), or None.
fn read_value(key: &str, value: &str) -> Option<String> {
    let k = RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(key, KEY_READ).ok()?;
    let data: String = k.get_value(value).ok()?;
    Some(data.trim().to_string())
}

fn write_value(key: &str, value: &str, data: &str) -> Result<(), String> {
    let (k, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(key).map_err(|e| e.to_string())?;
    k.set_value(value, &data).map_err(|e| e.to_string())
}

/// Removes the value; one that is not there is already off.
fn delete_value(key: &str, value: &str) -> Result<(), String> {
    let k = match RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(key, KEY_SET_VALUE) {
        Ok(k) => k,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e.to_string()),
    };
    match k.delete_value(value) {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// Starts with Windows: the Run value points at THIS .exe (a stale one, from a
/// moved folder, counts as off, and turning it on again fixes it).
fn starts_with_windows() -> bool {
    let Ok(exe) = std::env::current_exe() else { return false };
    read_value(RUN_KEY, RUN_VALUE).is_some_and(|v| v.eq_ignore_ascii_case(&run_command(&exe)))
}

// Async: a command without it runs on the window's own thread. The registry
// answers in microseconds, so no blocking pool either.
#[tauri::command]
pub async fn startup_get() -> bool {
    starts_with_windows()
}

#[tauri::command]
pub async fn startup_set(on: bool) -> Result<bool, String> {
    if on {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        write_value(RUN_KEY, RUN_VALUE, &run_command(&exe))?;
    } else {
        delete_value(RUN_KEY, RUN_VALUE)?;
    }
    Ok(starts_with_windows())
}

/// Brings the main window to the front (from the tray, or when the game starts).
pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        crate::perf::webview_memory_low(&w, false);
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// The app once its main window exists, and whether a later copy asked for
/// the window before that: those are answered from the start of `main`,
/// while GitHub may still be being asked for a newer version.
struct ShowLater<T> {
    state: Mutex<(Option<T>, bool)>,
}

impl<T: Clone> ShowLater<T> {
    const fn new() -> Self {
        Self { state: Mutex::new((None, false)) }
    }

    /// Asked for the window: the app to show it with now, or None (it shows
    /// once it exists).
    fn ask(&self) -> Option<T> {
        let mut s = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if s.0.is_none() {
            s.1 = true;
        }
        s.0.clone()
    }

    /// The window exists: true when it was asked for before.
    fn ready(&self, app: T) -> bool {
        let mut s = self.state.lock().unwrap_or_else(|e| e.into_inner());
        s.0 = Some(app);
        std::mem::take(&mut s.1)
    }
}

static MAIN_WINDOW: ShowLater<AppHandle> = ShowLater::new();

/// A later copy was opened (instance.rs): the window comes up now, or as soon
/// as it exists.
pub fn show_main_asked() {
    if let Some(app) = MAIN_WINDOW.ask() {
        show_main(&app);
    }
}

/// The .bat is about to replace this .exe (instance.rs): the app ends as with
/// "Sair", so what it was writing gets written.
pub fn quit_asked() {
    let app = MAIN_WINDOW.state.lock().unwrap_or_else(|e| e.into_inner()).0.clone();
    match app {
        Some(app) => app.exit(0),
        None => std::process::exit(0),
    }
}

/// The window exists (setup, after it was shown or left in the tray): a copy
/// opened in the meantime gets it shown now.
pub fn main_ready(app: &AppHandle) {
    if MAIN_WINDOW.ready(app.clone()) {
        show_main(app);
    }
}

#[tauri::command]
pub fn main_show(app: AppHandle) {
    show_main(&app);
}

/// Sent to the main window when it is asked to close: it asks the player
/// (close everything, or minimize to the tray).
pub const CLOSE_ASKED_EVENT: &str = "main-close-asked";
/// How long the page has to show the question.
const CLOSE_ANSWER: std::time::Duration = std::time::Duration::from_secs(3);
static CLOSE_HEARD: AtomicBool = AtomicBool::new(false);

/// The X (or Alt+F4) was pressed and the close is held: the page asks. A page
/// that crashed cannot, and the window could not be closed at all: without a
/// sign from it in time, the window goes to the tray ("Sair" there ends the app).
pub fn ask_to_close(app: &AppHandle) {
    use tauri::Emitter;
    CLOSE_HEARD.store(false, Ordering::SeqCst);
    let _ = app.emit_to("main", CLOSE_ASKED_EVENT, ());
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(CLOSE_ANSWER);
        if !CLOSE_HEARD.load(Ordering::SeqCst) {
            crate::net::log("app: a tela não respondeu ao fechar; janela na bandeja");
            main_to_tray(app);
        }
    });
}

/// The page is asking the player.
#[tauri::command]
pub fn close_heard() {
    CLOSE_HEARD.store(true, Ordering::SeqCst);
}

/// "Minimizar" in the close question: hidden in the tray, connections kept.
#[tauri::command]
pub fn main_to_tray(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
        crate::perf::webview_memory_low(&w, true);
    }
}

/// "Fechar" in the close question: the app ends, and every connection with it.
#[tauri::command]
pub fn app_quit(app: AppHandle) {
    app.exit(0);
}

/// The tray icon: click or "Abrir" shows the window, "Sair" closes the app.
pub fn add_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Abrir o Tarkov MoA", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let mut tray = TrayIconBuilder::with_id("moa")
        .tooltip("Tarkov MoA")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    TRAY_UP.store(true, Ordering::SeqCst);
    Ok(())
}

/// The game's session folder a log path is in (the first folder under the logs root).
pub fn session_dir(root: &Path, path: &Path) -> Option<PathBuf> {
    let rel = path.strip_prefix(root).ok()?;
    let first = rel.components().next()?;
    let dir = root.join(first.as_os_str());
    // A file right in the root is not a session.
    (rel.components().count() > 1 || dir.is_dir()).then_some(dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn start_with_windows_is_on_from_the_first_run_and_stays_off_when_turned_off() {
        let exists = |_: &Path| true;
        assert_eq!(run_fix(None, true, exists), RunFix::Write);
        assert_eq!(run_fix(None, false, exists), RunFix::Leave);
        assert_eq!(run_fix(Some(r#""C:\MoA\tarkov-companion.exe" --bandeja"#), false, exists), RunFix::Leave);
    }

    #[test]
    fn a_run_value_whose_exe_is_gone_points_at_this_one() {
        let gone = |_: &Path| false;
        assert_eq!(run_fix(Some(r#""C:\Old\tarkov-companion.exe" --bandeja"#), false, gone), RunFix::Write);
        assert_eq!(run_target(r#""C:\Program Files\MoA\a b.exe" --bandeja"#), Some(PathBuf::from(r"C:\Program Files\MoA\a b.exe")));
        assert_eq!(run_target(r"C:\MoA\x.exe --bandeja"), Some(PathBuf::from(r"C:\MoA\x.exe")));
    }

    #[test]
    fn a_log_belongs_to_its_session_folder() {
        let root = Path::new(r"C:\Games\EFT\Logs");
        let p = Path::new(r"C:\Games\EFT\Logs\log_2026.11.18_12-00-00_0.16.9\2026.11.18_12-00-00_0.16.9 application_000.log");
        assert_eq!(session_dir(root, p), Some(root.join("log_2026.11.18_12-00-00_0.16.9")));
        assert_eq!(session_dir(root, Path::new(r"C:\Other\x.log")), None);
        assert_eq!(session_dir(root, Path::new(r"C:\Games\EFT\Logs\loose.log")), None);
    }

    #[test]
    fn the_run_value_starts_this_exe_in_the_tray() {
        assert_eq!(run_command(Path::new(r"C:\MoA\tarkov-companion.exe")), r#""C:\MoA\tarkov-companion.exe" --bandeja"#);
    }

    /// Writes, reads and removes a value in a test key of the user's own
    /// registry (never the Run key).
    #[cfg(windows)]
    #[test]
    fn a_value_goes_in_and_out_of_the_registry() {
        let key = format!(r"Software\TarkovMoA-test-{}", std::process::id());
        let data = run_command(Path::new(r"C:\Pasta com espaço\tarkov-companion.exe"));
        write_value(&key, "teste", &data).unwrap();
        assert_eq!(read_value(&key, "teste").as_deref(), Some(data.as_str()));
        delete_value(&key, "teste").unwrap();
        assert_eq!(read_value(&key, "teste"), None);
        delete_value(&key, "teste").expect("a value that is not there is already off");
        let _ = RegKey::predef(HKEY_CURRENT_USER).delete_subkey_all(&key);
        delete_value(&key, "teste").expect("nor is one whose key is gone");
    }

    #[test]
    fn a_copy_opened_before_the_window_exists_gets_it_once_ready() {
        let w = ShowLater::<u32>::new();
        assert_eq!(w.ask(), None, "no window yet: kept for later");
        assert!(w.ready(7), "shown as soon as it exists");
        assert_eq!(w.ask(), Some(7), "later copies show it at once");
        assert!(!w.ready(7), "asked once, shown once");
        let nobody = ShowLater::<u32>::new();
        assert!(!nobody.ready(1), "a start in the tray stays in the tray");
    }
}

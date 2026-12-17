#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backup;
mod eft_config;
mod eft_logs;
mod extract_panel;
mod game_lang;
mod instance;
mod log_watcher;
mod diag;
mod link;
mod net;
mod party;
mod perf;
mod phone;
mod screenshots;
mod self_update;
mod startup;
mod toast;
mod tracker;
mod weblinks;

use std::sync::{Arc, Mutex};
use tauri::{Listener, Manager};

fn main() {
    // Already open (maybe hidden in the tray): that one comes up, this ends.
    // First of all, so opening it again never waits for GitHub below.
    match instance::claim(instance::INSTANCE_PORT) {
        instance::Start::Second => return,
        // Later copies are answered from now on (also while GitHub is asked):
        // the window comes up as soon as it exists.
        instance::Start::First(lock) => instance::serve(lock, startup::show_main_asked, startup::quit_asked),
        instance::Start::Unknown => {}
    }
    // Opened directly (not by the .bat) with a newer version on GitHub: the
    // .bat takes over, updates and opens the new version. Not when Windows
    // starts the app at log-in: that is meant to be invisible (no console of
    // the .bat, no window), so the update waits for the title bar's button.
    // Returning ends the process, and the lock with it: the .bat only opens
    // the new .exe after updating and rebuilding.
    if !startup::started_in_tray() && self_update::hand_over_if_outdated() {
        return;
    }
    // The game first: this app (and the WebView2 processes it starts) yields
    // the CPU to it, and keeps two async threads instead of one per core.
    perf::lower_priority();
    perf::small_runtime();
    let screenshots_dir = Arc::new(Mutex::new(None));
    let screenshots_state = screenshots::ScreenshotsDir(screenshots_dir.clone());

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_http::init())
        .manage(screenshots_state)
        // Closing the window asks first (src/shell/CloseAsk.tsx): close the
        // app (every connection ends) or minimize it to the tray, waiting for
        // the game ("Sair" on the tray icon ends it too). Without a tray icon,
        // closing ends the app as before: the click-through minimap must not
        // outlive it.
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } if startup::tray_up() => {
                    api.prevent_close();
                    startup::ask_to_close(window.app_handle());
                }
                tauri::WindowEvent::Destroyed => window.app_handle().exit(0),
                _ => {}
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();

            // The tray icon is always there (closing the window goes to it).
            // Started by Windows at log-in: only the icon until the game starts
            // (or a click on it). Otherwise the window, as always.
            let tray = startup::add_tray(&handle);
            if let Err(e) = &tray {
                eprintln!("[startup] no tray icon: {e}");
            }
            if !startup::started_in_tray() || tray.is_err() {
                startup::show_main(&handle);
            } else if let Some(w) = handle.get_webview_window("main") {
                perf::webview_memory_low(&w, true);
            }
            // A second copy opened later brings this window up instead (one
            // opened while this was starting, now).
            startup::main_ready(&handle);
            // Starting with Windows is on from the first run (once: turned off
            // in Settings, it stays off).
            if let Ok(dir) = app.path().app_config_dir() {
                std::thread::spawn(move || startup::apply_default(&dir));
            }

            // Connection log (conexao.log), for "it doesn't connect" reports.
            if let Ok(dir) = app.path().app_log_dir() {
                net::set_log_dir(dir);
                std::thread::spawn(self_update::log_failed_update);
            }
            // Whatever the log and screenshot readers tell this window also
            // goes to a linked second PC (link.rs), when there is one.
            for event in link::FORWARDED {
                app.listen_any(event, move |e| link::on_local_event(event, e.payload()));
            }

            // EFT config: load persisted user choice, fall back to defaults.
            let cfg = eft_config::load(&handle);
            let cfg_state = eft_config::EftConfigState(std::sync::Arc::new(std::sync::Mutex::new(cfg)));
            let cfg_arc = cfg_state.0.clone();
            app.manage(cfg_state);

            // Resolve logs dir using current config; start watcher.
            let logs_dir_result = {
                let guard = cfg_arc.lock().map_err(|e| e.to_string())?;
                eft_config::resolve_logs_dir(&guard)
            };
            log_watcher::start_with_resolver(handle.clone(), logs_dir_result);

            // Screenshots watcher: target dir is independent of install root.
            screenshots::start(handle, screenshots_dir.clone());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            weblinks::open_external,
            eft_config::get_eft_config,
            eft_config::get_resolved_logs_dir,
            eft_config::set_eft_install_root,
            eft_logs::get_eft_logs_dir,
            game_lang::get_game_language,
            log_watcher::replay_past_logs_cmd,
            log_watcher::scan_raid_sides,
            screenshots::set_screenshots_dir,
            tracker::tracker_has_key,
            tracker::tracker_token_info,
            tracker::tracker_get_progress,
            tracker::tracker_update_tasks,
            tracker::tracker_set_level,
            tracker::tracker_update_objective,
            tracker::tracker_open_key_window,
            tracker::tracker_set_key,
            tracker::tracker_remove_key,
            party::party_host_start,
            party::party_host_stop,
            party::party_find,
            party::party_radmin_ips,
            party::party_firewall_request,
            net::net_local_ips,
            net::net_log_write,
            net::net_log_open,
            diag::net_diagnose,
            link::link_host_start,
            link::link_host_stop,
            link::link_host_status,
            link::link_answer,
            link::link_publish,
            phone::phone_start,
            phone::phone_stop,
            phone::phone_status,
            self_update::source_update_check,
            self_update::source_update_apply,
            self_update::source_update_quiet,
            phone::phone_new_key,
            phone::phone_publish,
            phone::phone_publish_layers,
            phone::phone_remote_firewall,
            link::link_set_auto_accept,
            link::link_forget,
            link::link_invite,
            self_update::source_commit,
            net::net_log_tail,
            link::link_find,
            link::link_connect,
            link::link_disconnect,
            startup::startup_get,
            startup::startup_set,
            startup::main_show,
            startup::startup_in_tray,
            startup::main_to_tray,
            startup::app_quit,
            startup::close_heard,
            toast::toast_show,
            backup::backup_save,
            backup::backup_list,
            backup::backup_read,
            backup::backup_write_file,
            backup::backup_read_file,
            perf::webview_memory,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

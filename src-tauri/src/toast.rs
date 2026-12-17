// Windows notifications, under the app's own name. The usual plugin gives up
// the name for an .exe that runs from a build folder, which is where this one
// runs on every PC: its notifications said "Windows PowerShell". Clicking one
// opens the window.
use tauri::AppHandle;

/// What Windows files the notifications under (registered for this user below).
#[cfg(windows)]
const APP_ID: &str = "com.tarkov-companion.app";

/// Shows it. One that can wait is not shown over the game.
#[tauri::command]
pub async fn toast_show(app: AppHandle, title: String, body: String, can_wait: bool) -> bool {
    tauri::async_runtime::spawn_blocking(move || {
        if can_wait && crate::self_update::game_running() {
            return false;
        }
        #[cfg(windows)]
        match windows_toast::show(&app, &title, &body) {
            Ok(()) => return true,
            Err(e) => crate::net::log(format!("app: notificação não saiu: {e}")),
        }
        let _ = (&app, &title, &body);
        false
    })
    .await
    .unwrap_or(false)
}

/// Text inside the notification's XML.
fn xml(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars().take(400) {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            c if c.is_control() && c != '\n' => {}
            c => out.push(c),
        }
    }
    out
}

#[cfg(windows)]
mod windows_toast {
    use super::{xml, APP_ID};
    use std::sync::{Mutex, Once};
    use tauri::{AppHandle, Manager};
    use windows::core::{Result, HSTRING};
    use windows::Data::Xml::Dom::XmlDocument;
    use windows::Foundation::TypedEventHandler;
    use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

    /// The last ones: a click reaches a notification only while it is kept.
    static SHOWN: Mutex<Vec<ToastNotification>> = Mutex::new(Vec::new());

    /// The name and the icon Windows shows, once per run.
    fn register(app: &AppHandle) {
        static ONCE: Once = Once::new();
        ONCE.call_once(|| {
            let icon = app.path().app_data_dir().ok().map(|d| d.join("icon.png"));
            let icon = icon.filter(|p| p.exists() || std::fs::write(p, include_bytes!("../icons/128x128.png")).is_ok());
            let key = format!("Software\\Classes\\AppUserModelId\\{APP_ID}");
            let Ok((key, _)) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).create_subkey(key) else { return };
            let _ = key.set_value("DisplayName", &"Tarkov MoA");
            if let Some(icon) = icon {
                let _ = key.set_value("IconUri", &icon.as_os_str());
            }
        });
    }

    pub fn build(title: &str, body: &str) -> Result<ToastNotification> {
        let doc = XmlDocument::new()?;
        doc.LoadXml(&HSTRING::from(format!(
            "<toast><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual></toast>",
            xml(title),
            xml(body)
        )))?;
        ToastNotification::CreateToastNotification(&doc)
    }

    pub fn show(app: &AppHandle, title: &str, body: &str) -> Result<()> {
        register(app);
        let toast = build(title, body)?;
        let handle = app.clone();
        toast.Activated(&TypedEventHandler::new(move |_, _| {
            crate::startup::show_main(&handle);
            Ok(())
        }))?;
        ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))?.Show(&toast)?;
        let mut shown = SHOWN.lock().unwrap_or_else(|e| e.into_inner());
        shown.push(toast);
        if shown.len() > 5 {
            shown.remove(0);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::xml;

    #[test]
    fn text_cannot_break_the_notification() {
        assert_eq!(xml("<b>João & \"Zé\"</b>\u{7}\nok"), "&lt;b&gt;João &amp; &quot;Zé&quot;&lt;/b&gt;\nok");
        assert_eq!(xml(&"x".repeat(1000)).len(), 400);
    }

    #[test]
    #[cfg(windows)]
    fn windows_accepts_what_is_built() {
        let toast = super::windows_toast::build("Tarkov MoA", "<João & \"Zé\">").unwrap();
        assert_eq!(toast.Content().unwrap().InnerText().unwrap().to_string(), "Tarkov MoA<João & \"Zé\">");
    }
}

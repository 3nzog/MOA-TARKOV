// Copies of what the player has in the app (src/backup/backup.ts says what):
// one a day in the app's data folder, and the file they save or open by hand.
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};

/// Automatic copies kept: two weeks.
const KEEP: usize = 14;
/// Nothing the app writes gets near this; a wrong file picked by hand may.
const MAX_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Serialize, Debug, PartialEq)]
pub struct Copy {
    name: String,
    /// When it was written (ms since 1970).
    at: u64,
}

/// "2026-12-17", "2026-12-17-antes": a file name and nothing else.
fn valid_name(name: &str) -> bool {
    !name.is_empty() && name.len() <= 40 && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn file_of(dir: &Path, name: &str) -> Result<PathBuf, String> {
    if valid_name(name) {
        Ok(dir.join(format!("{name}.json")))
    } else {
        Err("bad-name".into())
    }
}

/// Written beside and then swapped in: half a copy would be worse than none.
fn write_whole(path: &Path, text: &str) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, text).and_then(|_| std::fs::rename(&tmp, path)).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        e.to_string()
    })
}

fn read_text(path: &Path) -> Result<String, String> {
    let size = std::fs::metadata(path).map_err(|e| e.to_string())?.len();
    if size > MAX_BYTES {
        return Err("too-big".into());
    }
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}

/// The copies there are, newest first.
fn list(dir: &Path) -> Vec<Copy> {
    let Ok(files) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut all: Vec<Copy> = files
        .flatten()
        .filter_map(|f| {
            let path = f.path();
            let name = path.file_stem()?.to_str()?.to_string();
            if path.extension()? != "json" || !valid_name(&name) {
                return None;
            }
            let at = f.metadata().ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
            Some(Copy { name, at })
        })
        .collect();
    all.sort_by_key(|c| std::cmp::Reverse(c.at));
    all
}

fn save(dir: &Path, name: &str, text: &str) -> Result<(), String> {
    let path = file_of(dir, name)?;
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    write_whole(&path, text)?;
    for old in list(dir).into_iter().skip(KEEP) {
        let _ = file_of(dir, &old.name).map(std::fs::remove_file);
    }
    Ok(())
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|d| d.join("backup")).map_err(|e| e.to_string())
}

/// A file the player chose in the Windows dialog.
fn chosen(path: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(path);
    let json = path.extension().is_some_and(|e| e.eq_ignore_ascii_case("json"));
    if path.is_absolute() && json {
        Ok(path)
    } else {
        Err("bad-name".into())
    }
}

async fn off_thread<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn backup_save(app: AppHandle, name: String, text: String) -> Result<(), String> {
    let dir = dir(&app)?;
    off_thread(move || save(&dir, &name, &text)).await
}

#[tauri::command]
pub async fn backup_list(app: AppHandle) -> Result<Vec<Copy>, String> {
    let dir = dir(&app)?;
    off_thread(move || Ok(list(&dir))).await
}

#[tauri::command]
pub async fn backup_read(app: AppHandle, name: String) -> Result<String, String> {
    let path = file_of(&dir(&app)?, &name)?;
    off_thread(move || read_text(&path)).await
}

#[tauri::command]
pub async fn backup_write_file(path: String, text: String) -> Result<(), String> {
    let path = chosen(&path)?;
    off_thread(move || write_whole(&path, &text)).await
}

#[tauri::command]
pub async fn backup_read_file(path: String) -> Result<String, String> {
    let path = chosen(&path)?;
    off_thread(move || read_text(&path)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_last_two_weeks_and_reads_them_back() {
        let dir = std::env::temp_dir().join(format!("moa-backup-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        assert!(list(&dir).is_empty(), "no folder yet");
        for day in 1..=16 {
            save(&dir, &format!("2026-12-{day:02}"), &format!("{{\"day\":{day}}}")).unwrap();
            // File times are what orders them.
            let path = dir.join(format!("2026-12-{day:02}.json"));
            let at = UNIX_EPOCH + std::time::Duration::from_secs(1_790_000_000 + day * 86_400);
            std::fs::File::options().write(true).open(path).unwrap().set_modified(at).unwrap();
        }
        // The 16th was written before its date was set: one more save prunes by date.
        save(&dir, "2026-12-16", "{\"day\":16}").unwrap();
        let kept = list(&dir);
        assert_eq!(kept.len(), KEEP);
        assert!(!kept.iter().any(|c| c.name == "2026-12-01" || c.name == "2026-12-02"), "{kept:?}");
        assert_eq!(read_text(&file_of(&dir, "2026-12-16").unwrap()).unwrap(), "{\"day\":16}");
        // The same day again replaces that day's.
        save(&dir, "2026-12-16", "{\"day\":\"again\"}").unwrap();
        assert_eq!(list(&dir).len(), KEEP);
        assert!(std::fs::read_dir(&dir).unwrap().flatten().all(|f| f.path().extension().unwrap() == "json"), "nothing half written");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn only_names_and_json_files() {
        assert!(valid_name("2026-12-17-antes"));
        for bad in ["", "..", "a/b", "a\\b", "a.json", "C:"] {
            assert!(!valid_name(bad), "{bad}");
        }
        assert!(chosen(r"C:\Users\João\moa.json").is_ok());
        assert!(chosen(r"C:\Users\João\moa.JSON").is_ok());
        assert!(chosen(r"C:\Windows\system32\drivers\etc\hosts").is_err());
        assert!(chosen("moa.json").is_err());
    }
}

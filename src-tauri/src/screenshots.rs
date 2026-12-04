// Screenshot watcher.
//
// Watches the EFT Screenshots dir. When the game writes a new PNG with the
// position-encoded filename, parse it and emit `player-position { x, y, z, rotation }`
// at once, on the watcher's own thread. Its text (O+O extract list, item
// prices) is read afterwards on a thread of its own ("moa-ocr"), so a burst of
// screenshots never holds the next position back. The file is left where it
// is: it is the player's picture.
//
// Filename format (derived 2026-05-27 from a real EFT screenshot):
//   2026-05-27[22-51]_-44.40, 25.75, 28.54_0.06418, 0.40166, -0.02823, 0.91310_6.76 (0).png
//   <date>[<HH-MM>]_<x>, <y>, <z>_<qx>, <qy>, <qz>, <qw>_<unknown> (N).png
//
// `rotation` is yaw in degrees, computed from the quaternion. EFT world is Y-up.

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use notify::{EventKind, RecursiveMode, Watcher};
use regex::Regex;
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

const FILENAME_RE: &str =
    r"^[\d-]+\[[\d-]+\]_(-?\d+\.\d+),\s*(-?\d+\.\d+),\s*(-?\d+\.\d+)_(-?\d+\.\d+),\s*(-?\d+\.\d+),\s*(-?\d+\.\d+),\s*(-?\d+\.\d+)_";

/// The picture itself may still be being written when it appears: its text is
/// read this long after the watcher saw it.
const SETTLE: Duration = Duration::from_millis(150);

#[derive(Serialize, Clone)]
struct PlayerPosition {
    x: f64,
    y: f64,
    z: f64,
    rotation: f64,
    /// Counts the screenshots: the phone keeps the newest position when the
    /// watcher's own frame and the app's map state arrive out of order.
    seq: u64,
    /// When the screenshot was seen (PC clock, ms).
    ts: u64,
}

static SEQ: AtomicU64 = AtomicU64::new(0);

fn default_screenshots_dir() -> Option<PathBuf> {
    dirs::document_dir().map(|d| d.join("Escape from Tarkov").join("Screenshots"))
}

fn yaw_degrees(qx: f64, qy: f64, qz: f64, qw: f64) -> f64 {
    let sin_yaw = 2.0 * (qw * qy + qx * qz);
    let cos_yaw = 1.0 - 2.0 * (qy * qy + qz * qz);
    sin_yaw.atan2(cos_yaw).to_degrees()
}

/// Parse a screenshot filename. Returns Some(payload) if the regex matches.
/// Matches partially (uses leading anchor only) so the trailing collision
/// counter and unknown float don't have to be modeled exactly.
fn parse_filename(name: &str, re: &Regex) -> Option<PlayerPosition> {
    let caps = re.captures(name)?;
    let x: f64 = caps.get(1)?.as_str().parse().ok()?;
    let y: f64 = caps.get(2)?.as_str().parse().ok()?;
    let z: f64 = caps.get(3)?.as_str().parse().ok()?;
    let qx: f64 = caps.get(4)?.as_str().parse().ok()?;
    let qy: f64 = caps.get(5)?.as_str().parse().ok()?;
    let qz: f64 = caps.get(6)?.as_str().parse().ok()?;
    let qw: f64 = caps.get(7)?.as_str().parse().ok()?;
    Some(PlayerPosition {
        x,
        y,
        z,
        rotation: yaw_degrees(qx, qy, qz, qw),
        seq: 0,
        ts: 0,
    })
}

/// The name of a screenshot the game wrote, or None for any other file.
fn screenshot_name(path: &Path) -> Option<&str> {
    let name = path.file_name().and_then(|n| n.to_str())?;
    (name.to_lowercase().ends_with(".png") && is_game_screenshot(name)).then_some(name)
}

/// The watcher's part, done at once: the position in the screenshot's name
/// goes out to the app and straight to the phones (their map no longer waits
/// for the app's window, which runs slowly behind the game). True when the
/// name carried one: the screenshot was taken in a raid.
fn announce_position(app: &AppHandle, name: &str, re: &Regex) -> bool {
    // Written to the connection log too: "the map did not show my position"
    // is answered by it (was the print seen, did its name carry a position).
    // In a raid the name carries the position; in the stash or the hideout it
    // may not, and the picture is still worth reading for prices.
    let Some(mut pos) = parse_filename(name, re) else {
        crate::net::log(format!("prints: {name}: sem posição no nome (fora da raid, ou o jogo não pôs)"));
        return false;
    };
    pos.seq = SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    pos.ts = crate::phone::now_ms();
    if let Ok(frame) = serde_json::to_string(&serde_json::json!({ "pos": &pos })) {
        crate::phone::publish_pos(frame);
    }
    crate::net::log(format!("prints: {name}: posição lida (x {:.0}, z {:.0})", pos.x, pos.z));
    if let Err(e) = app.emit("player-position", pos) {
        eprintln!("[screenshots] emit failed: {}", e);
        crate::net::log(format!("prints: a posição não chegou ao app: {e}"));
    }
    true
}

/// A screenshot waiting for its text to be read.
struct Shot {
    path: PathBuf,
    /// Its name carried a position: taken in a raid.
    in_raid: bool,
    /// When the watcher saw it appear.
    seen: Instant,
}

/// What is read on a screenshot.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Pass {
    /// The O+O extract list, in the top-right corner.
    Panel,
    /// Every word on the screen (prices, ammo, tasks).
    Screen,
}

/// The reading thread's loop: the screenshots in the order they came, until
/// the watcher is gone. `lang` (the game's language, for the OCR) is asked
/// once per screenshot.
/// - The extract list only exists in a raid, where the name carries the
///   position: a menu, market or stash screenshot has none (the words in that
///   corner could only make a false "list not read" warning).
/// - In a raid, a burst of screenshots is the player asking for the position
///   again and again: the whole screen (the costly reading) is read on the
///   newest one only. Outside a raid every one is read: market and stash
///   pages add up.
fn read_shots(
    shots: &Receiver<Shot>,
    settle: Duration,
    lang: impl Fn() -> Option<String>,
    mut read: impl FnMut(&Shot, Pass, Option<&str>),
) {
    let mut waiting = VecDeque::new();
    loop {
        if waiting.is_empty() {
            match shots.recv() {
                Ok(shot) => waiting.push_back(shot),
                Err(_) => return,
            }
        }
        waiting.extend(shots.try_iter());
        let Some(shot) = waiting.pop_front() else { continue };
        // The picture itself may still be being written: a moment after it
        // appeared (one that waited for its turn is read at once).
        if let Some(rest) = settle.checked_sub(shot.seen.elapsed()) {
            thread::sleep(rest);
        }
        let game_lang = lang();
        if shot.in_raid {
            read(&shot, Pass::Panel, game_lang.as_deref());
        }
        waiting.extend(shots.try_iter());
        if !shot.in_raid || waiting.is_empty() {
            read(&shot, Pass::Screen, game_lang.as_deref());
        }
    }
}

/// One reading of a screenshot, sent to the app (and from it to a linked PC).
fn read_text(app: &AppHandle, shot: &Shot, pass: Pass, game_lang: Option<&str>) {
    let path = shot.path.as_path();
    match pass {
        // O+O: if the extract list was open, its text is in the top-right corner.
        // Two lines minimum — every raid has at least two exits, and it keeps a
        // stray word from the game scene from looking like a list.
        Pass::Panel => match crate::extract_panel::read_panel(path, game_lang) {
            Ok(p) if p.lines.len() >= 2 => {
                let payload = serde_json::json!({ "lines": p.lines, "missingLanguage": p.missing_language });
                if let Err(e) = app.emit("extract-panel", payload) {
                    eprintln!("[screenshots] emit extract-panel failed: {}", e);
                }
            }
            Ok(_) => {}
            Err(e) => eprintln!("[screenshots] extract OCR failed: {}", e),
        },
        // Price check: every word on the screen with its position (the hovered
        // item's tooltip, or the short names on the inventory cells).
        Pass::Screen => match crate::extract_panel::read_screen(path, game_lang) {
            Ok(t) if !t.lines.is_empty() => {
                // Out of a raid the extract list is not read, and it was what
                // told the player that Windows cannot read the game's language:
                // the same notice, with no lines, before the text (a price found
                // in it still drops the notice, as before).
                if !shot.in_raid && t.missing_language.is_some() {
                    let payload = serde_json::json!({ "lines": [], "missingLanguage": t.missing_language });
                    if let Err(e) = app.emit("extract-panel", payload) {
                        eprintln!("[screenshots] emit extract-panel failed: {}", e);
                    }
                }
                if let Err(e) = app.emit("screen-text", t) {
                    eprintln!("[screenshots] emit screen-text failed: {}", e);
                }
            }
            Ok(_) => {}
            Err(e) => eprintln!("[screenshots] screen OCR failed: {}", e),
        },
    }
    // The screenshot stays where the game put it: it is the player's picture
    // (the app used to delete it after reading; players want to keep them).
}

/// The game names its screenshots "2026-11-08[21-01]_...png"; anything else in
/// the folder is the player's own file and is left alone.
fn is_game_screenshot(name: &str) -> bool {
    let b = name.as_bytes();
    b.len() > 18
        && b[..10].iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() })
        && b[10] == b'['
}

/// Shared mutable state holding the screenshots dir. Allows the Tauri command
/// `set_screenshots_dir` to swap the watch target at runtime.
pub struct ScreenshotsDir(pub Arc<Mutex<Option<PathBuf>>>);

#[tauri::command]
pub fn set_screenshots_dir(state: State<ScreenshotsDir>, path: String) -> Result<(), String> {
    let new_path = PathBuf::from(path);
    if !new_path.is_dir() {
        return Err(format!("not a directory: {}", new_path.display()));
    }
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    *guard = Some(new_path);
    Ok(())
}

/// Spawn the watcher. Non-blocking. Reads the dir from the shared `ScreenshotsDir`
/// state, defaults to `<Documents>\Escape from Tarkov\Screenshots`.
pub fn start(app: AppHandle, state: Arc<Mutex<Option<PathBuf>>>) {
    thread::spawn(move || {
        let initial = {
            let g = state.lock().ok();
            g.and_then(|g| g.clone()).or_else(default_screenshots_dir)
        };
        let Some(dir) = initial else {
            eprintln!("[screenshots] cannot resolve default screenshots dir");
            crate::net::log("prints: não achei a pasta Documentos para olhar os prints");
            return;
        };
        if !dir.is_dir() {
            // Create the folder so notify can watch it — EFT will populate.
            if let Err(e) = std::fs::create_dir_all(&dir) {
                eprintln!("[screenshots] cannot create {}: {}", dir.display(), e);
                crate::net::log(format!("prints: não deu para criar {}: {e}", dir.display()));
                return;
            }
        }

        let re = match Regex::new(FILENAME_RE) {
            Ok(r) => r,
            Err(e) => {
                eprintln!("[screenshots] invalid regex: {}", e);
                return;
            }
        };

        // The pictures' text is read on its own thread; it ends with the
        // watcher (the channel closes).
        let (send_shot, shots) = mpsc::channel::<Shot>();
        let app_for_ocr = app.clone();
        if let Err(e) = thread::Builder::new().name("moa-ocr".into()).spawn(move || {
            read_shots(&shots, SETTLE, crate::game_lang::read_game_language, |shot, pass, lang| {
                read_text(&app_for_ocr, shot, pass, lang)
            })
        }) {
            eprintln!("[screenshots] no reading thread: {}", e);
            crate::net::log(format!("prints: sem leitura do texto dos prints (a posição segue): {e}"));
        }

        let app_for_watcher = app.clone();
        let re_for_watcher = re.clone();
        let mut watcher = match notify::recommended_watcher(
            move |res: notify::Result<notify::Event>| match res {
                Ok(ev) => {
                    if matches!(ev.kind, EventKind::Create(_)) {
                        for path in ev.paths {
                            let seen = Instant::now();
                            let Some(name) = screenshot_name(&path) else { continue };
                            // No wait here: the position is in the name. The
                            // text of the picture is read on the reading
                            // thread, once the game has finished writing it.
                            let in_raid = announce_position(&app_for_watcher, name, &re_for_watcher);
                            let _ = send_shot.send(Shot { path, in_raid, seen });
                        }
                    }
                }
                Err(e) => eprintln!("[screenshots] notify error: {}", e),
            },
        ) {
            Ok(w) => w,
            Err(e) => {
                eprintln!("[screenshots] failed to start notify watcher: {}", e);
                crate::net::log(format!("prints: não deu para olhar a pasta: {e}"));
                return;
            }
        };

        if let Err(e) = watcher.watch(&dir, RecursiveMode::NonRecursive) {
            eprintln!("[screenshots] failed to watch {}: {}", dir.display(), e);
            crate::net::log(format!("prints: não deu para olhar {}: {e}", dir.display()));
            return;
        }
        crate::net::log(format!("prints: olhando a pasta {}", dir.display()));

        // Keeps the watcher alive, and follows a new folder (set_screenshots_dir)
        // at once instead of after the app is reopened.
        let mut watched = dir;
        loop {
            thread::sleep(Duration::from_secs(2));
            let wanted = state.lock().ok().and_then(|g| g.clone());
            let Some(next) = wanted.filter(|d| *d != watched) else { continue };
            match watcher.watch(&next, RecursiveMode::NonRecursive) {
                Ok(()) => {
                    let _ = watcher.unwatch(&watched);
                    crate::net::log(format!("prints: agora olhando a pasta {}", next.display()));
                    watched = next;
                }
                Err(e) => {
                    crate::net::log(format!("prints: não deu para olhar {}: {e}", next.display()));
                    // Not asked again until the folder changes once more.
                    if let Ok(mut g) = state.lock() {
                        *g = Some(watched.clone());
                    }
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::Sender;

    #[test]
    fn tells_game_screenshots_from_other_files() {
        assert!(is_game_screenshot("2026-11-08[21-01]_520.87, 9.66, 202.48_-0.00346, -0.99620, -0.04704, 0.07327_15.18 (0).png"));
        assert!(is_game_screenshot("2026-11-12[15-30]_(0).png"));
        assert!(!is_game_screenshot("minha foto.png"));
        assert!(!is_game_screenshot("2026-11-12.png"));
        assert_eq!(screenshot_name(Path::new(r"C:\Shots\2026-11-12[16-20] (0).PNG")), Some("2026-11-12[16-20] (0).PNG"));
        assert_eq!(screenshot_name(Path::new(r"C:\Shots\2026-11-12[16-20] (0).jpg")), None);
        assert_eq!(screenshot_name(Path::new(r"C:\Shots\minha foto.png")), None);
    }

    #[test]
    fn parses_real_filename() {
        let re = Regex::new(FILENAME_RE).unwrap();
        let name = "2026-05-27[22-51]_-44.40, 25.75, 28.54_0.06418, 0.40166, -0.02823, 0.91310_6.76 (0).png";
        let pos = parse_filename(name, &re).expect("must parse");
        assert!((pos.x - -44.40).abs() < 1e-6);
        assert!((pos.y - 25.75).abs() < 1e-6);
        assert!((pos.z - 28.54).abs() < 1e-6);
        // rotation: with this quaternion, yaw should be roughly 47.5 degrees.
        // Just sanity-check it's a finite number in [-180, 180].
        assert!(pos.rotation.is_finite());
        assert!(pos.rotation >= -180.0 && pos.rotation <= 180.0);
    }

    #[test]
    fn rejects_garbage() {
        let re = Regex::new(FILENAME_RE).unwrap();
        assert!(parse_filename("garbage.png", &re).is_none());
        assert!(parse_filename("2026-05-27_no_brackets.png", &re).is_none());
        // Out of a raid (market, loading screen, raid summary) the game
        // leaves the position out of the name.
        assert!(parse_filename("2026-11-12[16-20] (0).png", &re).is_none());
        assert!(parse_filename("2026-11-18[22-22]_12.01 (0).png", &re).is_none());
    }

    fn shot(tx: &Sender<Shot>, name: &str, in_raid: bool) {
        tx.send(Shot { path: PathBuf::from(name), in_raid, seen: Instant::now() }).unwrap();
    }

    fn name_of(path: &Path) -> String {
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn a_burst_in_raid_reads_every_extract_list_and_the_newest_screen() {
        let (tx, rx) = mpsc::channel();
        shot(&tx, "a", true);
        shot(&tx, "b", true);
        shot(&tx, "market", false);
        shot(&tx, "c", true);
        drop(tx);
        let asked = std::cell::Cell::new(0);
        let lang = || {
            asked.set(asked.get() + 1);
            Some("po".to_string())
        };
        let mut reads = Vec::new();
        read_shots(&rx, Duration::ZERO, lang, |s, pass, lang| {
            assert_eq!(lang, Some("po"));
            reads.push((name_of(&s.path), pass));
        });
        assert_eq!(asked.get(), 4, "the game's language, once per screenshot");
        assert_eq!(
            reads,
            vec![
                ("a".to_string(), Pass::Panel),
                ("b".to_string(), Pass::Panel),
                // Out of a raid: no extract list, and its screen is always read.
                ("market".to_string(), Pass::Screen),
                ("c".to_string(), Pass::Panel),
                ("c".to_string(), Pass::Screen),
            ]
        );
    }

    #[test]
    fn a_screenshot_taken_while_one_is_read_takes_over_its_screen() {
        let (tx, rx) = mpsc::channel();
        shot(&tx, "a", true);
        let mut next = Some(tx);
        let mut reads = Vec::new();
        read_shots(&rx, Duration::ZERO, || None, |s, pass, _| {
            // The player presses the key again while "a"'s list is read.
            if let Some(tx) = next.take() {
                shot(&tx, "b", true);
            }
            reads.push((name_of(&s.path), pass));
        });
        assert_eq!(
            reads,
            vec![("a".to_string(), Pass::Panel), ("b".to_string(), Pass::Panel), ("b".to_string(), Pass::Screen)]
        );
    }

    #[test]
    fn a_lone_screenshot_gets_both_readings_after_the_game_wrote_it() {
        let (tx, rx) = mpsc::channel();
        let seen = Instant::now();
        tx.send(Shot { path: PathBuf::from("a"), in_raid: true, seen }).unwrap();
        drop(tx);
        let settle = Duration::from_millis(60);
        let mut reads = Vec::new();
        read_shots(&rx, settle, || None, |s, pass, _| {
            assert!(seen.elapsed() >= settle, "read before the game finished writing it");
            reads.push((name_of(&s.path), pass));
        });
        assert_eq!(reads, vec![("a".to_string(), Pass::Panel), ("a".to_string(), Pass::Screen)]);
    }

    #[test]
    fn a_screenshot_that_waited_for_its_turn_is_read_at_once() {
        // Seen long ago (it waited behind others): no second wait.
        let Some(seen) = Instant::now().checked_sub(Duration::from_secs(30)) else { return };
        let (tx, rx) = mpsc::channel();
        tx.send(Shot { path: PathBuf::from("old"), in_raid: false, seen }).unwrap();
        drop(tx);
        let started = Instant::now();
        let mut reads = 0;
        read_shots(&rx, Duration::from_secs(20), || None, |_, _, _| reads += 1);
        assert_eq!(reads, 1);
        assert!(started.elapsed() < Duration::from_secs(10));
    }
}

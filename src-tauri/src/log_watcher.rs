// EFT log watcher.
//
// Watches the EFT logs dir recursively. For each `*application.log` it sees
// (existing or newly created), tail-follows the file and parses three event
// types out of the stream:
//
//   - "application|GameStarted"               → raid-started   { location: string|null }
//     (location comes from the preceding "TRACE-NetworkGameCreate profileStatus"
//      line, which prints "... Location: <name>, ..." ~30-60s before GameStarted;
//      verbatim sample from Moacir's logs, EFT 1.0.5.0.45272, 2026-06-01)
//   - "Got notification | UserMatchOver"      → raid-ended     { location, shortId }
//   - "Got notification | ChatMessageReceived" with templateId.type in {10,11,12}
//                                             → quest-event   { status, templateId }
//
// The notification lines are followed by a multi-line JSON payload starting
// with `{` at column 0 and ending with `}` at column 0. We buffer between
// those markers and serde_json::from_str the result.
//
// Last-processed file paths + byte offsets are persisted to
// `<app-data>/log_watcher_state.json` so restart doesn't re-emit events for
// sessions already seen. They are saved at most every SAVE_EVERY and when the
// watcher stops; after a crash the last few seconds can come again, which the
// UI de-duplicates by `logTime`. Malformed JSON is logged to stderr and
// skipped — the watcher keeps running.
//
// The followed logs are polled: Windows sends no change event while the game
// appends to a log it keeps open. The polling is quick while the game writes
// and slow once the whole session has been quiet for a while (POLL_IDLE).

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use notify::{EventKind, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::eft_config;

/// How often a followed log is polled while its session's logs are growing.
const POLL_ACTIVE: Duration = Duration::from_millis(400);
/// How often once the session has been quiet for ACTIVE_FOR (the game closed,
/// or left in the menus): about 12× fewer wake-ups. At worst the first event
/// after such a pause comes 5 s late; while a raid is played the game writes
/// to the session every minute or two, so it stays on POLL_ACTIVE.
const POLL_IDLE: Duration = Duration::from_secs(5);
/// A session is active this long after any of its logs last grew. The whole
/// session folder counts, not each log: the push-notification log can stay
/// quiet for half an hour in the middle of play.
const ACTIVE_FOR: Duration = Duration::from_secs(5 * 60);
/// A log written to this recently is followed closely even outside the newest
/// session (a session that runs past midnight, a clock change).
const RECENT: Duration = Duration::from_secs(12 * 3600);
/// How often a followed log checks whether its session is still the game's.
const STALE_CHECK_EVERY: Duration = Duration::from_secs(60);
/// The read offsets are saved at most this often (and when the watcher stops).
const SAVE_EVERY: Duration = Duration::from_secs(10);

/// Milliseconds on a clock that starts with the process and never jumps: a
/// change of the PC's clock must not make a session look quiet or active.
fn clock_ms() -> u64 {
    static START: OnceLock<Instant> = OnceLock::new();
    u64::try_from(START.get_or_init(Instant::now).elapsed().as_millis()).unwrap_or(u64::MAX)
}

/// How long a tail waits before it looks again, given when its session's logs
/// last grew (both on `clock_ms`).
fn poll_interval(last_growth_ms: u64, now_ms: u64) -> Duration {
    if Duration::from_millis(now_ms.saturating_sub(last_growth_ms)) < ACTIVE_FOR {
        POLL_ACTIVE
    } else {
        POLL_IDLE
    }
}

/// Whether a folder entry is a folder, from the listing itself: `Path::is_dir`
/// opens every entry once more, and the logs folder has hundreds. A link is
/// still followed, as `is_dir` does.
pub(crate) fn entry_is_dir(entry: &fs::DirEntry) -> bool {
    match entry.file_type() {
        Ok(t) if !t.is_symlink() => t.is_dir(),
        _ => entry.path().is_dir(),
    }
}

/// The same for a file (`Path::is_file`).
pub(crate) fn entry_is_file(entry: &fs::DirEntry) -> bool {
    match entry.file_type() {
        Ok(t) if !t.is_symlink() => t.is_file(),
        _ => entry.path().is_file(),
    }
}

/// The game makes a session folder each time it starts ("log_2026.11.19_14-15-40_…"),
/// so the newest one sorts last.
fn newest_session(root: &Path) -> Option<PathBuf> {
    fs::read_dir(root).ok()?.flatten().filter(entry_is_dir).map(|e| e.path()).max()
}

/// Whether `path` is in the game's newest session folder.
fn in_newest(root: &Path, path: &Path, newest: Option<&Path>) -> bool {
    newest.is_some_and(|n| crate::startup::session_dir(root, path).as_deref() == Some(n))
}

/// Whether a log last written at `modified` was written to lately.
fn written_lately(modified: Option<SystemTime>) -> bool {
    modified.and_then(|t| t.elapsed().ok()).is_some_and(|age| age < RECENT)
}

/// Whether a log is worth reading again and again: it is in the game's newest
/// session, or was written to lately. Every other log is read once and left —
/// the game PC had hundreds of old logs, each reopened every 0.4 s, forever.
fn keep_following(root: &Path, path: &Path, newest: Option<&Path>) -> bool {
    in_newest(root, path, newest) || written_lately(fs::metadata(path).and_then(|m| m.modified()).ok())
}

/// A log found under the logs folder, with what the folder listing says of it.
struct LogFile {
    path: PathBuf,
    len: u64,
    modified: Option<SystemTime>,
}

/// Every log the watcher reads under `dir`, session folders included. The size
/// and write time come with the listing: no log is opened.
fn collect_logs(dir: &Path, out: &mut Vec<LogFile>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if entry_is_dir(&entry) {
            collect_logs(&path, out);
        } else if is_application_log(&path) {
            // A link's own metadata says nothing of the log it points to.
            let link = entry.file_type().is_ok_and(|t| t.is_symlink());
            let meta = if link { fs::metadata(&path) } else { entry.metadata() }.ok();
            out.push(LogFile {
                len: meta.as_ref().map_or(0, |m| m.len()),
                modified: meta.and_then(|m| m.modified().ok()),
                path,
            });
        }
    }
}

const STATE_FILE: &str = "log_watcher_state.json";

static CANCEL: OnceLock<Mutex<Option<Arc<AtomicBool>>>> = OnceLock::new();

fn cancel_cell() -> &'static Mutex<Option<Arc<AtomicBool>>> {
    CANCEL.get_or_init(|| Mutex::new(None))
}

// Last raid location seen in a "TRACE-NetworkGameCreate profileStatus" line.
// That line lands well before its GameStarted (different tail polls, possibly
// different process_file calls), so it has to survive across calls. Taken
// (consumed) when raid-started is emitted so a later GameStarted without its
// own profileStatus line doesn't inherit a stale map.
static LAST_RAID_LOCATION: OnceLock<Mutex<Option<RaidIdentity>>> = OnceLock::new();

/// What the profileStatus line tells us about the raid being loaded.
#[derive(Clone, Default)]
struct RaidIdentity {
    location: Option<String>,
    /// Fingerprint of the profile that entered the raid (see profile_key).
    profile_key: Option<String>,
}

fn raid_location_cell() -> &'static Mutex<Option<RaidIdentity>> {
    LAST_RAID_LOCATION.get_or_init(|| Mutex::new(None))
}

/// One comma-terminated field of the profileStatus line, e.g. "Profileid: ".
fn extract_profile_status_field(line: &str, key: &str) -> Option<String> {
    let idx = line.find(key)?;
    let rest = &line[idx + key.len()..];
    let end = rest.find(',').unwrap_or(rest.len());
    let v = rest[..end].trim();
    if v.is_empty() {
        None
    } else {
        Some(v.to_string())
    }
}

/// A PMC and its Scav are two profiles with two ids, and the profileStatus line
/// names the one entering the raid — which is how a raid is told apart as PMC
/// or Scav. The id itself never leaves the core: only this FNV-1a fingerprint
/// does. It is stable across runs and builds (unlike std's DefaultHasher), so
/// what the UI learned about a fingerprint keeps holding.
fn profile_key(profile_id: &str) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in profile_id.bytes() {
        h ^= u64::from(b);
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    format!("{:016x}", h)
}

/// Pull the location token out of a profileStatus trace line, e.g.
/// `... RaidMode: Online, Ip: 45.134.141.149, Port: 17002, Location: Sandbox, Sid...`
/// → `Sandbox`.
fn extract_profile_status_location(line: &str) -> Option<String> {
    let idx = line.find("Location: ")?;
    let rest = &line[idx + "Location: ".len()..];
    let end = rest.find(',').unwrap_or(rest.len());
    let loc = rest[..end].trim();
    if loc.is_empty() {
        None
    } else {
        Some(loc.to_string())
    }
}

/// The timestamp every EFT log line starts with, e.g.
/// `2026-11-09 22:23:59.829|1.3.0.1.48558|Info|application|GameStarted`
/// → `2026-11-09 22:23:59.829`. Local wall-clock time, no zone — the UI parses
/// it as local. Forwarded verbatim so a replayed event carries WHEN it happened,
/// not when it was re-read: that is what lets the UI de-duplicate replays and
/// build a raid history from old sessions.
fn extract_log_time(line: &str) -> Option<String> {
    let head = line.get(..23)?;
    let b = head.as_bytes();
    let digits = |r: std::ops::Range<usize>| b[r].iter().all(|c| c.is_ascii_digit());
    let ok = digits(0..4)
        && b[4] == b'-'
        && digits(5..7)
        && b[7] == b'-'
        && digits(8..10)
        && b[10] == b' '
        && digits(11..13)
        && b[13] == b':'
        && digits(14..16)
        && b[16] == b':'
        && digits(17..19)
        && b[19] == b'.'
        && digits(20..23);
    if ok {
        Some(head.to_string())
    } else {
        None
    }
}

#[derive(Serialize, Clone)]
struct RaidEnded {
    location: String,
    #[serde(rename = "shortId")]
    short_id: String,
    #[serde(rename = "logTime")]
    log_time: Option<String>,
}

#[derive(Serialize, Clone)]
struct QuestEvent {
    status: &'static str,
    #[serde(rename = "templateId")]
    template_id: String,
    #[serde(rename = "logTime")]
    log_time: Option<String>,
}

/// Writes `data` to a temporary file next to `path`, then renames it over
/// `path`: a crash or a full disk mid-write never leaves a cut-off file.
fn write_atomic(path: &Path, data: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    fs::write(&tmp, data)?;
    fs::rename(&tmp, path)
}

/// How far each log has been read. One per process: a watcher restarted on
/// another folder keeps the same map, so two runs never save over each other.
struct OffsetStore {
    path: PathBuf,
    map: Mutex<HashMap<PathBuf, u64>>,
    /// Changed since the last save.
    dirty: AtomicBool,
    /// One save at a time: they share the temporary file.
    saving: Mutex<()>,
}

impl OffsetStore {
    fn load(path: PathBuf) -> Self {
        let map = fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<HashMap<String, u64>>(&s).ok())
            .map(|m| m.into_iter().map(|(k, v)| (PathBuf::from(k), v)).collect())
            .unwrap_or_default();
        OffsetStore {
            path,
            map: Mutex::new(map),
            dirty: AtomicBool::new(false),
            saving: Mutex::new(()),
        }
    }

    fn get(&self, log: &Path) -> u64 {
        self.map.lock().ok().and_then(|m| m.get(log).copied()).unwrap_or(0)
    }

    fn set(&self, log: &Path, offset: u64) {
        if let Ok(mut m) = self.map.lock() {
            if m.insert(log.to_path_buf(), offset) != Some(offset) {
                self.dirty.store(true, Ordering::Relaxed);
            }
        }
    }

    /// Drops the logs under `root` that are gone, so the file does not grow
    /// forever. `present` is what the listing of `root` just found; only the
    /// entries missing from it are checked on disk. Other folders (one used
    /// before, maybe on a drive not plugged in) are left alone.
    fn prune(&self, root: &Path, present: &HashSet<PathBuf>) {
        let unlisted: Vec<PathBuf> = match self.map.lock() {
            Ok(m) => m
                .keys()
                .filter(|p| p.starts_with(root) && !present.contains(*p))
                .cloned()
                .collect(),
            Err(_) => return,
        };
        let gone: Vec<PathBuf> = unlisted.into_iter().filter(|p| matches!(p.try_exists(), Ok(false))).collect();
        if gone.is_empty() {
            return;
        }
        if let Ok(mut m) = self.map.lock() {
            for p in &gone {
                m.remove(p);
            }
            self.dirty.store(true, Ordering::Relaxed);
        }
    }

    /// Saves the offsets when something changed since the last save.
    fn flush(&self) {
        let _one = self.saving.lock().unwrap_or_else(|e| e.into_inner());
        let json = {
            let Ok(m) = self.map.lock() else { return };
            if !self.dirty.swap(false, Ordering::Relaxed) {
                return;
            }
            let serializable: HashMap<String, u64> = m
                .iter()
                .map(|(k, v)| (k.to_string_lossy().into_owned(), *v))
                .collect();
            serde_json::to_string(&serializable)
        };
        let saved = json
            .map_err(std::io::Error::other)
            .and_then(|j| write_atomic(&self.path, j.as_bytes()));
        if let Err(e) = saved {
            eprintln!("[log_watcher] saving {} failed: {}", self.path.display(), e);
            // Tried again on the next tick.
            self.dirty.store(true, Ordering::Relaxed);
        }
    }
}

static OFFSETS: OnceLock<Arc<OffsetStore>> = OnceLock::new();

fn offset_store(app: &AppHandle) -> Arc<OffsetStore> {
    OFFSETS
        .get_or_init(|| {
            let path = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."))
                .join(STATE_FILE);
            Arc::new(OffsetStore::load(path))
        })
        .clone()
}

/// When the logs of each session folder last grew (on `clock_ms`), shared by
/// the tails of that session.
#[derive(Default)]
struct SessionActivity(Mutex<HashMap<PathBuf, Arc<AtomicU64>>>);

impl SessionActivity {
    /// The mark of the session `log` is in, set to now: a log starting to be
    /// followed is a sign of life (a new log, or one written to again).
    fn mark_for(&self, root: &Path, log: &Path) -> Arc<AtomicU64> {
        let session = crate::startup::session_dir(root, log).unwrap_or_else(|| log.to_path_buf());
        let mark = self
            .0
            .lock()
            .map(|mut m| m.entry(session).or_default().clone())
            .unwrap_or_default();
        mark.store(clock_ms(), Ordering::Relaxed);
        mark
    }
}

/// What the threads of one watcher run share.
struct Run {
    app: AppHandle,
    root: PathBuf,
    cancel: Arc<AtomicBool>,
    offsets: Arc<OffsetStore>,
    /// The logs that have a tail thread.
    tailed: Mutex<HashSet<PathBuf>>,
    activity: SessionActivity,
}

impl Run {
    fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }

    fn untail(&self, log: &Path) {
        if let Ok(mut t) = self.tailed.lock() {
            t.remove(log);
        }
    }
}

pub(crate) fn is_application_log(path: &Path) -> bool {
    // Despite the historical name, this predicate now matches BOTH log file
    // types our parser cares about:
    //
    //   *application_<N>.log        — raid-started (`GameStarted` marker)
    //   *push-notifications_<N>.log — quest-event (`ChatMessageReceived` marker)
    //
    // EFT 1.0.x ships notification events in `push-notifications` files, not
    // `application`. The token-boundary check (space or underscore before the
    // keyword) keeps us from matching unrelated files like "deduplication.log".
    if path.extension().and_then(|e| e.to_str()) != Some("log") {
        return false;
    }
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    name.contains(" application")
        || name.contains("_application")
        || name.contains(" push-notifications")
        || name.contains("_push-notifications")
        // The end of a raid: its "userMatchOver" reaches the backend log every
        // time, while the push-notification log has it only now and then (6 of
        // 50 raids in a real log folder).
        || name.contains(" backend")
        || name.contains("_backend")
}

fn classify_template_type(t: i64) -> Option<&'static str> {
    match t {
        10 => Some("Started"),
        11 => Some("Failed"),
        12 => Some("Finished"),
        _ => None,
    }
}

fn emit_quest_from_json(app: &AppHandle, json: &Value, log_time: Option<String>) {
    // EFT 1.0+ ChatMessageReceived payload shape:
    //   {
    //     "type": "new_message",
    //     "message": {
    //       "type": 12,                                       <- 10|11|12 = Started|Failed|Finished
    //       "templateId": "657315ddab5a49b71f098853 successMessageText"
    //     }
    //   }
    //
    // templateId is a STRING (not an object) of the form "<24hex-id> <suffix>".
    // The first whitespace-delimited token is the tarkov.dev task id.
    //
    // We fall back to root-level lookup if there is no `message` wrapper, to
    // tolerate older log shapes if they reappear.
    let message = json.get("message").unwrap_or(json);
    let type_n = message.get("type").and_then(|v| v.as_i64());
    let raw_template_id = message.get("templateId").and_then(|v| v.as_str());

    if let (Some(raw), Some(t)) = (raw_template_id, type_n) {
        if let Some(status) = classify_template_type(t) {
            let id = raw.split_whitespace().next().unwrap_or(raw);
            let _ = app.emit(
                "quest-event",
                QuestEvent {
                    status,
                    template_id: id.to_string(),
                    log_time,
                },
            );
        }
    }
}

/// "GroupMatchRaidReady": a squadmate is ready. A group always enters on one
/// side, and `extendedProfile.PlayerVisualRepresentation.Info.Side` says which
/// for THIS raid ("Savage" for a Scav run, "Bear"/"Usec" for PMC) — unlike
/// `extendedProfile.Info.Side`, which is the account's PMC faction.
fn group_raid_side(json: &Value) -> Option<&'static str> {
    let side = json
        .get("extendedProfile")?
        .get("PlayerVisualRepresentation")?
        .get("Info")?
        .get("Side")?
        .as_str()?;
    match side {
        "Savage" => Some("scav"),
        "Bear" | "Usec" => Some("pmc"),
        _ => None,
    }
}

fn emit_raid_ended_from_json(app: &AppHandle, json: &Value, log_time: Option<String>) {
    let location = json
        .get("location")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let short_id = json
        .get("shortId")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let _ = app.emit(
        "raid-ended",
        RaidEnded {
            location,
            short_id,
            log_time,
        },
    );
}

/// Process one file from `start_offset` to EOF. Returns new offset.
pub fn process_file(
    app: &AppHandle,
    path: &Path,
    start_offset: u64,
) -> std::io::Result<u64> {
    let mut file = File::open(path)?;
    let len = file.metadata()?.len();
    // If file was truncated/rotated below our offset, restart from 0.
    let start = if start_offset > len { 0 } else { start_offset };
    file.seek(SeekFrom::Start(start))?;
    let mut reader = BufReader::new(file);

    // Pending parser state: when we see a marker line, we look for a JSON
    // block on subsequent lines. None = idle.
    #[derive(Clone, Copy)]
    enum Pending {
        QuestEvent,
        RaidEnded,
        GroupReady,
    }
    let mut pending: Option<Pending> = None;
    // Timestamp of the marker line that opened `pending`.
    let mut pending_time: Option<String> = None;
    let mut json_buf = String::new();
    let mut in_json = false;
    let mut bytes_read: u64 = 0;
    let mut line = String::new();

    loop {
        line.clear();
        let n = reader.read_line(&mut line)?;
        if n == 0 {
            break;
        }
        bytes_read += n as u64;

        if in_json {
            json_buf.push_str(&line);
            if line.starts_with('}') {
                // Try parse, emit, reset.
                match serde_json::from_str::<Value>(&json_buf) {
                    Ok(v) => match pending {
                        Some(Pending::QuestEvent) => {
                            emit_quest_from_json(app, &v, pending_time.take())
                        }
                        Some(Pending::RaidEnded) => {
                            emit_raid_ended_from_json(app, &v, pending_time.take())
                        }
                        Some(Pending::GroupReady) => {
                            if let Some(side) = group_raid_side(&v) {
                                let _ = app.emit(
                                    "group-raid-side",
                                    serde_json::json!({ "side": side, "logTime": pending_time.take() }),
                                );
                            }
                        }
                        None => {}
                    },
                    Err(e) => {
                        eprintln!(
                            "[log_watcher] malformed JSON in {}: {}",
                            path.display(),
                            e
                        );
                    }
                }
                in_json = false;
                pending = None;
                json_buf.clear();
            }
            continue;
        }

        if pending.is_some() {
            if line.starts_with('{') {
                in_json = true;
                json_buf.clear();
                json_buf.push_str(&line);
                continue;
            }
            // Sometimes the JSON block doesn't materialize; drop pending if we
            // see another marker-bearing line. Otherwise keep waiting briefly.
        }

        if line.contains("TRACE-NetworkGameCreate profileStatus") {
            let identity = RaidIdentity {
                location: extract_profile_status_location(&line),
                profile_key: extract_profile_status_field(&line, "Profileid: ").map(|id| profile_key(&id)),
            };
            if identity.location.is_some() || identity.profile_key.is_some() {
                if let Ok(mut cell) = raid_location_cell().lock() {
                    *cell = Some(identity);
                }
            }
        } else if line.contains("application|GameStarted") {
            let identity = raid_location_cell()
                .lock()
                .ok()
                .and_then(|mut cell| cell.take())
                .unwrap_or_default();
            let _ = app.emit(
                "raid-started",
                serde_json::json!({
                    "location": identity.location,
                    "profileKey": identity.profile_key,
                    "logTime": extract_log_time(&line),
                }),
            );
            pending = None;
        } else if line.contains("Got notification | UserMatchOver") {
            pending = Some(Pending::RaidEnded);
            pending_time = extract_log_time(&line);
        } else if line.contains("payloadType=userMatchOver") {
            // The raid is over (survived or not: the logs do not say which).
            let _ = app.emit(
                "raid-ended",
                serde_json::json!({ "location": "", "shortId": "", "logTime": extract_log_time(&line) }),
            );
        } else if line.contains("application|PrepareSelectedProfileLocally") {
            // Back in the menus. After a raid this closes it when nothing else
            // did; at log-in there is no raid open and the app ignores it.
            let _ = app.emit(
                "raid-ended",
                serde_json::json!({ "location": "", "shortId": "", "logTime": extract_log_time(&line), "soft": true }),
            );
        } else if line.contains("Got notification | ChatMessageReceived") {
            pending = Some(Pending::QuestEvent);
            pending_time = extract_log_time(&line);
        } else if line.contains("Got notification | GroupMatchRaidReady") {
            pending = Some(Pending::GroupReady);
            pending_time = extract_log_time(&line);
        }
    }

    Ok(start + bytes_read)
}

fn tail_loop(run: Arc<Run>, path: PathBuf) {
    let activity = run.activity.mark_for(&run.root, &path);
    let mut stale_checked = Instant::now();
    loop {
        if run.cancelled() {
            return;
        }
        // A newer session started (the game was reopened) and this log is
        // quiet: stop reading it. Written to again, the folder watcher picks
        // it up once more.
        if stale_checked.elapsed() >= STALE_CHECK_EVERY {
            stale_checked = Instant::now();
            if !keep_following(&run.root, &path, newest_session(&run.root).as_deref()) {
                run.untail(&path);
                return;
            }
        }
        let start = run.offsets.get(&path);
        // The size first: opening and reading a log that did not grow was
        // most of what a poll cost.
        let read = fs::metadata(&path).and_then(|m| {
            if m.len() == start {
                Ok(start)
            } else {
                process_file(&run.app, &path, start)
            }
        });
        match read {
            Ok(new_offset) => {
                if new_offset != start {
                    run.offsets.set(&path, new_offset);
                    activity.store(clock_ms(), Ordering::Relaxed);
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                // Deleted or renamed. Created again, the folder watcher
                // follows it anew.
                run.untail(&path);
                return;
            }
            Err(e) => {
                // Transient IO (the file is busy). Don't spin.
                eprintln!("[log_watcher] read {} failed: {}", path.display(), e);
                if run.cancelled() {
                    return;
                }
                thread::sleep(Duration::from_secs(2));
            }
        }
        if run.cancelled() {
            return;
        }
        thread::sleep(poll_interval(activity.load(Ordering::Relaxed), clock_ms()));
    }
}

/// The logs already there: the game's current session is followed; every
/// older log is read once, in the background, from where it was left.
fn scan_existing(run: &Arc<Run>) {
    let mut logs = Vec::new();
    collect_logs(&run.root, &mut logs);
    // An empty listing may be a folder that could not be read: prune nothing.
    if !logs.is_empty() {
        let present: HashSet<PathBuf> = logs.iter().map(|l| l.path.clone()).collect();
        run.offsets.prune(&run.root, &present);
    }
    let newest = newest_session(&run.root);
    // The listing's write time is right for every log but the ones the game
    // has open, and those are in its newest session.
    let (follow, once): (Vec<LogFile>, Vec<LogFile>) = logs
        .into_iter()
        .partition(|l| in_newest(&run.root, &l.path, newest.as_deref()) || written_lately(l.modified));
    for l in follow {
        start_tail(run, l.path);
    }
    if once.is_empty() {
        return;
    }
    let run = run.clone();
    thread::spawn(move || {
        for log in once {
            if run.cancelled() {
                return;
            }
            let start = run.offsets.get(&log.path);
            // Read to the end already (nearly all of them): not even opened.
            if log.len == start {
                continue;
            }
            if let Ok(new_offset) = process_file(&run.app, &log.path, start) {
                if new_offset != start {
                    run.offsets.set(&log.path, new_offset);
                }
            }
        }
    });
}

fn start_tail(run: &Arc<Run>, path: PathBuf) {
    if let Ok(mut t) = run.tailed.lock() {
        if !t.insert(path.clone()) {
            return;
        }
    }
    let run = run.clone();
    thread::spawn(move || tail_loop(run, path));
}

/// Restart the watcher with a specific logs directory. Signals any threads
/// from a previous `restart` call to exit cooperatively, then spawns fresh
/// tail/watcher threads for the new directory.
pub fn restart(app: AppHandle, logs_dir: PathBuf) {
    let cancel = {
        let mut cell = cancel_cell().lock().unwrap();
        if let Some(old) = cell.take() {
            old.store(true, Ordering::Relaxed);
        }
        let cancel = Arc::new(AtomicBool::new(false));
        *cell = Some(cancel.clone());
        cancel
    };
    // What the previous run read is saved now, not on its next tick.
    if let Some(offsets) = OFFSETS.get() {
        offsets.flush();
    }

    thread::spawn(move || {
        let run = Arc::new(Run {
            offsets: offset_store(&app),
            app,
            root: logs_dir,
            cancel,
            tailed: Mutex::new(HashSet::new()),
            activity: SessionActivity::default(),
        });

        // Tail every existing application.log under the logs root. The persisted
        // offset ensures we don't re-emit events for sessions already processed.
        scan_existing(&run);

        // The game's session folders already there: a new one means the game
        // has just started (EFT makes one each time it starts).
        let sessions: Mutex<HashSet<PathBuf>> = Mutex::new(
            fs::read_dir(&run.root)
                .map(|it| it.flatten().filter(entry_is_dir).map(|e| e.path()).collect())
                .unwrap_or_default(),
        );

        // Watch for newly-created log files.
        let run_for_watcher = run.clone();
        let watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| match res {
            Ok(ev) => {
                let run = &run_for_watcher;
                // Replaced by a watcher on another folder: nothing more to say.
                if run.cancelled() {
                    return;
                }
                if matches!(ev.kind, EventKind::Create(_)) {
                    for path in &ev.paths {
                        let Some(dir) = crate::startup::session_dir(&run.root, path) else { continue };
                        if sessions.lock().unwrap().insert(dir) {
                            let _ = run.app.emit(crate::startup::GAME_LAUNCHED, serde_json::json!({}));
                        }
                    }
                }
                if matches!(ev.kind, EventKind::Create(_) | EventKind::Modify(_)) {
                    for path in ev.paths {
                        if is_application_log(&path) {
                            start_tail(run, path);
                        }
                    }
                }
            }
            Err(e) => eprintln!("[log_watcher] notify error: {}", e),
        });
        let watcher = match watcher {
            Ok(mut w) => match w.watch(&run.root, RecursiveMode::Recursive) {
                Ok(()) => Some(w),
                Err(e) => {
                    eprintln!("[log_watcher] failed to watch {}: {}", run.root.display(), e);
                    None
                }
            },
            Err(e) => {
                eprintln!("[log_watcher] failed to start notify watcher: {}", e);
                None
            }
        };

        // Keep the watcher alive until cancelled, saving the offsets read
        // meanwhile (the tails only mark them changed).
        while !run.cancelled() {
            thread::sleep(SAVE_EVERY);
            run.offsets.flush();
        }
        run.offsets.flush();
        drop(watcher);
    });
}

/// Convenience wrapper for bootstrap. Calls `restart(app, logs_dir)` on `Ok`,
/// or logs the error on `Err` without spawning anything.
pub fn start_with_resolver(app: AppHandle, logs_dir: Result<PathBuf, String>) {
    match logs_dir {
        Ok(p) => restart(app, p),
        Err(e) => eprintln!("[log_watcher] no logs dir: {}", e),
    }
}

/// Walk every `*application.log` under the EFT logs dir, sorted by mtime
/// (oldest first), and re-process each from offset 0 through the same parser
/// that the live watcher uses. Used by the `replay_past_logs` Tauri command.
///
/// Returns Ok(count_of_files_processed). Per-file IO errors are logged to
/// stderr and skipped — a single bad file doesn't abort the whole replay.
pub fn replay_past_logs(app: &AppHandle, logs_dir: &Path) -> Result<usize, String> {
    let mut files = Vec::new();
    collect_logs(logs_dir, &mut files);
    files.sort_by_key(|l| l.modified.unwrap_or(SystemTime::UNIX_EPOCH));

    let mut processed = 0usize;
    for LogFile { path, .. } in &files {
        match process_file(app, path, 0) {
            Ok(_) => {
                processed += 1;
            }
            Err(e) => {
                eprintln!("[log_watcher] replay skip {}: {}", path.display(), e);
            }
        }
    }
    Ok(processed)
}

/// What a log says about which side each raid was on: every raid start with
/// its profile fingerprint, and every squad notification's side. The front end
/// learns PMC vs Scav from these (state/raidHistory.ts `learnSides`).
#[derive(Serialize, Deserialize, Default, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SideScan {
    raids: Vec<SideScanRaid>,
    groups: Vec<SideScanGroup>,
    /// Raid ends, so an old start does not look like a raid still running.
    ends: Vec<SideScanEnd>,
}

impl SideScan {
    fn append(&mut self, other: SideScan) {
        self.raids.extend(other.raids);
        self.groups.extend(other.groups);
        self.ends.extend(other.ends);
    }
}

#[derive(Serialize, Deserialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SideScanEnd {
    location: Option<String>,
    log_time: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SideScanRaid {
    location: Option<String>,
    profile_key: String,
    log_time: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SideScanGroup {
    /// "pmc" or "scav" (group_raid_side).
    side: String,
    log_time: Option<String>,
}

/// Same markers as `process_file`, but collected instead of emitted, and
/// nothing else: no quest events. Pure, for tests.
fn scan_sides_in_text(text: &str, out: &mut SideScan) {
    #[derive(Clone, Copy, PartialEq)]
    enum Kind {
        Group,
        End,
    }
    let mut identity: Option<RaidIdentity> = None;
    // Which notification's JSON block comes next, and the time of its marker line.
    let mut pending: Option<(Kind, Option<String>)> = None;
    let mut json_buf = String::new();
    let mut in_json = false;
    for line in text.lines() {
        if in_json {
            json_buf.push_str(line);
            json_buf.push('\n');
            if line.starts_with('}') {
                if let (Ok(v), Some((kind, time))) = (serde_json::from_str::<Value>(&json_buf), pending.take()) {
                    match kind {
                        Kind::Group => {
                            if let Some(side) = group_raid_side(&v) {
                                out.groups.push(SideScanGroup { side: side.to_string(), log_time: time });
                            }
                        }
                        Kind::End => {
                            let location = v.get("location").and_then(|l| l.as_str()).filter(|l| !l.is_empty()).map(str::to_owned);
                            out.ends.push(SideScanEnd { location, log_time: time });
                        }
                    }
                }
                in_json = false;
                pending = None;
                json_buf.clear();
            }
            continue;
        }
        if pending.is_some() && line.starts_with('{') {
            in_json = true;
            json_buf.clear();
            json_buf.push_str(line);
            json_buf.push('\n');
            continue;
        }
        if line.contains("TRACE-NetworkGameCreate profileStatus") {
            identity = Some(RaidIdentity {
                location: extract_profile_status_location(line),
                profile_key: extract_profile_status_field(line, "Profileid: ").map(|id| profile_key(&id)),
            });
        } else if line.contains("application|GameStarted") {
            if let Some(id) = identity.take() {
                if let Some(key) = id.profile_key {
                    out.raids.push(SideScanRaid { location: id.location, profile_key: key, log_time: extract_log_time(line) });
                }
            }
        } else if line.contains("Got notification | GroupMatchRaidReady") {
            pending = Some((Kind::Group, extract_log_time(line)));
        } else if line.contains("Got notification | UserMatchOver") {
            pending = Some((Kind::End, extract_log_time(line)));
        } else if line.contains("payloadType=userMatchOver") {
            out.ends.push(SideScanEnd { location: None, log_time: extract_log_time(line) });
        } else if line.contains("Got notification |") {
            pending = None;
        }
    }
}

/// Reads every application / push-notification log for raid sides. About a
/// megabyte for months of play, so it runs on every start: PMC vs Scav is then
/// known without the player first running "Sync past logs".
#[tauri::command]
pub async fn scan_raid_sides(app: AppHandle, state: State<'_, eft_config::EftConfigState>) -> Result<SideScan, String> {
    let cfg = state.0.lock().map_err(|e| e.to_string())?.clone();
    let cache = side_cache_path(&app);
    tauri::async_runtime::spawn_blocking(move || -> Result<SideScan, String> {
        let logs_dir = eft_config::resolve_logs_dir(&cfg)?;
        Ok(scan_sides_in_dir(&logs_dir, cache.as_deref()))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The same scan, for the linked PC (blocking; None when the logs folder is unknown).
pub fn scan_sides_for(app: &AppHandle) -> Option<SideScan> {
    let state = app.try_state::<eft_config::EftConfigState>()?;
    let cfg = state.0.lock().ok()?.clone();
    let logs_dir = eft_config::resolve_logs_dir(&cfg).ok()?;
    Some(scan_sides_in_dir(&logs_dir, side_cache_path(app).as_deref()))
}

/// What each old log said about raid sides (see `scan_sides_in_dir`).
const SIDE_CACHE_FILE: &str = "log_side_scan_cache.json";
/// Bump when `scan_sides_in_text` changes what it collects: an older cache is
/// then ignored and every log read again.
const SIDE_CACHE_VERSION: u32 = 1;

#[derive(Serialize, Deserialize, Default)]
struct SideCache {
    version: u32,
    /// By log path.
    files: HashMap<String, SideCacheEntry>,
}

/// One log's scan, valid while the log keeps this size and write time.
#[derive(Serialize, Deserialize)]
struct SideCacheEntry {
    len: u64,
    /// Last write time, in ns since the Unix epoch.
    modified: u64,
    scan: SideScan,
}

fn side_cache_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join(SIDE_CACHE_FILE))
}

fn load_side_cache(path: &Path) -> SideCache {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<SideCache>(&s).ok())
        .filter(|c| c.version == SIDE_CACHE_VERSION)
        .unwrap_or_default()
}

fn nanos_since_epoch(t: SystemTime) -> Option<u64> {
    let since = t.duration_since(SystemTime::UNIX_EPOCH).ok()?;
    u64::try_from(since.as_nanos()).ok()
}

/// What one log says about raid sides; None when it cannot be read right now
/// (it is then read again next time).
fn read_sides(path: &Path) -> Option<SideScan> {
    let mut out = SideScan::default();
    match fs::read_to_string(path) {
        Ok(text) => scan_sides_in_text(&text, &mut out),
        // Not UTF-8: it says nothing, as before.
        Err(e) if e.kind() == std::io::ErrorKind::InvalidData => {}
        Err(_) => return None,
    }
    Some(out)
}

/// Every log's raid sides, in listing order. With a cache (`cache_path`), a
/// log of an older session is read once: its scan is kept by its size and
/// write time, and only the game's newest session is read every time (months
/// of logs are ~12 MB; a session, a few hundred KB).
fn scan_sides_in_dir(logs_dir: &Path, cache_path: Option<&Path>) -> SideScan {
    // The start and a link connection can scan at the same time: one at a
    // time, so they do not write the cache over each other.
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());
    let _one = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());

    let mut files = Vec::new();
    collect_logs(logs_dir, &mut files);
    let newest = newest_session(logs_dir);
    let mut old = cache_path.map(load_side_cache).unwrap_or_default();
    let mut fresh: HashMap<String, SideCacheEntry> = HashMap::with_capacity(files.len());
    let mut changed = false;
    let mut scan = SideScan::default();
    for f in files {
        let key = f.path.to_string_lossy().into_owned();
        // The game may still be writing its newest session, and the folder
        // listing lags behind a file kept open: read every time, never cached.
        let live = newest.as_deref().is_some_and(|n| f.path.starts_with(n));
        let stamp = f.modified.and_then(nanos_since_epoch).filter(|_| !live);
        let cached = stamp.and_then(|s| old.files.remove(&key).filter(|e| e.len == f.len && e.modified == s));
        let file_scan = match cached {
            Some(entry) => {
                let s = entry.scan.clone();
                fresh.insert(key, entry);
                s
            }
            None => {
                let Some(found) = read_sides(&f.path) else { continue };
                if let Some(modified) = stamp {
                    fresh.insert(key, SideCacheEntry { len: f.len, modified, scan: found.clone() });
                    changed = true;
                }
                found
            }
        };
        scan.append(file_scan);
    }
    // Logs that are gone (or now in the newest session) leave the cache too.
    changed |= !old.files.is_empty();
    if let (true, Some(path)) = (changed, cache_path) {
        let cache = SideCache { version: SIDE_CACHE_VERSION, files: fresh };
        let saved = serde_json::to_vec(&cache)
            .map_err(std::io::Error::other)
            .and_then(|json| write_atomic(path, &json));
        if let Err(e) = saved {
            eprintln!("[log_watcher] saving {} failed: {}", path.display(), e);
        }
    }
    scan
}

#[tauri::command]
pub async fn replay_past_logs_cmd(
    app: AppHandle,
    state: State<'_, eft_config::EftConfigState>,
) -> Result<usize, String> {
    let cfg = state.0.lock().map_err(|e| e.to_string())?.clone();
    // Hundreds of logs, about 12 MB: off the window's thread.
    tauri::async_runtime::spawn_blocking(move || {
        let logs_dir = eft_config::resolve_logs_dir(&cfg)?;
        replay_past_logs(&app, &logs_dir)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_the_current_session_is_followed_closely() {
        let root = std::env::temp_dir().join(format!("moa-logs-{}", std::process::id()));
        let old = root.join("log_2026.11.18_21-43-38_1.3.0.2.48779");
        let new = root.join("log_2026.11.19_14-15-40_1.3.0.2.48779");
        std::fs::create_dir_all(&old).unwrap();
        std::fs::create_dir_all(&new).unwrap();
        let old_log = old.join("2026.11.18_21-43-38_1.3.0.2.48779 application_000.log");
        let new_log = new.join("2026.11.19_14-15-40_1.3.0.2.48779 application_000.log");
        std::fs::write(&old_log, "x").unwrap();
        std::fs::write(&new_log, "x").unwrap();
        // An old log last written two days ago.
        let two_days = std::time::SystemTime::now() - std::time::Duration::from_secs(48 * 3600);
        std::fs::File::options().write(true).open(&old_log).unwrap().set_modified(two_days).unwrap();
        let newest = newest_session(&root);
        assert_eq!(newest.as_deref(), Some(new.as_path()));
        assert!(keep_following(&root, &new_log, newest.as_deref()));
        assert!(!keep_following(&root, &old_log, newest.as_deref()), "an old session is read once, not followed");
        let _ = std::fs::remove_dir_all(&root);
    }

    use super::*;

    /// An empty folder of its own for one test.
    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("moa-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn polls_quickly_only_while_the_session_grows() {
        let min = 60_000;
        assert_eq!(poll_interval(0, 0), POLL_ACTIVE);
        assert_eq!(poll_interval(10 * min, 14 * min), POLL_ACTIVE);
        assert_eq!(poll_interval(10 * min, 15 * min), POLL_IDLE);
        assert_eq!(poll_interval(10 * min, 600 * min), POLL_IDLE);
        // Marked by another tail between this one's two reads of the clock.
        assert_eq!(poll_interval(5_000, 4_000), POLL_ACTIVE);
    }

    /// The push-notification log can stay quiet for half an hour in the
    /// middle of play: its tail goes by the whole session, not by itself.
    #[test]
    fn the_logs_of_a_session_share_one_activity_mark() {
        let root = Path::new(r"C:\Games\EFT\Logs");
        let session = root.join("log_2026.11.19_14-15-40_1.3.0.2.48779");
        let other = root.join("log_2026.11.18_21-43-38_1.3.0.2.48779");
        let activity = SessionActivity::default();
        let app = activity.mark_for(root, &session.join("2026.11.19_14-15-40_1.3.0.2.48779 application_000.log"));
        let push = activity.mark_for(root, &session.join("2026.11.19_14-15-40_1.3.0.2.48779 push-notifications_000.log"));
        let old = activity.mark_for(root, &other.join("2026.11.18_21-43-38_1.3.0.2.48779 application_000.log"));
        assert!(Arc::ptr_eq(&app, &push));
        assert!(!Arc::ptr_eq(&app, &old));
        // The application log grew just now: the quiet push log polls quickly too.
        let now = 60 * 60_000;
        app.store(now, Ordering::Relaxed);
        assert_eq!(poll_interval(push.load(Ordering::Relaxed), now + 1_000), POLL_ACTIVE);
        assert_eq!(poll_interval(push.load(Ordering::Relaxed), now + 5 * 60_000), POLL_IDLE);
    }

    #[test]
    fn lists_the_logs_of_every_session_from_the_folder_listing() {
        let root = temp_dir("collect");
        let session = root.join("log_2026.11.19_14-15-40_1.3.0.2.48779");
        fs::create_dir_all(&session).unwrap();
        let log = session.join("2026.11.19_14-15-40_1.3.0.2.48779 application_000.log");
        fs::write(&log, "12345").unwrap();
        fs::write(session.join("2026.11.19_14-15-40_1.3.0.2.48779 errors_000.log"), "x").unwrap();
        let notes = root.join("notes.txt");
        fs::write(&notes, "x").unwrap();
        let mut logs = Vec::new();
        collect_logs(&root, &mut logs);
        assert_eq!(logs.len(), 1);
        assert_eq!(logs[0].path, log);
        assert_eq!(logs[0].len, 5);
        assert!(written_lately(logs[0].modified));
        let entries: Vec<fs::DirEntry> = fs::read_dir(&root).unwrap().flatten().collect();
        let dir = entries.iter().find(|e| e.path() == session).unwrap();
        let file = entries.iter().find(|e| e.path() == notes).unwrap();
        assert!(entry_is_dir(dir) && !entry_is_file(dir));
        assert!(entry_is_file(file) && !entry_is_dir(file));
        assert_eq!(newest_session(&root), Some(session));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn offsets_are_saved_only_when_changed_and_forget_logs_that_are_gone() {
        let dir = temp_dir("offsets");
        let state = dir.join("app-data").join(STATE_FILE);
        let kept = dir.join("kept application_000.log");
        let gone = dir.join("gone application_000.log");
        fs::write(&kept, "x").unwrap();
        let saved = |path: &Path| -> HashMap<String, u64> { serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap() };

        let store = OffsetStore::load(state.clone());
        assert_eq!(store.get(&kept), 0);
        store.flush();
        assert!(!state.exists(), "nothing read, nothing written");
        store.set(&kept, 10);
        store.set(&gone, 20);
        store.flush();
        let on_disk = saved(&state);
        assert_eq!(on_disk.len(), 2);
        assert_eq!(on_disk[&*kept.to_string_lossy()], 10);
        let mut tmp = state.as_os_str().to_owned();
        tmp.push(".tmp");
        assert!(!PathBuf::from(tmp).exists(), "written to a temporary file, then renamed");

        // The same offset again is no change: nothing is written.
        fs::remove_file(&state).unwrap();
        store.set(&kept, 10);
        store.flush();
        assert!(!state.exists());

        // A restart reads the offsets back; a log that is gone loses its entry,
        // one in another folder (a drive not plugged in?) keeps it.
        let elsewhere = temp_dir("offsets-elsewhere").join("x application_000.log");
        store.set(&kept, 11);
        store.set(&elsewhere, 30);
        store.flush();
        let again = OffsetStore::load(state.clone());
        assert_eq!(again.get(&kept), 11);
        assert_eq!(again.get(&gone), 20);
        again.prune(&dir, &HashSet::new());
        assert_eq!(again.get(&kept), 11, "still on disk: kept even when not listed");
        assert_eq!(again.get(&gone), 0);
        assert_eq!(again.get(&elsewhere), 30);
        again.flush();
        assert_eq!(saved(&state).len(), 2);
        let _ = fs::remove_dir_all(&dir);
        let _ = fs::remove_dir_all(elsewhere.parent().unwrap());
    }

    /// A raid start as the application log writes it.
    fn raid_start(time: &str, profile: &str, location: &str) -> String {
        format!(
            "{time}|1.3|Debug|application|TRACE-NetworkGameCreate profileStatus: 'Profileid: {profile}, Status: Busy, RaidMode: Online, Location: {location}, Sid: x'\n{time}|1.3|Info|application|GameStarted:90.89(90.89)\n"
        )
    }

    fn sorted_keys(scan: &SideScan) -> Vec<String> {
        let mut keys: Vec<String> = scan.raids.iter().map(|r| r.profile_key.clone()).collect();
        keys.sort();
        keys
    }

    fn sorted(mut keys: Vec<String>) -> Vec<String> {
        keys.sort();
        keys
    }

    #[test]
    fn side_scan_reads_old_sessions_once_and_the_newest_every_time() {
        let root = temp_dir("sides");
        let old_dir = root.join("log_2026.11.18_21-43-38_1.3.0.2.48779");
        let new_dir = root.join("log_2026.11.19_14-15-40_1.3.0.2.48779");
        fs::create_dir_all(&old_dir).unwrap();
        fs::create_dir_all(&new_dir).unwrap();
        let old_log = old_dir.join("2026.11.18_21-43-38_1.3.0.2.48779 application_000.log");
        let new_log = new_dir.join("2026.11.19_14-15-40_1.3.0.2.48779 application_000.log");
        fs::write(&old_log, raid_start("2026-11-18 21:50:00.000", "aaaa", "bigmap")).unwrap();
        fs::write(&new_log, raid_start("2026-11-19 14:20:00.000", "bbbb", "Sandbox")).unwrap();
        let cache = root.join("app-data").join(SIDE_CACHE_FILE);

        let first = scan_sides_in_dir(&root, Some(&cache));
        assert_eq!(first, scan_sides_in_dir(&root, None), "the cache changes nothing in the result");
        assert_eq!(sorted_keys(&first), sorted(vec![profile_key("aaaa"), profile_key("bbbb")]));
        let kept = load_side_cache(&cache);
        assert_eq!(kept.files.len(), 1, "only the older session is cached");
        assert!(kept.files.contains_key(&*old_log.to_string_lossy()));

        // Same size and write time: the old log comes from the cache, unread.
        let stamp = fs::metadata(&old_log).unwrap().modified().unwrap();
        fs::write(&old_log, raid_start("2026-11-18 21:50:00.000", "cccc", "bigmap")).unwrap();
        File::options().write(true).open(&old_log).unwrap().set_modified(stamp).unwrap();
        // The newest session is read every time.
        fs::write(&new_log, raid_start("2026-11-19 14:20:00.000", "dddd", "Sandbox")).unwrap();
        let second = scan_sides_in_dir(&root, Some(&cache));
        assert_eq!(sorted_keys(&second), sorted(vec![profile_key("aaaa"), profile_key("dddd")]));

        // Another size: read again.
        fs::write(&old_log, raid_start("2026-11-18 21:50:00.000", "eeeeee", "bigmap")).unwrap();
        let third = scan_sides_in_dir(&root, Some(&cache));
        assert_eq!(sorted_keys(&third), sorted(vec![profile_key("eeeeee"), profile_key("dddd")]));

        // A log that is gone leaves the cache.
        fs::remove_dir_all(&old_dir).unwrap();
        let fourth = scan_sides_in_dir(&root, Some(&cache));
        assert_eq!(sorted_keys(&fourth), vec![profile_key("dddd")]);
        assert!(load_side_cache(&cache).files.is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn matches_real_eft_filenames() {
        // Verbatim shapes seen on Moacir's S:\Games\Escape From Tarkov\Logs
        // (EFT 1.0.5.0.45272, 2026-05-28).
        let cases = [
            "2026.05.28_15-59-03_1.0.5.0.45272 application_0.log",
            "2026.05.28_15-59-03_1.0.5.0.45272 application_001.log",
            "2026.05.28_15-59-03_1.0.5.0.45272 application_000.log",
            "2026.05.27_22-44-11_1.0.5.0.45272_application_0.log",
            "2026.05.27_22-44-11_1.0.5.0.45272 application.log",
            // push-notifications variants — where quest-event marker actually lives
            "2026.05.28_15-59-03_1.0.5.0.45272 push-notifications_000.log",
            "2026.05.28_15-59-03_1.0.5.0.45272_push-notifications_0.log",
        ];
        for c in cases {
            assert!(
                is_application_log(&PathBuf::from(c)),
                "should match: {}",
                c
            );
        }
    }

    #[test]
    fn rejects_non_application_logs() {
        let cases = [
            // (backend logs ARE read now: the end of a raid is reliable only there)
            "2026.05.28_15-59-03_1.0.5.0.45272 output_000.log",
            "2026.05.28_15-59-03_1.0.5.0.45272 spatial-audio_0.log",
            "2026.05.28_15-59-03_1.0.5.0.45272 errors_000.log",
            "2026.05.28_15-59-03_1.0.5.0.45272 network-messages_000.log",
            "2026.05.28_15-59-03_1.0.5.0.45272 application_0.txt", // wrong ext
            "deduplication.log",                                    // word boundary check
        ];
        for c in cases {
            assert!(
                !is_application_log(&PathBuf::from(c)),
                "should reject: {}",
                c
            );
        }
    }

    #[test]
    fn extracts_log_time_prefix() {
        assert_eq!(
            extract_log_time("2026-11-09 22:23:59.829|1.3.0.1.48558|Info|application|GameStarted"),
            Some("2026-11-09 22:23:59.829".to_string())
        );
        assert_eq!(extract_log_time("{"), None);
        assert_eq!(extract_log_time("not a timestamp at all, but long enough"), None);
        // Multi-byte text must not panic on the byte slice.
        assert_eq!(extract_log_time("ééééééééééééééééééééééé"), None);
    }

    #[test]
    fn fingerprints_the_profile_id_without_exposing_it() {
        let line = "2026-11-09 22:21:07.976|1.3.0.1.48558|Debug|application|TRACE-NetworkGameCreate profileStatus: 'Profileid: 0123456789abcdef01234567, Status: Busy, RaidMode: Online, Location: Sandbox, Sid: x'";
        let id = extract_profile_status_field(line, "Profileid: ").unwrap();
        assert_eq!(id, "0123456789abcdef01234567");
        let key = profile_key(&id);
        assert_eq!(key.len(), 16);
        assert!(!key.contains(&id[..8]));
        // Stable: the same id always maps to the same key, a different id does not.
        assert_eq!(key, profile_key("0123456789abcdef01234567"));
        assert_ne!(key, profile_key("0123456789abcdef01234568"));
        // FNV-1a 64 reference value for the empty string.
        assert_eq!(profile_key(""), "cbf29ce484222325");
    }

    #[test]
    fn reads_the_raid_side_from_a_group_ready_notification() {
        let scav: Value = serde_json::from_str(
            r#"{"type":"groupMatchRaidReady","extendedProfile":{"Info":{"Side":"Bear"},"PlayerVisualRepresentation":{"Info":{"Side":"Savage"}}}}"#,
        )
        .unwrap();
        assert_eq!(group_raid_side(&scav), Some("scav"));
        let pmc: Value = serde_json::from_str(
            r#"{"extendedProfile":{"Info":{"Side":"Bear"},"PlayerVisualRepresentation":{"Info":{"Side":"Usec"}}}}"#,
        )
        .unwrap();
        assert_eq!(group_raid_side(&pmc), Some("pmc"));
        let none: Value = serde_json::from_str(r#"{"extendedProfile":{"Info":{"Side":"Bear"}}}"#).unwrap();
        assert_eq!(group_raid_side(&none), None);
    }

    #[test]
    fn extracts_location_from_profile_status_line() {
        // Verbatim from Moacir's application log (EFT 1.0.5.0.45272, 2026-06-01),
        // truncated at the Sid like the real grep output.
        let sandbox = "2026-06-01 20:45:29.464|1.0.5.0.45272|Debug|application|TRACE-NetworkGameCreate profileStatus: 'Profileid: 5e40a07cfe16a1113d12e9b1, Status: Busy, RaidMode: Online, Ip: 45.134.141.149, Port: 17002, Location: Sandbox, Sid: xyz'";
        assert_eq!(
            extract_profile_status_location(sandbox).as_deref(),
            Some("Sandbox")
        );

        let streets = "2026-06-01 21:26:16.635|1.0.5.0.45272|Debug|application|TRACE-NetworkGameCreate profileStatus: 'Profileid: 5e40a07cfe16a1113d12e9b1, Status: Busy, RaidMode: Online, Ip: 149.22.83.114, Port: 17015, Location: TarkovStreets";
        assert_eq!(
            extract_profile_status_location(streets).as_deref(),
            Some("TarkovStreets")
        );

        // No Location field → None (don't invent a map).
        assert_eq!(
            extract_profile_status_location("Debug|application|TRACE-NetworkGameCreate profileStatus: 'Status: Busy'"),
            None
        );
    }

    #[test]
    fn parses_finished_quest_event_json() {
        // Exact JSON shape verified from Moacir's push-notifications log for
        // the "First in Line" quest completion. message.type=12 maps to
        // "Finished". The templateId string carries the task id followed by
        // a space-separated suffix tag we strip off.
        let raw = r#"{
            "type": "new_message",
            "eventId": "6a18988bc2b596187c067b8d",
            "message": {
                "type": 12,
                "templateId": "657315ddab5a49b71f098853 successMessageText"
            }
        }"#;
        let v: serde_json::Value = serde_json::from_str(raw).unwrap();
        // We can't easily invoke emit_quest_from_json without an AppHandle,
        // so test the extraction logic directly: it must split off the suffix.
        let message = v.get("message").unwrap();
        let t = message.get("type").and_then(|x| x.as_i64()).unwrap();
        let raw_id = message.get("templateId").and_then(|x| x.as_str()).unwrap();
        let id = raw_id.split_whitespace().next().unwrap();
        assert_eq!(t, 12);
        assert_eq!(classify_template_type(t), Some("Finished"));
        assert_eq!(id, "657315ddab5a49b71f098853");
    }

    #[test]
    fn parses_started_quest_event_json() {
        let raw = r#"{
            "type": "new_message",
            "message": {
                "type": 10,
                "templateId": "5967733e86f774602332fc84 description"
            }
        }"#;
        let v: serde_json::Value = serde_json::from_str(raw).unwrap();
        let message = v.get("message").unwrap();
        let t = message.get("type").and_then(|x| x.as_i64()).unwrap();
        let raw_id = message.get("templateId").and_then(|x| x.as_str()).unwrap();
        let id = raw_id.split_whitespace().next().unwrap();
        assert_eq!(t, 10);
        assert_eq!(classify_template_type(t), Some("Started"));
        assert_eq!(id, "5967733e86f774602332fc84");
    }

    /// A raid's end from the backend log (where it is always written), and the
    /// backend log is among the files read.
    #[test]
    fn a_raid_ends_by_the_backend_log() {
        assert!(is_application_log(Path::new("2026.11.17_20-27-12_1.3.0.2.48779 backend_000.log")));
        let mut out = SideScan::default();
        scan_sides_in_text(
            "2026-11-17 21:53:25.709|1.3.0.2.48779|Info|backend|WebSocketSharp - binary message received: type=Notification, trackingId=x, payloadType=userMatchOver, payloadLength=10\n",
            &mut out,
        );
        assert_eq!(out.ends.len(), 1);
        assert_eq!(out.ends[0].location, None);
        assert_eq!(out.ends[0].log_time.as_deref(), Some("2026-11-17 21:53:25.709"));
    }

    #[test]
    fn scans_raid_sides_without_emitting() {
        let text = "2026-11-10 20:12:00.000|1.3|Info|push-notifications|Got notification | GroupMatchRaidReady
{
\"extendedProfile\": {\"PlayerVisualRepresentation\": {\"Info\": {\"Side\": \"Savage\"}}}
}
2026-11-10 20:13:41.277|1.3|Debug|application|TRACE-NetworkGameCreate profileStatus: 'Profileid: 0123abcd, Status: Busy, RaidMode: Online, Location: factory4_day, Sid: x'
2026-11-10 20:14:32.841|1.3|Info|application|GameStarted:90.89(90.89)
";
        let mut scan = SideScan::default();
        scan_sides_in_text(text, &mut scan);
        assert_eq!(scan.groups.len(), 1);
        assert_eq!(scan.groups[0].side, "scav");
        assert_eq!(scan.raids.len(), 1);
        assert_eq!(scan.raids[0].location.as_deref(), Some("factory4_day"));
        assert_eq!(scan.raids[0].profile_key, profile_key("0123abcd"));
        assert!(!serde_json::to_string(&scan).unwrap().contains("0123abcd"));
    }

    /// cargo test real_side_scan -- --ignored --nocapture, with MOA_LOGS_DIR set.
    #[test]
    #[ignore]
    fn real_side_scan() {
        let Ok(dir) = std::env::var("MOA_LOGS_DIR") else { return };
        let mut files = Vec::new();
        collect_logs(Path::new(&dir), &mut files);
        let mut scan = SideScan::default();
        for f in &files {
            if let Ok(t) = fs::read_to_string(&f.path) { scan_sides_in_text(&t, &mut scan); }
        }
        let keys: std::collections::BTreeSet<_> = scan.raids.iter().map(|r| r.profile_key.clone()).collect();
        let scav = scan.groups.iter().filter(|g| g.side == "scav").count();
        println!("files={} raids={} profiles={} groups={} (scav {})", files.len(), scan.raids.len(), keys.len(), scan.groups.len(), scav);
        let out: Vec<String> = scan.raids.iter().map(|r| format!("R|{}|{}|{}", r.log_time.clone().unwrap_or_default(), r.location.clone().unwrap_or_default(), r.profile_key))
            .chain(scan.groups.iter().map(|g| format!("G|{}|{}", g.log_time.clone().unwrap_or_default(), g.side))).collect();
        std::fs::write(std::env::temp_dir().join("side-scan.txt"), out.join("
")).unwrap();

        // What the cache saves: a scan without it, the one that fills it, one that uses it.
        let cache = std::env::temp_dir().join(format!("moa-side-cache-{}.json", std::process::id()));
        let _ = fs::remove_file(&cache);
        let timed = |cache: Option<&Path>| {
            let t = Instant::now();
            let s = scan_sides_in_dir(Path::new(&dir), cache);
            (s, t.elapsed())
        };
        let (plain, uncached) = timed(None);
        let (filled, filling) = timed(Some(&cache));
        let (warm, cached) = timed(Some(&cache));
        assert_eq!(plain, filled);
        assert_eq!(plain, warm);
        println!("side scan: {uncached:?} without the cache, {filling:?} filling it, {cached:?} with it");
        let _ = fs::remove_file(&cache);
    }
}

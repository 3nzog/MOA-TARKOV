// Opening the .exe directly does what "Abrir Tarkov MoA.bat" does first: it
// asks GitHub whether there is a newer version and, when there is, hands over
// to the .bat (which downloads it, rebuilds and opens the new .exe) and quits.
//
// Only for the folder this app was built from by the .bat: a git checkout with
// the .bat beside it. Without git, without internet or when GitHub takes too
// long, the app just opens as it is. Git never asks for a login here
// (no prompt, no credential helper): the repository is public.
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const LAUNCHER: &str = "Abrir Tarkov MoA.bat";
/// Set by the .bat (and by this hand-over) on the .exe it starts: it has just
/// checked, so the .exe does not check again (nor loop when the update failed).
pub const FROM_LAUNCHER: &str = "MOA_FROM_LAUNCHER";
/// Everything in the folder but the game's data (prices, quests, the wipe
/// date). GitHub refreshes that every day, and the app downloads it by itself
/// (src/api/snapshotFiles.ts): a commit with nothing else in it is not a new
/// version. It used to count as one, so the app was rebuilt every single day.
const CODE: [&str; 3] = ["--", ".", ":(exclude)data"];
/// The commit this .exe was built from (build.rs); empty outside a git folder.
const BUILT_FROM: &str = env!("MOA_COMMIT");
/// Written by the .bat when a version does not build on this PC: the commit
/// and a word for the reason.
const FAIL_NOTE: &str = r"src-tauri\target\release\moa-build-failed.txt";
/// How long a version that did not build is left alone before trying again.
const FAIL_PAUSE: Duration = Duration::from_secs(24 * 3600);
/// Tells the .bat the player asked for the update: it builds even next to the game.
const UPDATE_NOW: &str = "MOA_UPDATE_NOW";
const FETCH_TIMEOUT: Duration = Duration::from_secs(6);
/// How long what GitHub said at start still answers the window's first check.
const START_FETCH_FRESH: Duration = Duration::from_secs(60);

/// When this folder last heard from GitHub as the app started: the .bat's
/// fetch right before it opened the .exe, or `hand_over_if_outdated`'s own.
/// Taken by the window's first check, which then does not fetch again.
static FETCHED_AT_START: Mutex<Option<Instant>> = Mutex::new(None);

fn fetched_at_start() {
    if let Ok(mut at) = FETCHED_AT_START.lock() {
        *at = Some(Instant::now());
    }
}

/// True once, for the first check after a fetch made at start (and only while
/// it is fresh): the refs it brought answer that check.
fn take_start_fetch(fresh: Duration) -> bool {
    FETCHED_AT_START.lock().ok().and_then(|mut at| at.take()).is_some_and(|t| t.elapsed() < fresh)
}

/// The project folder: four levels above src-tauri\target\release\x.exe, or
/// the folder it was built in. It must hold the .bat and a .git.
fn project_root() -> Option<PathBuf> {
    let from_exe = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.ancestors().nth(4).map(Path::to_path_buf));
    let built_in = Path::new(env!("CARGO_MANIFEST_DIR")).parent().map(Path::to_path_buf);
    [from_exe, built_in]
        .into_iter()
        .flatten()
        .find(|root| is_project(root))
}

fn is_project(root: &Path) -> bool {
    root.join(LAUNCHER).is_file() && root.join(".git").exists() && root.join("package.json").is_file()
}

fn git(root: &Path) -> Command {
    let mut cmd = Command::new("git");
    cmd.current_dir(root)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GCM_INTERACTIVE", "never")
        .args(["-c", "credential.helper="])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn git_out(root: &Path, args: &[&str]) -> Option<String> {
    let out = git(root).args(args).stdout(Stdio::piped()).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (!s.is_empty()).then_some(s)
}

/// `git fetch`, given up after `limit`.
fn fetch(root: &Path, limit: Duration) -> bool {
    let Ok(mut child) = git(root).args(["fetch", "--quiet", "origin"]).spawn() else {
        return false;
    };
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return status.success(),
            Ok(None) if start.elapsed() < limit => std::thread::sleep(Duration::from_millis(50)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return false;
            }
        }
    }
}

/// The branch the .bat follows: the upstream, else origin/main (or master).
fn upstream(root: &Path) -> Option<String> {
    git_out(root, &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]).or_else(|| {
        ["origin/main", "origin/master"]
            .into_iter()
            .find(|b| git_out(root, &["rev-parse", "--verify", "--quiet", b]).is_some())
            .map(str::to_string)
    })
}

/// Where the version that runs is: the commit the .exe was built from, when
/// this folder has it, else the folder's own. A folder already updated whose
/// new .exe was not built yet is not up to date.
fn running<'a>(root: &Path, built: &'a str) -> &'a str {
    let known = built.len() == 40
        && git(root).args(["cat-file", "-e", &format!("{built}^{{commit}}")]).status().is_ok_and(|s| s.success());
    if known {
        built
    } else {
        "HEAD"
    }
}

/// GitHub has commits that what runs here does not have yet. A folder that is
/// only ahead (unsent work of its own) is up to date.
fn behind(root: &Path) -> bool {
    pending(root, running(root, BUILT_FROM)).is_some()
}

/// Why the newest version did not build on this PC, when the .bat tried it
/// less than a day ago: trying again by itself would only repeat it.
fn failed_lately(root: &Path) -> Option<String> {
    let note = root.join(FAIL_NOTE);
    let age = std::fs::metadata(&note).ok()?.modified().ok()?.elapsed().unwrap_or_default();
    let text = std::fs::read_to_string(&note).ok()?;
    let (commit, why) = text.trim().split_once(' ')?;
    let newest = upstream(root).and_then(|up| code_commit(root, &up))?;
    (age < FAIL_PAUSE && commit == newest).then(|| why.trim().to_string())
}

/// Opens the .bat in its own window, marked so that the .exe it opens at the
/// end does not check again. `asked`: the player clicked on "update".
fn hand_over(root: &Path, asked: bool) -> bool {
    let mut cmd = Command::new(root.join(LAUNCHER));
    cmd.current_dir(root).env(FROM_LAUNCHER, "1");
    if asked {
        cmd.env(UPDATE_NOW, "1");
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
        cmd.creation_flags(CREATE_NEW_CONSOLE);
    }
    cmd.spawn().is_ok()
}

/// True when the .bat took over to update: the caller quits without opening.
pub fn hand_over_if_outdated() -> bool {
    if cfg!(debug_assertions) {
        return false;
    }
    if std::env::var_os(FROM_LAUNCHER).is_some() {
        // The .bat asked GitHub a moment ago: the window's first check uses that.
        fetched_at_start();
        return false;
    }
    let Some(root) = project_root() else { return false };
    if !fetch(&root, FETCH_TIMEOUT) {
        return false;
    }
    fetched_at_start();
    if !behind(&root) || failed_lately(&root).is_some() {
        return false;
    }
    hand_over(&root, false)
}

/// A newer version waiting on GitHub, for the "update" button in the app.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceUpdate {
    /// Commits what runs here does not have yet (those with code in them).
    pub count: u64,
    /// The newest one's title.
    pub subject: String,
    /// Why it did not build on this PC, when it was tried already.
    pub failed: Option<String>,
}

/// What asking GitHub answered. "No answer" is not "up to date".
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase", tag = "state")]
pub enum SourceCheck {
    Available(SourceUpdate),
    UpToDate,
    Offline,
    /// Not a folder the .bat updates, or a development build.
    NotSource,
}

fn pending(root: &Path, from: &str) -> Option<SourceUpdate> {
    let up = upstream(root)?;
    let range = format!("{from}..{up}");
    let ask = |args: &[&str]| git_out(root, &[args, &[range.as_str()], &CODE].concat());
    let count = ask(&["rev-list", "--count"])?.parse::<u64>().ok()?;
    (count > 0).then(|| SourceUpdate {
        count,
        subject: ask(&["log", "-1", "--format=%s"]).unwrap_or_default(),
        failed: failed_lately(root),
    })
}

/// The commit whose code `at` has: the last one that touched more than the
/// game's data, so two PCs with the same code say the same version even if one
/// has newer prices.
fn code_commit(root: &Path, at: &str) -> Option<String> {
    git_out(root, &[&["log", "-1", "--format=%H", at][..], &CODE].concat()).filter(|s| s.len() == 40)
}

/// Asks GitHub (git fetch) whether what runs here is behind. The window's
/// first check right after a start that already fetched (the .bat's, or
/// `hand_over_if_outdated`'s) is answered from that fetch: no second trip to
/// GitHub.
#[tauri::command]
pub async fn source_update_check() -> SourceCheck {
    if cfg!(debug_assertions) {
        return SourceCheck::NotSource;
    }
    let just_fetched = take_start_fetch(START_FETCH_FRESH);
    tauri::async_runtime::spawn_blocking(move || {
        let Some(root) = project_root() else { return SourceCheck::NotSource };
        if !just_fetched && !fetch(&root, Duration::from_secs(20)) {
            return SourceCheck::Offline;
        }
        match pending(&root, running(&root, BUILT_FROM)) {
            Some(u) => SourceCheck::Available(u),
            None => SourceCheck::UpToDate,
        }
    })
    .await
    .unwrap_or(SourceCheck::Offline)
}

/// The exact version this copy runs: the commit it was built from, else the
/// folder's last one with code in it (null outside a folder the .bat updates).
/// Sent with the app's "I am here" (src/net/cloud.ts), so the list of versions
/// can tell who is behind. Read once per run (it was one git process per "I am
/// here"): the build that runs does not change while it runs.
#[tauri::command]
pub async fn source_commit() -> Option<String> {
    static COMMIT: OnceLock<String> = OnceLock::new();
    if let Some(c) = COMMIT.get() {
        return Some(c.clone());
    }
    let commit = tauri::async_runtime::spawn_blocking(|| {
        let root = project_root()?;
        if BUILT_FROM.len() == 40 {
            return Some(BUILT_FROM.to_string());
        }
        code_commit(&root, "HEAD")
    })
    .await
    .ok()
    .flatten()?;
    // Only a commit is kept: a failed read is tried again on the next "I am here".
    Some(COMMIT.get_or_init(|| commit).clone())
}

/// Tarkov is running on this PC (its process): no quiet update then.
pub fn game_running() -> bool {
    let mut cmd = Command::new("tasklist");
    cmd.args(["/fi", "imagename eq EscapeFromTarkov.exe", "/nh"]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    // When it cannot tell, it says "running": never update next to the game.
    cmd.output().map(|o| String::from_utf8_lossy(&o.stdout).to_ascii_lowercase().contains("escapefromtarkov.exe")).unwrap_or(true)
}

/// The .bat with no window at all, never waiting for a key, and told to open
/// the new version back in the tray.
fn hand_over_quiet(root: &Path) -> bool {
    let mut cmd = Command::new(root.join(LAUNCHER));
    cmd.current_dir(root).env(FROM_LAUNCHER, "1").env("MOA_NO_WAIT", "1").env("MOA_RELAUNCH_TRAY", "1");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn().is_ok()
}

/// Updates on its own while nobody is looking: the window hidden in the tray
/// and the game closed (checked here). A PC that starts with Windows and lives
/// in the tray (the game PC of a 2-PC setup above all) never had its update
/// button seen, so it ran old code for weeks. False when the game is running.
#[tauri::command]
pub async fn source_update_quiet(app: tauri::AppHandle) -> Result<bool, String> {
    if cfg!(debug_assertions) {
        return Ok(false);
    }
    if tauri::async_runtime::spawn_blocking(game_running).await.unwrap_or(true) {
        return Ok(false);
    }
    let root = project_root().ok_or("not-source")?;
    // Tried already and it did not build here: not every ten minutes.
    if failed_lately(&root).is_some() {
        return Ok(false);
    }
    if !hand_over_quiet(&root) {
        return Err("launcher".into());
    }
    crate::net::log("app: atualizando sozinho (jogo fechado, janela na bandeja)");
    app.exit(0);
    Ok(true)
}

/// Opens the .bat to update and closes the app (it reopens at the end).
#[tauri::command]
pub fn source_update_apply(app: tauri::AppHandle) -> Result<(), String> {
    let root = project_root().ok_or("not-source")?;
    if !hand_over(&root, true) {
        return Err("launcher".into());
    }
    app.exit(0);
    Ok(())
}

/// In the connection log, for the remote diagnosis: the update the .bat could
/// not build a moment ago (it opened this older version instead).
pub fn log_failed_update() {
    let Some(root) = project_root() else { return };
    if let Some(why) = failed_lately(&root) {
        crate::net::log(format!("app: a atualização não compilou neste PC ({why}); rodando a anterior"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(dir: &Path, args: &[&str]) {
        let ok = Command::new("git")
            .current_dir(dir)
            .args(["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"])
            .args(args)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        assert!(ok, "git {args:?}");
    }

    fn git_available() -> bool {
        Command::new("git").arg("--version").output().is_ok_and(|o| o.status.success())
    }

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("moa-self-update-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn a_folder_behind_github_is_outdated_and_one_ahead_is_not() {
        if !git_available() {
            return;
        }
        let base = temp_dir("behind");
        let origin = base.join("origin");
        let here = base.join("here");
        std::fs::create_dir_all(&origin).unwrap();
        run(&origin, &["init", "--quiet", "-b", "main"]);
        std::fs::write(origin.join("package.json"), "{}").unwrap();
        std::fs::write(origin.join(LAUNCHER), "@echo off").unwrap();
        run(&origin, &["add", "."]);
        run(&origin, &["commit", "--quiet", "-m", "one"]);
        run(&base, &["clone", "--quiet", "origin", "here"]);
        assert!(is_project(&here));

        assert!(fetch(&here, FETCH_TIMEOUT));
        assert!(pending(&here, "HEAD").is_none(), "same version");
        let one = git_out(&here, &["rev-parse", "HEAD"]).unwrap();

        // A new version on "GitHub".
        std::fs::write(origin.join("a.txt"), "new").unwrap();
        run(&origin, &["add", "."]);
        run(&origin, &["commit", "--quiet", "-m", "two"]);
        assert!(fetch(&here, FETCH_TIMEOUT));
        assert!(pending(&here, "HEAD").is_some(), "GitHub has a newer version");
        assert_eq!(code_commit(&origin, "HEAD"), git_out(&origin, &["rev-parse", "HEAD"]));

        // Downloaded, but what runs was built from the one before: still behind.
        run(&here, &["merge", "--quiet", "--ff-only", "origin/main"]);
        assert!(pending(&here, "HEAD").is_none());
        assert_eq!(running(&here, &one), one);
        assert!(pending(&here, running(&here, &one)).is_some(), "not built yet");
        // A commit this folder never had (built elsewhere) says nothing.
        assert_eq!(running(&here, &"a".repeat(40)), "HEAD");
        assert_eq!(running(&here, ""), "HEAD");

        // It did not build here: left alone, until another version comes.
        let two = code_commit(&here, "HEAD").unwrap();
        let note = here.join(FAIL_NOTE);
        std::fs::create_dir_all(note.parent().unwrap()).unwrap();
        std::fs::write(&note, format!("{two} disk\r\n")).unwrap();
        assert_eq!(failed_lately(&here).as_deref(), Some("disk"));
        assert_eq!(pending(&here, &one).unwrap().failed.as_deref(), Some("disk"));
        std::fs::write(&note, format!("{one} disk\r\n")).unwrap();
        assert_eq!(failed_lately(&here), None);

        // Ahead with work of its own: not outdated.
        std::fs::write(here.join("b.txt"), "mine").unwrap();
        run(&here, &["add", "."]);
        run(&here, &["commit", "--quiet", "-m", "mine"]);
        assert!(pending(&here, "HEAD").is_none());

        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn new_prices_are_not_a_new_version() {
        if !git_available() {
            return;
        }
        let base = temp_dir("data");
        let origin = base.join("origin");
        let here = base.join("here");
        let commit = |file: &str, text: &str, title: &str| {
            let path = origin.join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
            run(&origin, &["add", "."]);
            run(&origin, &["commit", "--quiet", "-m", title]);
        };
        std::fs::create_dir_all(&origin).unwrap();
        run(&origin, &["init", "--quiet", "-b", "main"]);
        commit("src/app.ts", "1", "one");
        let one = git_out(&origin, &["rev-parse", "HEAD"]);
        commit("data/snapshot/prices.json", "1", "chore(data): prices");
        run(&base, &["clone", "--quiet", "origin", "here"]);
        assert_eq!(code_commit(&here, "HEAD"), one, "the code is still the one of before the prices");

        commit("data/snapshot/prices.json", "2", "chore(data): prices");
        commit("data/wipe.json", "2", "chore(data): wipe date");
        assert!(fetch(&here, FETCH_TIMEOUT));
        assert!(pending(&here, "HEAD").is_none(), "only data");

        // A real one among them: counted once, and it is the title shown.
        commit("src/app.ts", "2", "The new screen");
        commit("data/snapshot/prices.json", "3", "chore(data): prices");
        assert!(fetch(&here, FETCH_TIMEOUT));
        let update = pending(&here, "HEAD").expect("a new version");
        assert_eq!((update.count, update.subject.as_str()), (1, "The new screen"));

        let _ = std::fs::remove_dir_all(&base);
    }

    /// main() takes the instance lock (a loopback port) before handing over:
    /// the process it starts must not inherit it, or the .exe the .bat opens
    /// at the end would find the port still taken.
    #[cfg(windows)]
    #[test]
    fn a_process_started_by_the_app_does_not_keep_its_lock() {
        use std::net::{Ipv4Addr, TcpListener};
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let lock = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = lock.local_addr().unwrap().port();
        // Stays alive a few seconds, without a window.
        let Ok(mut child) = Command::new("ping")
            .args(["-n", "5", "127.0.0.1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
        else {
            return;
        };
        drop(lock);
        let again = TcpListener::bind((Ipv4Addr::LOCALHOST, port));
        let _ = child.kill();
        let _ = child.wait();
        assert!(again.is_ok(), "the started process kept the port");
    }

    #[test]
    fn the_first_check_after_a_fetch_at_start_does_not_fetch_again() {
        fetched_at_start();
        assert!(take_start_fetch(START_FETCH_FRESH), "answered from the start's fetch");
        assert!(!take_start_fetch(START_FETCH_FRESH), "only the first check");
        fetched_at_start();
        assert!(!take_start_fetch(Duration::ZERO), "too old: asks GitHub again");
        assert!(!take_start_fetch(START_FETCH_FRESH), "and it was used up");
    }

    #[test]
    fn a_folder_without_git_or_the_launcher_is_not_the_project() {
        let d = temp_dir("plain");
        std::fs::write(d.join("package.json"), "{}").unwrap();
        assert!(!is_project(&d));
        std::fs::write(d.join(LAUNCHER), "@echo off").unwrap();
        assert!(!is_project(&d), "no .git");
        let _ = std::fs::remove_dir_all(&d);
    }
}

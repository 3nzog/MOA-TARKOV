use std::path::Path;
use std::process::Command;

/// The last commit of the folder that touched more than the game's data: what
/// src/self_update.rs calls a version.
fn code_commit() -> Option<String> {
    let out = Command::new("git").args(["-C", "..", "log", "-1", "--format=%H", "--", ".", ":(exclude)data"]).output().ok()?;
    let commit = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && commit.len() == 40).then_some(commit)
}

fn main() {
    // The version this .exe is. The folder can be ahead of it: downloaded, not
    // built yet (the game was open) or not able to build on this PC.
    println!("cargo:rustc-env=MOA_COMMIT={}", code_commit().unwrap_or_default());
    // Every commit or update of the folder adds a line here. Only what is
    // shipped needs it: a development build would compile again for nothing.
    let moves = "../.git/logs/HEAD";
    if std::env::var("PROFILE").is_ok_and(|p| p == "release") && Path::new(moves).exists() {
        println!("cargo:rerun-if-changed={moves}");
    }
    tauri_build::build()
}

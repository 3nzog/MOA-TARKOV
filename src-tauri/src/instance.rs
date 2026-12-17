// One Tarkov MoA at a time. Closing the window leaves the app in the tray,
// waiting for the game; opening it again (the shortcut, the .bat) must bring
// that one back, not start a second app fighting it for the party, link and
// phone ports. The first app holds a port on this PC only (loopback: nothing
// from the network, no firewall question); a second one finds it taken, tells
// the first to show its window and ends.
//
// The .bat also talks to it here: "quit <folder>" asks the MoA of that folder
// to close, because its .exe is about to be replaced.
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::Path;
use std::time::Duration;

/// Next to the app's other ports (party 8787-8788, link 8789-8790, phone 8791).
pub const INSTANCE_PORT: u16 = 8786;
const SHOW: &[u8] = b"show\n";

/// What starting found.
pub enum Start {
    /// This is the only one: keep the lock and listen on it.
    First(TcpListener),
    /// Another one runs and was asked to show itself: end.
    Second,
    /// The port belongs to some other program: run without the lock.
    Unknown,
}

pub fn claim(port: u16) -> Start {
    let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    match TcpListener::bind(addr) {
        Ok(l) => Start::First(l),
        Err(_) => match TcpStream::connect_timeout(&addr, Duration::from_millis(500)) {
            Ok(mut s) => {
                let _ = s.set_read_timeout(Some(Duration::from_millis(800)));
                let _ = s.write_all(SHOW);
                // A MoA answers "ok"; some other program on the port does not.
                let mut buf = [0u8; 8];
                match s.read(&mut buf) {
                    Ok(n) if buf[..n].starts_with(b"ok") => Start::Second,
                    _ => Start::Unknown,
                }
            }
            Err(_) => Start::Unknown,
        },
    }
}

/// "quit <folder>" is for this copy: its .exe is inside that folder.
fn is_for(line: &str, exe: &Path) -> bool {
    let Some(dir) = line.trim_end().strip_prefix("quit ") else { return false };
    let dir = format!("{}\\", dir.trim().trim_end_matches('\\')).to_lowercase();
    dir.len() > 3 && exe.to_string_lossy().to_lowercase().starts_with(&dir)
}

/// Answers the later copies (each one that asks makes `show` run) and the
/// .bat (`quit`).
pub fn serve(listener: TcpListener, show: impl Fn() + Send + 'static, quit: impl Fn() + Send + 'static) {
    std::thread::spawn(move || {
        for conn in listener.incoming() {
            let Ok(mut s) = conn else { continue };
            let _ = s.set_read_timeout(Some(Duration::from_millis(800)));
            let mut buf = [0u8; 1024];
            let Ok(n) = s.read(&mut buf) else { continue };
            if buf[..n].starts_with(b"show") {
                let _ = s.write_all(b"ok\n");
                show();
            } else if std::env::current_exe().is_ok_and(|exe| is_for(&String::from_utf8_lossy(&buf[..n]), &exe)) {
                let _ = s.write_all(b"ok\n");
                quit();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

    fn free_port() -> u16 {
        TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap().local_addr().unwrap().port()
    }

    #[test]
    fn a_second_copy_shows_the_first_and_ends() {
        let port = free_port();
        let Start::First(l) = claim(port) else { panic!("the first copy holds the lock") };
        let shown = Arc::new(AtomicUsize::new(0));
        let closed = Arc::new(AtomicUsize::new(0));
        let (s, c) = (shown.clone(), closed.clone());
        serve(
            l,
            move || {
                s.fetch_add(1, Ordering::SeqCst);
            },
            move || {
                c.fetch_add(1, Ordering::SeqCst);
            },
        );
        assert!(matches!(claim(port), Start::Second));
        std::thread::sleep(Duration::from_millis(100));
        assert_eq!(shown.load(Ordering::SeqCst), 1);

        // The .bat of another folder, then this one's.
        let ask = |dir: &str| {
            let mut t = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
            t.write_all(format!("quit {dir}\n").as_bytes()).unwrap();
            let mut answer = String::new();
            let _ = t.read_to_string(&mut answer);
            answer
        };
        assert_eq!(ask(r"C:\Outra pasta\"), "");
        assert_eq!(closed.load(Ordering::SeqCst), 0);
        let here = std::env::current_exe().unwrap().parent().unwrap().display().to_string();
        assert_eq!(ask(&format!("{here}\\")), "ok\n");
        std::thread::sleep(Duration::from_millis(100));
        assert_eq!(closed.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn only_the_folder_the_exe_is_in_can_close_it() {
        let exe = Path::new(r"C:\Usuários\João\Tarkov MoA\src-tauri\target\release\tarkov-companion.exe");
        assert!(is_for("quit C:\\usuários\\joão\\Tarkov MoA\\\n", exe));
        assert!(!is_for("quit C:\\Usuários\\João\\Tarkov\\\n", exe), "a folder with a name that starts the same");
        assert!(!is_for("quit \n", exe));
        assert!(!is_for("quit \\\n", exe));
        assert!(!is_for("show\n", exe));
    }

    #[test]
    fn another_program_on_the_port_does_not_stop_the_app() {
        let port = free_port();
        let other = TcpListener::bind((Ipv4Addr::LOCALHOST, port)).unwrap();
        std::thread::spawn(move || {
            for c in other.incoming() {
                drop(c);
            }
        });
        assert!(matches!(claim(port), Start::Unknown));
    }
}

// Match the packaged GUI app: child processes must not inherit a test console.
#![cfg_attr(windows, windows_subsystem = "windows")]

#[path = "../src/download.rs"]
mod download;
#[path = "../src/process.rs"]
mod process;

use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};
use std::thread;
use std::time::Duration;

struct Server {
    url: String,
    requests: Arc<Mutex<Vec<String>>>,
    stop: Arc<AtomicBool>,
    worker: Option<thread::JoinHandle<()>>,
}

impl Server {
    fn new(handler: impl Fn(&str) -> String + Send + 'static) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/model.bin", listener.local_addr().unwrap());
        listener.set_nonblocking(true).unwrap();
        let requests = Arc::new(Mutex::new(Vec::new()));
        let stop = Arc::new(AtomicBool::new(false));
        let seen = requests.clone();
        let done = stop.clone();
        let worker = thread::spawn(move || {
            while !done.load(Ordering::Relaxed) {
                if let Ok((mut stream, _)) = listener.accept() {
                    stream.set_nonblocking(false).unwrap();
                    stream
                        .set_read_timeout(Some(Duration::from_secs(10)))
                        .unwrap();
                    let mut request = Vec::new();
                    let mut byte = [0];
                    while stream.read(&mut byte).unwrap_or(0) > 0 {
                        request.push(byte[0]);
                        if request.ends_with(b"\r\n\r\n") {
                            break;
                        }
                    }
                    let request = String::from_utf8_lossy(&request).into_owned();
                    seen.lock().unwrap().push(request.clone());
                    let _ = stream.write_all(handler(&request).as_bytes());
                } else {
                    thread::sleep(Duration::from_millis(5));
                }
            }
        });
        Self {
            url,
            requests,
            stop,
            worker: Some(worker),
        }
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        self.worker.take().unwrap().join().unwrap();
    }
}

struct TempFile(PathBuf);
impl TempFile {
    fn new() -> Self {
        static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        Self(std::env::temp_dir().join(format!(
            "subra-download-{}-{}.part",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        )))
    }
}
impl Drop for TempFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

#[test]
fn resumes_existing_partial_download() {
    let server = Server::new(|request| {
        if request.to_lowercase().contains("range: bytes=3-") {
            "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes 3-5/6\r\nContent-Length: 3\r\nConnection: close\r\n\r\ndef".into()
        } else {
            "HTTP/1.1 200 OK\r\nContent-Length: 6\r\nConnection: close\r\n\r\nabcdef".into()
        }
    });
    let file = TempFile::new();
    std::fs::write(&file.0, b"abc").unwrap();
    download::download_file(&server.url, &file.0, "", true).unwrap();
    assert_eq!(std::fs::read(&file.0).unwrap(), b"abcdef");
    assert!(
        server.requests.lock().unwrap()[0]
            .to_lowercase()
            .contains("range: bytes=3-")
    );
}

#[test]
fn restarts_when_server_ignores_range() {
    let server = Server::new(|_| {
        "HTTP/1.1 200 OK\r\nContent-Length: 6\r\nConnection: close\r\n\r\nabcdef".into()
    });
    let file = TempFile::new();
    std::fs::write(&file.0, b"abc").unwrap();
    download::download_file(&server.url, &file.0, "", true).unwrap();
    assert_eq!(std::fs::read(&file.0).unwrap(), b"abcdef");
}

#[test]
fn rejects_empty_download() {
    let server =
        Server::new(|_| "HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into());
    let file = TempFile::new();
    assert!(download::download_file(&server.url, &file.0, "", true).is_err());
}

#[test]
fn preserves_partial_file_on_http_failure() {
    let server = Server::new(|_| {
        "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into()
    });
    let file = TempFile::new();
    std::fs::write(&file.0, b"abc").unwrap();
    assert!(download::download_file(&server.url, &file.0, "", true).is_err());
    assert_eq!(std::fs::read(&file.0).unwrap(), b"abc");
}

#[test]
fn restarts_when_partial_exceeds_remote_size() {
    let server = Server::new(|request| {
        if request.to_lowercase().contains("range:") {
            "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                .into()
        } else {
            "HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\nabc".into()
        }
    });
    let file = TempFile::new();
    std::fs::write(&file.0, b"old-larger-model").unwrap();
    download::download_file(&server.url, &file.0, "", true).unwrap();
    assert_eq!(std::fs::read(&file.0).unwrap(), b"abc");
}

#[test]
fn accepts_complete_partial_without_downloading_again() {
    let server = Server::new(|request| {
        if request.to_lowercase().contains("range:") {
            "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */3\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into()
        } else {
            "HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\nabc".into()
        }
    });
    let file = TempFile::new();
    std::fs::write(&file.0, b"abc").unwrap();
    download::download_file(&server.url, &file.0, "", true).unwrap();
    assert_eq!(std::fs::read(&file.0).unwrap(), b"abc");
    assert_eq!(server.requests.lock().unwrap().len(), 1);
}

#[test]
fn retains_interrupted_transfer_for_next_attempt() {
    let server = Server::new(|_| {
        "HTTP/1.1 200 OK\r\nContent-Length: 6\r\nConnection: close\r\n\r\nabc".into()
    });
    let file = TempFile::new();
    assert!(download::download_file(&server.url, &file.0, "", true).is_err());
    assert_eq!(std::fs::read(&file.0).unwrap(), b"abc");
}

#[test]
fn retries_transient_service_failure() {
    let attempts = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let count = attempts.clone();
    let server = Server::new(move |_| {
        if count.fetch_add(1, Ordering::Relaxed) == 0 {
            "HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                .into()
        } else {
            "HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\nabc".into()
        }
    });
    let file = TempFile::new();
    download::download_file(&server.url, &file.0, "", true).unwrap();
    assert_eq!(std::fs::read(&file.0).unwrap(), b"abc");
    assert_eq!(attempts.load(Ordering::Relaxed), 2);
}


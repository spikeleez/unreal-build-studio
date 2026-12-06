use std::sync::Arc;

#[cfg(windows)]
use std::ffi::OsStr;
#[cfg(windows)]
use std::io::{ErrorKind, Read, Write};
#[cfg(windows)]
use std::os::windows::ffi::OsStrExt;
#[cfg(windows)]
use std::time::{Duration, Instant};

#[cfg(windows)]
use tokio::io::{AsyncReadExt, AsyncWriteExt};
#[cfg(windows)]
use tokio::net::windows::named_pipe::{NamedPipeServer, ServerOptions};
#[cfg(windows)]
use tokio::sync::watch;

#[cfg(windows)]
use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE};
#[cfg(windows)]
use windows_sys::Win32::System::Threading::CreateMutexW;
#[cfg(windows)]
use windows_sys::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY};

pub const DEFAULT_INSTANCE_KEY: &str = "UnrealBuildStudio_SingleInstance_v1";

#[cfg(windows)]
const ERROR_PIPE_BUSY_CODE: i32 = 231;

pub struct SingleInstanceGuard {
    key: String,
    #[cfg(windows)]
    mutex_handle: isize,
    #[cfg(windows)]
    shutdown_tx: Option<watch::Sender<bool>>,
}

impl SingleInstanceGuard {
    pub fn release(&mut self) {
        #[cfg(windows)]
        {
            if let Some(tx) = self.shutdown_tx.take() {
                let _ = tx.send(true);
            }
            if self.mutex_handle != 0 {
                unsafe {
                    CloseHandle(self.mutex_handle as HANDLE);
                }
                self.mutex_handle = 0;
            }
        }
    }
}

impl Drop for SingleInstanceGuard {
    fn drop(&mut self) {
        self.release();
    }
}

pub enum InstanceAcquisition {
    Primary(SingleInstanceGuard),
    Delegated,
}

pub fn acquire_or_notify(launch_in_tray: bool) -> InstanceAcquisition {
    acquire_or_notify_with_key(DEFAULT_INSTANCE_KEY, launch_in_tray)
}

#[cfg(windows)]
fn sanitize_key(key: &str) -> String {
    key.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(Some(0)).collect()
}

#[cfg(windows)]
fn mutex_name_for(key: &str) -> String {
    format!("Local\\{}", sanitize_key(key))
}

#[cfg(windows)]
fn pipe_name_for(key: &str) -> String {
    format!(r"\\.\pipe\{}", sanitize_key(key))
}

#[cfg(windows)]
enum MutexAttempt {
    Acquired(isize),
    AlreadyExists,
    Failed,
}

#[cfg(windows)]
fn try_create_named_mutex(mutex_name: &str) -> MutexAttempt {
    let wide = to_wide_null(mutex_name);
    unsafe {
        let handle = CreateMutexW(std::ptr::null(), 0, wide.as_ptr());
        if handle.is_null() {
            return MutexAttempt::Failed;
        }
        let err = GetLastError();
        if err == ERROR_ALREADY_EXISTS {
            CloseHandle(handle);
            MutexAttempt::AlreadyExists
        } else {
            MutexAttempt::Acquired(handle as isize)
        }
    }
}

#[cfg(windows)]
fn send_activation_to_pipe(pipe_name: &str, launch_in_tray: bool) -> std::io::Result<()> {
    if !launch_in_tray {
        unsafe {
            let _ = AllowSetForegroundWindow(ASFW_ANY);
        }
    }

    let mut pipe = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(pipe_name)?;

    let payload: &[u8] = if launch_in_tray {
        b"PING\n"
    } else {
        b"SHOW\n"
    };
    pipe.write_all(payload)?;
    pipe.flush()?;

    let mut ack = [0u8; 8];
    let _ = pipe.read(&mut ack);
    Ok(())
}

#[cfg(windows)]
pub fn acquire_or_notify_with_key(key: &str, launch_in_tray: bool) -> InstanceAcquisition {
    let clean_key = sanitize_key(key);
    let mutex_name = mutex_name_for(&clean_key);
    let pipe_name = pipe_name_for(&clean_key);

    let deadline = Instant::now() + Duration::from_millis(2400);

    loop {
        match try_create_named_mutex(&mutex_name) {
            MutexAttempt::Acquired(handle) => {
                return InstanceAcquisition::Primary(SingleInstanceGuard {
                    key: clean_key,
                    mutex_handle: handle,
                    shutdown_tx: None,
                });
            }
            MutexAttempt::Failed => {
                // Fail-open if Windows refuses mutex creation so the app can still open
                return InstanceAcquisition::Primary(SingleInstanceGuard {
                    key: clean_key,
                    mutex_handle: 0,
                    shutdown_tx: None,
                });
            }
            MutexAttempt::AlreadyExists => {
                match send_activation_to_pipe(&pipe_name, launch_in_tray) {
                    Ok(()) => return InstanceAcquisition::Delegated,
                    Err(e) => {
                        let retryable = e.kind() == ErrorKind::NotFound
                            || e.kind() == ErrorKind::BrokenPipe
                            || e.raw_os_error() == Some(ERROR_PIPE_BUSY_CODE);
                        if !retryable || Instant::now() >= deadline {
                            return InstanceAcquisition::Delegated;
                        }
                        std::thread::sleep(Duration::from_millis(60));
                    }
                }
            }
        }
    }
}

#[cfg(not(windows))]
pub fn acquire_or_notify_with_key(key: &str, _launch_in_tray: bool) -> InstanceAcquisition {
    InstanceAcquisition::Primary(SingleInstanceGuard {
        key: key.to_string(),
    })
}

#[cfg(windows)]
async fn handle_pipe_client<F>(mut pipe: NamedPipeServer, on_activate: Arc<F>)
where
    F: Fn(bool) + Send + Sync + 'static,
{
    let mut buf = [0u8; 64];
    let read_res = tokio::time::timeout(Duration::from_millis(500), pipe.read(&mut buf)).await;
    let show_main = match read_res {
        Ok(Ok(n)) if n > 0 => {
            let text = String::from_utf8_lossy(&buf[..n]);
            !text.trim().eq_ignore_ascii_case("PING")
        }
        _ => true,
    };

    on_activate(show_main);

    let _ = tokio::time::timeout(Duration::from_millis(300), pipe.write_all(b"OK\n")).await;
    let _ = tokio::time::timeout(Duration::from_millis(300), pipe.flush()).await;
}

#[cfg(windows)]
async fn run_pipe_server_loop<F>(
    pipe_name: String,
    mut shutdown_rx: watch::Receiver<bool>,
    callback: Arc<F>,
) where
    F: Fn(bool) + Send + Sync + 'static,
{
    let mut server = None;
    for attempt in 0..10 {
        let res = if attempt == 0 {
            ServerOptions::new()
                .first_pipe_instance(true)
                .create(&pipe_name)
        } else {
            ServerOptions::new().create(&pipe_name)
        };
        match res {
            Ok(s) => {
                server = Some(s);
                break;
            }
            Err(_) => {
                tokio::time::sleep(Duration::from_millis(40)).await;
            }
        }
    }

    let Some(mut server) = server else {
        return;
    };

    loop {
        tokio::select! {
            res = server.connect() => {
                match res {
                    Ok(()) => {
                        let connected = server;
                        match ServerOptions::new().create(&pipe_name) {
                            Ok(next_server) => server = next_server,
                            Err(_) => {
                                let cb = Arc::clone(&callback);
                                tokio::spawn(async move {
                                    handle_pipe_client(connected, cb).await;
                                });
                                break;
                            }
                        }
                        let cb = Arc::clone(&callback);
                        tokio::spawn(async move {
                            handle_pipe_client(connected, cb).await;
                        });
                    }
                    Err(_) => break,
                }
            }
            changed = shutdown_rx.changed() => {
                if changed.is_err() || *shutdown_rx.borrow() {
                    break;
                }
            }
        }
    }
}

#[cfg(windows)]
pub fn start_ipc_server<F>(guard: &mut SingleInstanceGuard, on_activate: F)
where
    F: Fn(bool) + Send + Sync + 'static,
{
    if let Some(prev_tx) = guard.shutdown_tx.take() {
        let _ = prev_tx.send(true);
    }

    let pipe_name = pipe_name_for(&guard.key);
    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    guard.shutdown_tx = Some(shutdown_tx);
    let callback = Arc::new(on_activate);

    tauri::async_runtime::spawn(run_pipe_server_loop(pipe_name, shutdown_rx, callback));
}

#[cfg(not(windows))]
pub fn start_ipc_server<F>(_guard: &mut SingleInstanceGuard, _on_activate: F)
where
    F: Fn(bool) + Send + Sync + 'static,
{
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use uuid::Uuid;

    #[test]
    fn single_instance_delegates_and_releases_cleanly() {
        let test_key = format!("UnrealBuildStudio_Test_{}", Uuid::new_v4().simple());

        let rt = tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()
            .unwrap();

        let show_count = Arc::new(AtomicUsize::new(0));
        let ping_count = Arc::new(AtomicUsize::new(0));

        let mut primary = match acquire_or_notify_with_key(&test_key, false) {
            InstanceAcquisition::Primary(g) => g,
            InstanceAcquisition::Delegated => panic!("first acquisition should be primary"),
        };

        let show_c = Arc::clone(&show_count);
        let ping_c = Arc::clone(&ping_count);
        let _guard = rt.enter();

        let (shutdown_tx, shutdown_rx) = watch::channel(false);
        primary.shutdown_tx = Some(shutdown_tx);
        let pipe_name = pipe_name_for(&primary.key);
        let cb = Arc::new(move |show_main: bool| {
            if show_main {
                show_c.fetch_add(1, Ordering::SeqCst);
            } else {
                ping_c.fetch_add(1, Ordering::SeqCst);
            }
        });

        let server_task = rt.spawn(run_pipe_server_loop(pipe_name, shutdown_rx, cb));

        // Give the pipe server a brief moment to bind
        std::thread::sleep(Duration::from_millis(50));

        // Second desktop launch should delegate and increment show_count
        assert!(matches!(
            acquire_or_notify_with_key(&test_key, false),
            InstanceAcquisition::Delegated
        ));
        // Launch with --tray should delegate silently without showing main window
        assert!(matches!(
            acquire_or_notify_with_key(&test_key, true),
            InstanceAcquisition::Delegated
        ));

        std::thread::sleep(Duration::from_millis(60));
        assert_eq!(show_count.load(Ordering::SeqCst), 1);
        assert_eq!(ping_count.load(Ordering::SeqCst), 1);

        // Releasing the primary guard lets a new instance acquire the primary lock
        primary.release();
        rt.block_on(server_task).unwrap();

        let reacquired = acquire_or_notify_with_key(&test_key, false);
        assert!(matches!(reacquired, InstanceAcquisition::Primary(_)));
        drop(reacquired);
    }
}

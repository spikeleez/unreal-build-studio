use super::transport_pipe;
use crate::storage;
use std::time::Duration;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(45);
const RETRY_DELAY: Duration = Duration::from_millis(250);
const EXIT_OK: i32 = 0;
const EXIT_FAILED: i32 = 1;
const DISABLED_MESSAGE: &str =
    "o servidor MCP está desativado. Ative em Ajustes > Assistentes de IA (MCP) no Unreal Build Studio.";

/// Entry point of `--mcp`: relays the MCP client's stdio to the running app over the
/// per-user named pipe, starting the app in the tray when it is not running yet.
pub(crate) fn run_bridge() -> i32 {
    let runtime = match tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    {
        Ok(rt) => rt,
        Err(e) => {
            eprintln!("Unreal Build Studio MCP: falha iniciando runtime: {e}");
            return EXIT_FAILED;
        }
    };
    match runtime.block_on(relay(&transport_pipe::pipe_name())) {
        Ok(()) => EXIT_OK,
        Err(message) => {
            eprintln!("Unreal Build Studio MCP: {message}");
            EXIT_FAILED
        }
    }
}

#[cfg(windows)]
async fn relay(pipe_name: &str) -> Result<(), String> {
    let pipe = connect_or_launch(pipe_name).await?;
    let (mut pipe_reader, mut pipe_writer) = tokio::io::split(pipe);
    let mut stdin = tokio::io::stdin();
    let mut stdout = tokio::io::stdout();

    let upstream = async {
        let _ = tokio::io::copy(&mut stdin, &mut pipe_writer).await;
    };
    let downstream = async {
        let _ = tokio::io::copy(&mut pipe_reader, &mut stdout).await;
    };
    tokio::select! {
        _ = upstream => {}
        _ = downstream => {}
    }
    Ok(())
}

#[cfg(not(windows))]
async fn relay(_pipe_name: &str) -> Result<(), String> {
    Err("disponível apenas no Windows.".to_string())
}

#[cfg(windows)]
async fn connect_or_launch(
    pipe_name: &str,
) -> Result<tokio::net::windows::named_pipe::NamedPipeClient, String> {
    use tokio::net::windows::named_pipe::ClientOptions;
    use windows_sys::Win32::Foundation::ERROR_PIPE_BUSY;

    let deadline = tokio::time::Instant::now() + CONNECT_TIMEOUT;
    let mut launched = false;
    loop {
        match ClientOptions::new().open(pipe_name) {
            Ok(client) => return Ok(client),
            Err(e) if e.raw_os_error() == Some(ERROR_PIPE_BUSY as i32) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                if !launched {
                    ensure_enabled_in_settings()?;
                    launch_app_in_tray()?;
                    launched = true;
                }
            }
            Err(e) => return Err(format!("não foi possível conectar ao app: {e}")),
        }
        if tokio::time::Instant::now() >= deadline {
            return Err(
                "o Unreal Build Studio não respondeu. Abra o app e confira Ajustes > Assistentes de IA (MCP)."
                    .to_string(),
            );
        }
        tokio::time::sleep(RETRY_DELAY).await;
    }
}

/// Starting the app only to have it refuse every request would leave a tray icon behind
/// and make the client wait for the connect timeout, so a disabled server fails right away.
fn ensure_enabled_in_settings() -> Result<(), String> {
    match storage::load_settings(&storage::get_data_dir()) {
        Ok(settings) if !settings.mcp.enabled => Err(DISABLED_MESSAGE.to_string()),
        _ => Ok(()),
    }
}

/// The client's stdio pipes must not leak into the long-lived app: while the app holds
/// them the client never sees this bridge exit.
#[cfg(windows)]
fn stop_stdio_inheritance() {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Foundation::{SetHandleInformation, HANDLE_FLAG_INHERIT};

    let handles = [
        std::io::stdin().as_raw_handle(),
        std::io::stdout().as_raw_handle(),
        std::io::stderr().as_raw_handle(),
    ];
    for handle in handles {
        if !handle.is_null() {
            // SAFETY: the handles belong to this process for its whole lifetime.
            unsafe {
                SetHandleInformation(handle, HANDLE_FLAG_INHERIT, 0);
            }
        }
    }
}

#[cfg(windows)]
fn launch_app_in_tray() -> Result<(), String> {
    use std::process::{Command, Stdio};

    stop_stdio_inheritance();
    let exe = std::env::current_exe().map_err(|e| format!("caminho do app inválido: {e}"))?;
    Command::new(exe)
        .arg("--tray")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("falha abrindo o app: {e}"))
}

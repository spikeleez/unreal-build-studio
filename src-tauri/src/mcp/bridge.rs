use super::transport_pipe;
use std::time::Duration;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(45);
const RETRY_DELAY: Duration = Duration::from_millis(250);
const EXIT_OK: i32 = 0;
const EXIT_FAILED: i32 = 1;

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
                    launch_app_in_tray()?;
                    launched = true;
                }
            }
            Err(e) => return Err(format!("não foi possível conectar ao app: {e}")),
        }
        if tokio::time::Instant::now() >= deadline {
            return Err(
                "o Unreal Build Studio não respondeu. Abra o app e confira Configurações > MCP."
                    .to_string(),
            );
        }
        tokio::time::sleep(RETRY_DELAY).await;
    }
}

#[cfg(windows)]
fn launch_app_in_tray() -> Result<(), String> {
    use std::process::{Command, Stdio};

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

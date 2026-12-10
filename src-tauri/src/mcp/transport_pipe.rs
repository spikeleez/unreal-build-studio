use super::host::McpHost;
use super::server::StudioMcpServer;
use rmcp::ServiceExt;
use tauri::{AppHandle, Manager};

const PIPE_PREFIX: &str = "UnrealBuildStudio-mcp";
#[cfg(windows)]
const ACCEPT_RETRY_DELAY: std::time::Duration = std::time::Duration::from_millis(200);

/// Per-user pipe name so that two Windows accounts on one machine never share an endpoint.
pub(crate) fn pipe_name() -> String {
    let user = std::env::var("USERNAME").unwrap_or_default();
    pipe_name_for_user(&user)
}

fn pipe_name_for_user(user: &str) -> String {
    let safe_user: String = user
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if safe_user.is_empty() {
        format!(r"\\.\pipe\{PIPE_PREFIX}")
    } else {
        format!(r"\\.\pipe\{PIPE_PREFIX}-{safe_user}")
    }
}

#[cfg(windows)]
pub(crate) fn spawn_listener(app: AppHandle, pipe_name: String) {
    tauri::async_runtime::spawn(async move {
        let _ = run_listener(&app, &pipe_name).await;
        app.state::<McpHost>().set_listening(false);
    });
}

#[cfg(not(windows))]
pub(crate) fn spawn_listener(_app: AppHandle, _pipe_name: String) {}

#[cfg(windows)]
async fn run_listener(app: &AppHandle, pipe_name: &str) -> std::io::Result<()> {
    use tokio::net::windows::named_pipe::ServerOptions;

    let mut server = ServerOptions::new()
        .first_pipe_instance(true)
        .reject_remote_clients(true)
        .create(pipe_name)?;
    app.state::<McpHost>().set_listening(true);

    loop {
        // A client that connects and leaves before the accept completes only spoils this
        // instance; replace it and keep listening.
        if server.connect().await.is_err() {
            tokio::time::sleep(ACCEPT_RETRY_DELAY).await;
            server = ServerOptions::new()
                .reject_remote_clients(true)
                .create(pipe_name)?;
            continue;
        }
        let connected = server;
        server = ServerOptions::new()
            .reject_remote_clients(true)
            .create(pipe_name)?;
        let session_app = app.clone();
        tauri::async_runtime::spawn(async move {
            serve_session(session_app, connected).await;
        });
    }
}

#[cfg(windows)]
async fn serve_session(app: AppHandle, pipe: tokio::net::windows::named_pipe::NamedPipeServer) {
    let host = app.state::<McpHost>();
    host.session_opened();
    let handler = StudioMcpServer::new(app.clone(), host.registry(), host.audit_log());
    if let Ok(running) = handler.serve(pipe).await {
        let _ = running.waiting().await;
    }
    app.state::<McpHost>().session_closed();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pipe_name_is_per_user_and_sanitized() {
        assert_eq!(
            pipe_name_for_user("Spike"),
            r"\\.\pipe\UnrealBuildStudio-mcp-Spike"
        );
        assert_eq!(
            pipe_name_for_user(r"Ca uã\..\x"),
            r"\\.\pipe\UnrealBuildStudio-mcp-Caux"
        );
        assert_eq!(pipe_name_for_user(""), r"\\.\pipe\UnrealBuildStudio-mcp");
    }
}

mod approval;
mod args;
mod audit;
mod bridge;
mod client_setup;
mod host;
mod json_patch;
mod policy;
mod profile_editor;
mod prompts;
mod registry;
mod resources;
mod run_monitor;
mod server;
mod snapshots;
mod tools;
mod transport_pipe;

pub(crate) use bridge::run_bridge;
pub(crate) use host::{McpHost, McpStatus};

pub(crate) const BRIDGE_FLAG: &str = "--mcp";

/// How MCP clients start the bridge: this executable with the bridge flag.
pub(crate) fn bridge_launch() -> client_setup::LaunchSpec {
    client_setup::LaunchSpec {
        command: std::env::current_exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default(),
        args: vec![BRIDGE_FLAG.to_string()],
    }
}

#[tauri::command]
pub(crate) async fn list_mcp_clients() -> Result<Vec<client_setup::McpClientInfo>, String> {
    crate::services::run_blocking(|| {
        Ok(client_setup::ClientCatalog::default()
            .list(&client_setup::ClientEnv::from_process(), &bridge_launch()))
    })
    .await
}

#[tauri::command]
pub(crate) async fn install_mcp_client(
    client_id: String,
) -> Result<client_setup::McpClientInfo, String> {
    crate::services::run_blocking(move || {
        client_setup::ClientCatalog::default().install(
            &client_id,
            &client_setup::ClientEnv::from_process(),
            &bridge_launch(),
        )
    })
    .await
}

#[tauri::command]
pub(crate) fn get_mcp_status(host: tauri::State<'_, McpHost>) -> McpStatus {
    host.status()
}

#[tauri::command]
pub(crate) async fn list_mcp_audit(
    host: tauri::State<'_, McpHost>,
    limit: usize,
) -> Result<Vec<audit::AuditEntry>, String> {
    let log = host.audit_log();
    crate::services::run_blocking(move || log.recent(limit)).await
}

#[tauri::command]
pub(crate) fn resolve_mcp_approval(
    host: tauri::State<'_, McpHost>,
    id: String,
    approved: bool,
    remember: Option<bool>,
) -> bool {
    host.approvals().resolve(
        &id,
        approval::ApprovalAnswer {
            approved,
            remember: remember.unwrap_or(false),
        },
    )
}

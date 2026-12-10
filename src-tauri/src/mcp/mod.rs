mod approval;
mod args;
mod audit;
mod bridge;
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

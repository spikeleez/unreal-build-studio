use super::approval::ApprovalBroker;
use super::audit::AuditLog;
use super::registry::ToolRegistry;
use super::run_monitor::RunMonitor;
use super::{tools, transport_pipe, BRIDGE_FLAG};
use crate::models::GlobalSettings;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct McpStatus {
    pub(crate) enabled: bool,
    pub(crate) listening: bool,
    pub(crate) active_sessions: usize,
    pub(crate) pipe_name: String,
    pub(crate) launch_command: String,
    pub(crate) launch_args: Vec<String>,
    pub(crate) audit_log_path: String,
    pub(crate) tool_count: usize,
}

/// Owns the MCP endpoint for the lifetime of the app. The pipe always listens so that
/// clients get an explicit "disabled" answer instead of a connection failure.
pub(crate) struct McpHost {
    enabled: AtomicBool,
    listening: AtomicBool,
    active_sessions: AtomicUsize,
    registry: Arc<ToolRegistry>,
    audit: AuditLog,
    approvals: ApprovalBroker,
    runs: RunMonitor,
    pipe_name: String,
}

impl McpHost {
    pub(crate) fn new(data_dir: &std::path::Path, settings: &GlobalSettings) -> Self {
        Self {
            enabled: AtomicBool::new(settings.mcp.enabled),
            listening: AtomicBool::new(false),
            active_sessions: AtomicUsize::new(0),
            registry: Arc::new(tools::build_registry()),
            audit: AuditLog::new(data_dir),
            approvals: ApprovalBroker::default(),
            runs: RunMonitor::default(),
            pipe_name: transport_pipe::pipe_name(),
        }
    }

    pub(crate) fn start(&self, app: &AppHandle) {
        self.runs.install(app);
        transport_pipe::spawn_listener(app.clone(), self.pipe_name.clone());
    }

    pub(crate) fn apply_settings(&self, settings: &GlobalSettings) {
        self.enabled.store(settings.mcp.enabled, Ordering::SeqCst);
    }

    pub(crate) fn is_enabled(&self) -> bool {
        self.enabled.load(Ordering::SeqCst)
    }

    pub(crate) fn set_listening(&self, listening: bool) {
        self.listening.store(listening, Ordering::SeqCst);
    }

    pub(crate) fn session_opened(&self) {
        self.active_sessions.fetch_add(1, Ordering::SeqCst);
    }

    pub(crate) fn session_closed(&self) {
        self.active_sessions.fetch_sub(1, Ordering::SeqCst);
    }

    pub(crate) fn registry(&self) -> Arc<ToolRegistry> {
        Arc::clone(&self.registry)
    }

    pub(crate) fn approvals(&self) -> &ApprovalBroker {
        &self.approvals
    }

    pub(crate) fn runs(&self) -> &RunMonitor {
        &self.runs
    }

    pub(crate) fn audit_log(&self) -> AuditLog {
        self.audit.clone()
    }

    pub(crate) fn status(&self) -> McpStatus {
        let launch_command = std::env::current_exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        McpStatus {
            enabled: self.is_enabled(),
            listening: self.listening.load(Ordering::SeqCst),
            active_sessions: self.active_sessions.load(Ordering::SeqCst),
            pipe_name: self.pipe_name.clone(),
            launch_command,
            launch_args: vec![BRIDGE_FLAG.to_string()],
            audit_log_path: self.audit.path().to_string_lossy().to_string(),
            tool_count: self.registry.tools().len(),
        }
    }
}

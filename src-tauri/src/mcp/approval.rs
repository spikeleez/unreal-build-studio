use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::oneshot;

pub(crate) const APPROVAL_TIMEOUT: Duration = Duration::from_secs(300);
const REQUESTED_EVENT: &str = "mcp-approval-requested";
const RESOLVED_EVENT: &str = "mcp-approval-resolved";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ApprovalRequest {
    pub(crate) id: String,
    pub(crate) client: String,
    pub(crate) tool: String,
    pub(crate) title: String,
    pub(crate) summary: String,
    pub(crate) details: Vec<String>,
    pub(crate) destructive: bool,
    pub(crate) expires_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ApprovalResolvedEvent {
    id: String,
    approved: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ApprovalOutcome {
    Approved,
    Denied,
    Expired,
}

impl ApprovalOutcome {
    pub(crate) fn into_result(self) -> Result<(), String> {
        match self {
            ApprovalOutcome::Approved => Ok(()),
            ApprovalOutcome::Denied => Err("Ação negada pelo usuário no Unreal Build Studio.".to_string()),
            ApprovalOutcome::Expired => Err(
                "Ninguém aprovou a ação no Unreal Build Studio a tempo. Peça ao usuário para abrir o app e tente de novo."
                    .to_string(),
            ),
        }
    }
}

/// Pending approvals keyed by request id; the UI answers through `resolve`.
#[derive(Default)]
pub(crate) struct ApprovalBroker {
    pending: Mutex<HashMap<String, oneshot::Sender<bool>>>,
}

impl ApprovalBroker {
    fn register(&self, id: &str) -> oneshot::Receiver<bool> {
        let (tx, rx) = oneshot::channel();
        self.pending
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .insert(id.to_string(), tx);
        rx
    }

    fn forget(&self, id: &str) {
        self.pending
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .remove(id);
    }

    pub(crate) fn resolve(&self, id: &str, approved: bool) -> bool {
        let sender = self
            .pending
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .remove(id);
        sender.is_some_and(|tx| tx.send(approved).is_ok())
    }

    async fn wait(
        &self,
        id: &str,
        rx: oneshot::Receiver<bool>,
        timeout: Duration,
    ) -> ApprovalOutcome {
        let outcome = match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(true)) => ApprovalOutcome::Approved,
            Ok(Ok(false)) | Ok(Err(_)) => ApprovalOutcome::Denied,
            Err(_) => ApprovalOutcome::Expired,
        };
        self.forget(id);
        outcome
    }

    /// Shows the request in the main window and waits for the user's answer.
    pub(crate) async fn request(
        &self,
        app: &AppHandle,
        request: ApprovalRequest,
    ) -> ApprovalOutcome {
        let rx = self.register(&request.id);
        let id = request.id.clone();
        let app_for_window = app.clone();
        let _ = app.run_on_main_thread(move || {
            crate::tray_manager::show_main_window_inner(&app_for_window);
        });
        let _ = app.emit(REQUESTED_EVENT, &request);
        let outcome = self.wait(&id, rx, APPROVAL_TIMEOUT).await;
        let _ = app.emit(
            RESOLVED_EVENT,
            ApprovalResolvedEvent {
                id,
                approved: outcome == ApprovalOutcome::Approved,
            },
        );
        outcome
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn resolve_delivers_answer_and_unknown_ids_are_ignored() {
        let broker = ApprovalBroker::default();
        let rx = broker.register("a");
        assert!(!broker.resolve("missing", true));
        assert!(broker.resolve("a", true));
        assert_eq!(
            broker.wait("a", rx, Duration::from_secs(1)).await,
            ApprovalOutcome::Approved
        );
        assert!(!broker.resolve("a", true));

        let rx = broker.register("b");
        assert!(broker.resolve("b", false));
        assert_eq!(
            broker.wait("b", rx, Duration::from_secs(1)).await,
            ApprovalOutcome::Denied
        );
    }

    #[tokio::test]
    async fn unanswered_request_expires_and_is_forgotten() {
        let broker = ApprovalBroker::default();
        let rx = broker.register("slow");
        let outcome = broker.wait("slow", rx, Duration::from_millis(20)).await;
        assert_eq!(outcome, ApprovalOutcome::Expired);
        assert!(!broker.resolve("slow", true));
        assert!(outcome.into_result().is_err());
    }
}

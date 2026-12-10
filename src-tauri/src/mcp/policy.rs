use crate::models::{GlobalSettings, McpSettings};
use crate::services::{run_blocking, settings as settings_flow};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

pub(crate) const SETTINGS_CHANGED_EVENT: &str = "mcp-settings-changed";

/// A standing permission the user can give from the approval dialog so that the same
/// kind of call stops asking. Destructive and publishing actions never offer one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub(crate) enum ApprovalGrant {
    LocalRuns {
        profile_id: String,
        profile_name: String,
    },
}

impl ApprovalGrant {
    pub(crate) fn is_granted(&self, mcp: &McpSettings) -> bool {
        match self {
            ApprovalGrant::LocalRuns { profile_id, .. } => mcp
                .trusted_run_profile_ids
                .iter()
                .any(|id| id == profile_id),
        }
    }

    /// Returns false when the permission was already there.
    pub(crate) fn grant(&self, mcp: &mut McpSettings) -> bool {
        if self.is_granted(mcp) {
            return false;
        }
        match self {
            ApprovalGrant::LocalRuns { profile_id, .. } => {
                mcp.trusted_run_profile_ids.push(profile_id.clone());
            }
        }
        true
    }
}

pub(crate) async fn load_settings(app: &AppHandle) -> Result<GlobalSettings, String> {
    let service = app.state::<crate::AppState>().settings();
    run_blocking(move || service.load()).await
}

pub(crate) async fn is_granted(app: &AppHandle, grant: &ApprovalGrant) -> Result<bool, String> {
    Ok(grant.is_granted(&load_settings(app).await?.mcp))
}

pub(crate) async fn remember(app: &AppHandle, grant: &ApprovalGrant) -> Result<(), String> {
    let mut settings = load_settings(app).await?;
    if !grant.grant(&mut settings.mcp) {
        return Ok(());
    }
    let saved = settings_flow::save_and_apply(app, settings).await?;
    let _ = app.emit(SETTINGS_CHANGED_EVENT, &saved);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_run_grant_is_stored_once_per_profile() {
        let grant = ApprovalGrant::LocalRuns {
            profile_id: "p1".to_string(),
            profile_name: "Shipping".to_string(),
        };
        let mut mcp = McpSettings::default();
        assert!(!grant.is_granted(&mcp));
        assert!(grant.grant(&mut mcp));
        assert!(!grant.grant(&mut mcp));
        assert!(grant.is_granted(&mcp));
        assert_eq!(mcp.trusted_run_profile_ids, vec!["p1".to_string()]);

        let other = ApprovalGrant::LocalRuns {
            profile_id: "p2".to_string(),
            profile_name: "Dev".to_string(),
        };
        assert!(!other.is_granted(&mcp));
        assert_eq!(
            serde_json::to_value(&grant).ok(),
            Some(serde_json::json!({ "kind": "local_runs", "profileId": "p1", "profileName": "Shipping" }))
        );
    }
}

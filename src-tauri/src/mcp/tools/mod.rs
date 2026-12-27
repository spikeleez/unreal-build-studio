mod environment;
mod history;
mod outputs;
mod pipeline;
mod profile_writes;
mod profiles;
mod queue;
mod run_requests;
mod schedules;
mod settings;
mod storage_targets;
mod variants;
mod versions;

pub(super) use history::find_entry as find_history_entry;

use super::registry::{ToolContext, ToolRegistry};
use crate::models::BuildProfile;
use crate::services::run_blocking;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::Emitter;

const PROFILES_CHANGED_EVENT: &str = "mcp-profiles-changed";

pub(crate) fn build_registry() -> ToolRegistry {
    let mut registry = ToolRegistry::default();
    environment::register(&mut registry);
    profiles::register(&mut registry);
    profile_writes::register(&mut registry);
    settings::register(&mut registry);
    history::register(&mut registry);
    outputs::register(&mut registry);
    pipeline::register(&mut registry);
    queue::register(&mut registry);
    schedules::register(&mut registry);
    storage_targets::register(&mut registry);
    variants::register(&mut registry);
    versions::register(&mut registry);
    registry
}

pub(super) fn to_value<T: Serialize>(value: &T) -> Result<Value, String> {
    serde_json::to_value(value).map_err(|e| format!("Erro serializando resposta: {e}"))
}

pub(super) async fn load_profile(
    ctx: &ToolContext,
    profile_id: String,
) -> Result<BuildProfile, String> {
    let profiles = ctx.state().profiles();
    run_blocking(move || profiles.get(&profile_id)).await
}

pub(super) fn notify_profiles_changed(ctx: &ToolContext, profile_id: &str, action: &str) {
    let _ = ctx.app().emit(
        PROFILES_CHANGED_EVENT,
        json!({ "profileId": profile_id, "action": action, "client": ctx.client() }),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tool_names_are_unique_snake_case_with_domain_prefix() {
        let tools = build_registry().tools();
        assert!(!tools.is_empty());
        let prefixes = [
            "env_",
            "project_",
            "profiles_",
            "history_",
            "outputs_",
            "pipeline_",
            "variants_",
            "settings_",
            "queue_",
            "schedules_",
            "storage_targets_",
            "versions_",
        ];
        for tool in &tools {
            let name = tool.name.as_ref();
            assert!(
                name.chars().all(|c| c.is_ascii_lowercase() || c == '_'),
                "{name} must be snake_case"
            );
            assert!(
                prefixes.iter().any(|p| name.starts_with(p)),
                "{name} needs a domain prefix"
            );
            assert!(tool.annotations.is_some(), "{name} needs annotations");
            assert_eq!(
                tool.input_schema.get("type").and_then(Value::as_str),
                Some("object")
            );
        }
    }
}

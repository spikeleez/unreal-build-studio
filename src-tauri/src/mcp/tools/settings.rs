use super::super::args::ToolArgs;
use super::super::json_patch::{diff, merge_patch, touched_protected_keys};
use super::super::policy::SETTINGS_CHANGED_EVENT;
use super::super::registry::{
    empty_schema, object_schema, ApprovalDraft, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::profile_writes::describe_changes;
use super::to_value;
use crate::models::GlobalSettings;
use crate::services::{run_blocking, settings as settings_flow};
use serde_json::{json, Value};
use tauri::Emitter;

/// The MCP switch itself and onboarding state stay under the user's direct control.
const PROTECTED_SETTINGS_FIELDS: &[&str] = &["mcp", "hasCompletedWelcome", "lastSeenAppVersion"];

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "settings_get",
            title: "Ler configurações globais",
            description: "Global app settings: default paths (Steam SDK, builds, worktrees), custom engines/IDEs, notifications, tray, updates, appearance. No secrets.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { to_value(&load_settings(&ctx).await?) },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "settings_patch",
            title: "Alterar configurações globais",
            description: "Changes global settings with a JSON Merge Patch over the settings_get shape. The user approves the exact changes in the app before they apply. The mcp section cannot be changed here.",
            input_schema: object_schema(
                json!({ "patch": { "type": "object" } }),
                &["patch"],
            ),
            risk: ToolRisk::Sensitive,
        },
        |ctx, args| async move { describe_patch(&ctx, args).await },
        |ctx, args| async move { apply_patch(&ctx, args).await },
    );
}

async fn load_settings(ctx: &ToolContext) -> Result<GlobalSettings, String> {
    let service = ctx.state().settings();
    run_blocking(move || service.load()).await
}

struct SettingsEdit {
    settings: GlobalSettings,
    changes: Vec<super::super::json_patch::FieldChange>,
}

async fn build_edit(ctx: &ToolContext, args: &ToolArgs) -> Result<SettingsEdit, String> {
    let patch: Value = args
        .optional_as("patch")?
        .ok_or_else(|| "Parâmetro obrigatório ausente: patch".to_string())?;
    if !patch.is_object() {
        return Err("O patch precisa ser um objeto JSON.".to_string());
    }
    let protected = touched_protected_keys(&patch, PROTECTED_SETTINGS_FIELDS);
    if !protected.is_empty() {
        return Err(format!(
            "Estes campos só podem ser alterados no app: {}",
            protected.join(", ")
        ));
    }
    let current = load_settings(ctx).await?;
    let before = to_value(&current)?;
    let mut after = before.clone();
    merge_patch(&mut after, &patch);
    let settings: GlobalSettings = serde_json::from_value(after.clone())
        .map_err(|e| format!("As configurações resultantes são inválidas: {e}"))?;
    Ok(SettingsEdit {
        settings,
        changes: diff(&before, &after, &[]),
    })
}

async fn describe_patch(ctx: &ToolContext, args: ToolArgs) -> Result<ApprovalDraft, String> {
    let edit = build_edit(ctx, &args).await?;
    if edit.changes.is_empty() {
        return Err("O patch não muda nenhuma configuração.".to_string());
    }
    Ok(ApprovalDraft {
        title: "Alterar configurações globais".to_string(),
        summary: format!("{} configuração(ões) serão alteradas.", edit.changes.len()),
        details: describe_changes(&edit.changes),
        grant: None,
    })
}

async fn apply_patch(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let edit = build_edit(ctx, &args).await?;
    let saved = settings_flow::save_and_apply(ctx.app(), edit.settings).await?;
    let _ = ctx.app().emit(SETTINGS_CHANGED_EVENT, &saved);
    Ok(json!({
        "settings": to_value(&saved)?,
        "changes": to_value(&edit.changes)?,
    }))
}

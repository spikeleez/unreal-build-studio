use super::super::args::ToolArgs;
use super::super::json_patch::FieldChange;
use super::super::profile_editor::{ProfileEdit, ProfileEditor};
use super::super::registry::{
    object_schema, ApprovalDraft, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::{load_profile, notify_profiles_changed, to_value};
use crate::services::run_blocking;
use serde_json::{json, Value};

const MAX_APPROVAL_DETAILS: usize = 12;

fn editor(ctx: &ToolContext) -> ProfileEditor {
    let state = ctx.state();
    ProfileEditor::new(state.profiles(), &state.data_dir)
}

fn edit_result(edit: &ProfileEdit) -> Result<Value, String> {
    Ok(json!({
        "profile": to_value(&edit.profile)?,
        "changes": to_value(&edit.changes)?,
    }))
}

pub(super) fn describe_changes(changes: &[FieldChange]) -> Vec<String> {
    let mut lines: Vec<String> = changes
        .iter()
        .take(MAX_APPROVAL_DETAILS)
        .map(FieldChange::describe)
        .collect();
    if changes.len() > MAX_APPROVAL_DETAILS {
        lines.push(format!(
            "… e mais {} alterações",
            changes.len() - MAX_APPROVAL_DETAILS
        ));
    }
    lines
}

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "profiles_patch",
            title: "Editar perfil",
            description: "Edits a profile with a JSON Merge Patch (RFC 7396): objects merge, null removes, arrays are replaced whole. \
Requires expectedUpdatedAt from profiles_get so concurrent edits are not lost. Use dryRun to see the resulting changes without saving. \
id, createdAt, updatedAt, profileRevision, signedBy and signedAt cannot be changed. Every saved change can be reverted with profiles_undo_last_change.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "patch": { "type": "object", "description": "Merge patch in the same camelCase shape as profiles_get." },
                    "expectedUpdatedAt": { "type": "string", "description": "updatedAt of the profile as last read." },
                    "dryRun": { "type": "boolean", "default": false }
                }),
                &["profileId", "patch", "expectedUpdatedAt"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { patch_profile(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "profiles_create",
            title: "Criar perfil",
            description: "Creates a profile with the app defaults, optionally applying a merge patch in the same call (for example uprojectPath, unrealConfig, outputConfig).",
            input_schema: object_schema(
                json!({
                    "name": { "type": "string" },
                    "patch": { "type": "object" }
                }),
                &["name"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { create_profile(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "profiles_duplicate",
            title: "Duplicar perfil",
            description: "Copies a profile under a new name and id. Secrets are not copied.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "newName": { "type": "string" }
                }),
                &["profileId", "newName"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { duplicate_profile(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "profiles_import",
            title: "Importar perfil",
            description: "Imports a profile from the JSON produced by profiles_export (or a bare profile JSON). The copy gets a new id.",
            input_schema: object_schema(
                json!({ "json": { "type": "string", "description": "Exported profile JSON text." } }),
                &["json"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { import_profile(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "profiles_undo_last_change",
            title: "Desfazer última alteração",
            description: "Restores the version of the profile saved before the most recent change made through MCP. Also brings back a profile deleted through MCP (without its secrets).",
            input_schema: object_schema(
                json!({ "profileId": { "type": "string" } }),
                &["profileId"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { undo_change(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "profiles_diff",
            title: "Comparar perfis",
            description: "Field-by-field differences between two profiles, or between a profile and its version before the last MCP change when otherProfileId is omitted.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "otherProfileId": { "type": "string" }
                }),
                &["profileId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { diff_profiles(&ctx, args).await },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "profiles_delete",
            title: "Apagar perfil",
            description: "Deletes a profile and its stored secrets. The user must approve it in the app. The profile (without secrets) can be restored with profiles_undo_last_change.",
            input_schema: object_schema(
                json!({ "profileId": { "type": "string" } }),
                &["profileId"],
            ),
            risk: ToolRisk::Destructive,
        },
        |ctx, args| async move { describe_delete(&ctx, args).await },
        |ctx, args| async move { delete_profile(&ctx, args).await },
    );
}

async fn patch_profile(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_id = args.required_str("profileId")?;
    let patch: Value = args
        .optional_as("patch")?
        .ok_or_else(|| "Parâmetro obrigatório ausente: patch".to_string())?;
    let expected = args.required_str("expectedUpdatedAt")?;
    let dry_run: bool = args.optional_as("dryRun")?.unwrap_or(false);
    run_profile_patch(ctx, profile_id, patch, expected, dry_run).await
}

/// Saves (or previews) a merge patch with undo snapshots and notifies the UI.
pub(super) async fn run_profile_patch(
    ctx: &ToolContext,
    profile_id: String,
    patch: Value,
    expected: String,
    dry_run: bool,
) -> Result<Value, String> {
    let editor = editor(ctx);
    let id = profile_id.clone();
    let edit = run_blocking(move || {
        if dry_run {
            editor.preview_patch(&id, &patch)
        } else {
            editor.patch(&id, &patch, &expected)
        }
    })
    .await?;
    if !dry_run && !edit.changes.is_empty() {
        notify_profiles_changed(ctx, &profile_id, "updated");
    }
    let mut result = edit_result(&edit)?;
    result["saved"] = json!(!dry_run && !edit.changes.is_empty());
    Ok(result)
}

async fn create_profile(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let name = args.required_str("name")?;
    let patch: Option<Value> = args.optional_as("patch")?;
    let editor = editor(ctx);
    let edit = run_blocking(move || editor.create(&name, patch.as_ref())).await?;
    notify_profiles_changed(ctx, &edit.profile.id, "created");
    edit_result(&edit)
}

async fn duplicate_profile(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_id = args.required_str("profileId")?;
    let new_name = args.required_str("newName")?;
    let profiles = ctx.state().profiles();
    let copy = run_blocking(move || profiles.duplicate(&profile_id, new_name)).await?;
    notify_profiles_changed(ctx, &copy.id, "created");
    to_value(&copy)
}

async fn import_profile(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let raw = args.required_str("json")?;
    let profiles = ctx.state().profiles();
    let imported = run_blocking(move || profiles.import_json(&raw)).await?;
    notify_profiles_changed(ctx, &imported.id, "created");
    to_value(&imported)
}

async fn undo_change(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_id = args.required_str("profileId")?;
    let editor = editor(ctx);
    let id = profile_id.clone();
    let edit = run_blocking(move || editor.undo(&id)).await?;
    notify_profiles_changed(ctx, &profile_id, "restored");
    edit_result(&edit)
}

async fn diff_profiles(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_id = args.required_str("profileId")?;
    let changes = match args.optional_str("otherProfileId") {
        Some(other_id) => {
            let base = load_profile(ctx, profile_id).await?;
            let other = load_profile(ctx, other_id).await?;
            super::super::profile_editor::profile_changes(&base, &other)?
        }
        None => {
            let editor = editor(ctx);
            run_blocking(move || editor.diff_since_last_change(&profile_id)).await?
        }
    };
    Ok(json!({ "changes": to_value(&changes)? }))
}

async fn describe_delete(ctx: &ToolContext, args: ToolArgs) -> Result<ApprovalDraft, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    Ok(ApprovalDraft {
        title: format!("Remover \"{}\" do Hub", profile.name),
        summary: "O projeto sai do Hub e as credenciais salvas dele são apagadas. A configuração, sem credenciais, pode ser restaurada depois.".to_string(),
        details: vec![
            format!("Projeto: {}", profile.uproject_path),
            format!("Plataforma: {} · {}", profile.unreal_config.platform, profile.unreal_config.configuration.as_str()),
        ],
        grant: None,
    })
}

async fn delete_profile(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_id = args.required_str("profileId")?;
    let editor = editor(ctx);
    let id = profile_id.clone();
    let removed = run_blocking(move || editor.delete(&id)).await?;
    notify_profiles_changed(ctx, &profile_id, "deleted");
    Ok(json!({ "deleted": true, "profileId": removed.id, "name": removed.name }))
}

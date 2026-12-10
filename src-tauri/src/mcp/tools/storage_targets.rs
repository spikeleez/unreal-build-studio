use super::super::args::ToolArgs;
use super::super::policy::SETTINGS_CHANGED_EVENT;
use super::super::registry::{
    empty_schema, object_schema, ApprovalDraft, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::run_requests::storage_targets;
use super::to_value;
use crate::models::{GlobalSettings, StorageTarget, StorageTargetKind};
use crate::services::{run_blocking, settings as settings_flow};
use crate::storage_targets::{detect_synced_folders, validate_target};
use serde_json::{json, Value};
use tauri::Emitter;

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "storage_targets_list",
            title: "Listar destinos",
            description: "Storage targets builds can be copied to after packaging: other disks (local_disk) or folders kept in sync by Dropbox, Google Drive or OneDrive (synced_folder). \
Profiles pick them in outputConfig.storageTargetIds; the copy keeps the same folder layout as the output root.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { to_value(&storage_targets(&ctx).await?) },
    );
    registry.register(
        ToolSpec {
            name: "storage_targets_detect",
            title: "Detectar pastas de nuvem",
            description: "Finds the local folders of Dropbox, Google Drive for desktop and OneDrive on this PC and tells which are already registered as targets. No credentials are used.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { detect(&ctx).await },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "storage_targets_save",
            title: "Salvar destino",
            description: "Creates (no id) or replaces (existing id) a storage target: {label, kind: local_disk|synced_folder, provider: dropbox|google_drive|one_drive|null, rootPath, enabled, keepLastCount (0 keeps all copies), channels ([] accepts every channel), zipOnly}. \
The user approves in the app.",
            input_schema: object_schema(json!({ "target": { "type": "object" } }), &["target"]),
            risk: ToolRisk::Sensitive,
        },
        |ctx, args| async move { describe_save(&ctx, &args).await },
        |ctx, args| async move { save(&ctx, &args).await },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "storage_targets_delete",
            title: "Remover destino",
            description: "Removes a storage target from the settings after the user approves. Files already copied there are kept.",
            input_schema: object_schema(json!({ "targetId": { "type": "string" } }), &["targetId"]),
            risk: ToolRisk::Sensitive,
        },
        |ctx, args| async move { describe_delete(&ctx, &args).await },
        |ctx, args| async move { delete(&ctx, &args).await },
    );
}

async fn detect(ctx: &ToolContext) -> Result<Value, String> {
    let registered = storage_targets(ctx).await?;
    let detected = run_blocking(|| Ok(detect_synced_folders())).await?;
    let folders: Vec<Value> = detected
        .iter()
        .map(|folder| {
            let target_id = registered
                .iter()
                .find(|t| {
                    t.root_path
                        .trim_end_matches(['\\', '/'])
                        .eq_ignore_ascii_case(folder.root_path.trim_end_matches(['\\', '/']))
                })
                .map(|t| t.id.clone());
            json!({
                "provider": folder.provider,
                "label": folder.label,
                "rootPath": folder.root_path,
                "registeredTargetId": target_id,
            })
        })
        .collect();
    Ok(json!({ "folders": folders }))
}

fn target_from_args(args: &ToolArgs) -> Result<StorageTarget, String> {
    let mut raw: Value = args
        .optional_as("target")?
        .ok_or_else(|| "Parâmetro obrigatório ausente: target".to_string())?;
    let object = raw
        .as_object_mut()
        .ok_or_else(|| "O destino precisa ser um objeto JSON.".to_string())?;
    object.entry("id").or_insert_with(|| json!(""));
    let target: StorageTarget =
        serde_json::from_value(raw).map_err(|e| format!("Destino inválido: {e}"))?;
    validate_target(&target)?;
    if target.kind == StorageTargetKind::SyncedFolder && target.provider.is_none() {
        return Err(
            "Informe o provider (dropbox, google_drive ou one_drive) de uma pasta sincronizada."
                .to_string(),
        );
    }
    Ok(target)
}

fn target_lines(target: &StorageTarget) -> Vec<String> {
    let kind = match target.kind {
        StorageTargetKind::LocalDisk => "Disco local".to_string(),
        StorageTargetKind::SyncedFolder => format!(
            "Pasta sincronizada ({})",
            target
                .provider
                .map(|p| serde_json::to_value(p)
                    .ok()
                    .and_then(|v| v.as_str().map(str::to_string))
                    .unwrap_or_default())
                .unwrap_or_default()
        ),
    };
    let keep = if target.keep_last_count == 0 {
        "todas".to_string()
    } else {
        target.keep_last_count.to_string()
    };
    let channels = if target.channels.is_empty() {
        "todos".to_string()
    } else {
        target.channels.join(", ")
    };
    vec![
        format!("Tipo: {kind}"),
        format!("Pasta: {}", target.root_path),
        format!("Cópias mantidas por perfil: {keep}"),
        format!("Canais: {channels}"),
        format!(
            "Copiar: {}",
            if target.zip_only {
                "só o .zip"
            } else {
                "pasta da build"
            }
        ),
        format!("Ativo: {}", if target.enabled { "sim" } else { "não" }),
    ]
}

async fn describe_save(ctx: &ToolContext, args: &ToolArgs) -> Result<ApprovalDraft, String> {
    let target = target_from_args(args)?;
    let exists = !target.id.is_empty()
        && storage_targets(ctx)
            .await?
            .iter()
            .any(|t| t.id == target.id);
    Ok(ApprovalDraft {
        title: if exists {
            format!("Alterar o destino \"{}\"", target.label)
        } else {
            format!("Adicionar o destino \"{}\"", target.label)
        },
        summary:
            "Perfis que usarem este destino vão copiar as builds para lá ao final da pipeline."
                .to_string(),
        details: target_lines(&target),
        grant: None,
    })
}

async fn persist(
    ctx: &ToolContext,
    change: impl FnOnce(&mut GlobalSettings) -> Result<(), String> + Send + 'static,
) -> Result<Vec<StorageTarget>, String> {
    let service = ctx.state().settings();
    let mut settings = run_blocking(move || service.load()).await?;
    change(&mut settings)?;
    let saved = settings_flow::save_and_apply(ctx.app(), settings).await?;
    let _ = ctx.app().emit(SETTINGS_CHANGED_EVENT, &saved);
    Ok(saved.storage_targets)
}

async fn save(ctx: &ToolContext, args: &ToolArgs) -> Result<Value, String> {
    let mut target = target_from_args(args)?;
    let targets = persist(ctx, move |settings| {
        match settings
            .storage_targets
            .iter_mut()
            .find(|t| !target.id.is_empty() && t.id == target.id)
        {
            Some(existing) => *existing = target,
            None => {
                target.id = uuid::Uuid::new_v4().to_string();
                settings.storage_targets.push(target);
            }
        }
        Ok(())
    })
    .await?;
    to_value(&targets)
}

async fn find_target(ctx: &ToolContext, args: &ToolArgs) -> Result<StorageTarget, String> {
    let id = args.required_str("targetId")?;
    storage_targets(ctx)
        .await?
        .into_iter()
        .find(|t| t.id == id)
        .ok_or_else(|| "Destino não encontrado.".to_string())
}

async fn describe_delete(ctx: &ToolContext, args: &ToolArgs) -> Result<ApprovalDraft, String> {
    let target = find_target(ctx, args).await?;
    Ok(ApprovalDraft {
        title: format!("Remover o destino \"{}\"", target.label),
        summary: "Os perfis param de copiar para lá. Os arquivos já copiados continuam na pasta."
            .to_string(),
        details: target_lines(&target),
        grant: None,
    })
}

async fn delete(ctx: &ToolContext, args: &ToolArgs) -> Result<Value, String> {
    let id = find_target(ctx, args).await?.id;
    let targets = persist(ctx, move |settings| {
        settings.storage_targets.retain(|t| t.id != id);
        Ok(())
    })
    .await?;
    to_value(&targets)
}

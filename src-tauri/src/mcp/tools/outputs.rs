use super::super::args::ToolArgs;
use super::super::registry::{
    empty_schema, object_schema, ApprovalDraft, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::profile_writes::run_profile_patch;
use super::{load_profile, to_value};
use crate::models::{BuildHistoryEntry, BuildProfile};
use crate::output_presets::{self, OutputPreset};
use crate::services::{previews, run_blocking, SourceContext};
use crate::{discovery, git_ops};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;

const MAX_CLEANUP_DETAILS: usize = 12;

const LOCAL_SOURCE: &str = "local";

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "outputs_preview_layout",
            title: "Prévia das pastas de saída",
            description: "Resolves where a profile's build folder and zip will be written, using the current git branch/commit unless overridden. Also returns the naming patterns in use.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "branch": { "type": "string", "description": "Override the branch used in {Branch}." },
                    "shortCommit": { "type": "string", "description": "Override the commit used in {ShortCommit}." },
                    "presetId": { "type": "string", "description": "Preview with this preset (outputs_list_presets) instead of the saved patterns." },
                    "channel": { "type": "string", "description": "Preview with this {Channel} instead of the saved one." }
                }),
                &["profileId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { preview_layout(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "outputs_list_presets",
            title: "Presets de organização",
            description: "Ready-made output layouts (folder, group and zip patterns) plus the {Channel} list from settings. \
Tokens: {ProjectName} {Config} {Platform} {Version} {Stage} {Build} {Branch} {ShortCommit} {Variant} {Channel} {SteamBranch} {Target} {Date} {Day} {Month} {Year} {Time}; zip also {FolderName} {GroupName}.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { list_presets(&ctx).await },
    );
    registry.register(
        ToolSpec {
            name: "outputs_apply_preset",
            title: "Aplicar preset de saída",
            description: "Applies an output preset (and optionally sets the profile {Channel}) to a profile. Only the folder/zip patterns change; root folder, retention and zip toggle stay. \
Works like profiles_patch: needs expectedUpdatedAt, supports dryRun and can be undone with profiles_undo_last_change.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "presetId": { "type": "string" },
                    "channel": { "type": "string" },
                    "expectedUpdatedAt": { "type": "string" },
                    "dryRun": { "type": "boolean", "default": false }
                }),
                &["profileId", "presetId", "expectedUpdatedAt"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { apply_preset(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "outputs_list_packages",
            title: "Builds prontas para enviar",
            description: "Builds of a profile still available to send to Steam without building again, newest first, with where each one was already uploaded. Pass the source of one of them to pipeline_start or queue_enqueue with mode steam_only.",
            input_schema: object_schema(json!({ "profileId": { "type": "string" } }), &["profileId"]),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move {
            let profile_id = args.required_str("profileId")?;
            let history = ctx.state().history();
            to_value(&run_blocking(move || history.packages(&profile_id)).await?)
        },
    );
    registry.register(
        ToolSpec {
            name: "outputs_cleanup_plan",
            title: "Planejar limpeza de builds",
            description: "Lists old build folders/zips that could be deleted: everything still on disk except pinned builds and the newest keepLast per profile (default: the profile's own keep-last setting). Deletes nothing.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "keepLast": { "type": "integer", "minimum": 0 }
                }),
                &[],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { cleanup_plan(&ctx, args).await },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "outputs_cleanup",
            title: "Apagar builds antigas",
            description: "Deletes the build folders and zips of the given history entries (usually from outputs_cleanup_plan) after the user approves in the app. Pinned builds are skipped; history entries stay.",
            input_schema: object_schema(
                json!({ "historyIds": { "type": "array", "items": { "type": "string" }, "minItems": 1 } }),
                &["historyIds"],
            ),
            risk: ToolRisk::Destructive,
        },
        |ctx, args| async move { describe_cleanup(&ctx, args).await },
        |ctx, args| async move { cleanup(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "outputs_get_disk_usage",
            title: "Uso de disco das builds",
            description: "Free/total space of the volume holding a profile's output root (or a given folder) and the size of every tracked build stored there.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "rootPath": { "type": "string", "description": "Folder to inspect instead of the profile output root." }
                }),
                &[],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { disk_usage(&ctx, args).await },
    );
}

pub(super) struct ResolvedSource {
    pub(super) project_name: String,
    pub(super) branch: String,
    pub(super) short_commit: String,
}

impl ResolvedSource {
    pub(super) fn context(&self) -> SourceContext<'_> {
        SourceContext {
            project_name: &self.project_name,
            branch: &self.branch,
            short_commit: &self.short_commit,
        }
    }
}

pub(super) fn resolve_source(
    profile: &BuildProfile,
    branch: Option<String>,
    short_commit: Option<String>,
) -> ResolvedSource {
    let uproject = Path::new(&profile.uproject_path);
    let project_name = discovery::inspect_uproject(&profile.uproject_path)
        .map(|i| i.project_name)
        .unwrap_or_else(|_| {
            uproject
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default()
        });
    let needs_git = branch.is_none() || short_commit.is_none();
    let git = needs_git
        .then(|| {
            uproject
                .parent()
                .and_then(|dir| git_ops::inspect_git_repo(dir).ok())
        })
        .flatten();
    let git_branch = git.as_ref().and_then(|g| g.current_branch.clone());
    let git_commit = git.as_ref().and_then(|g| g.current_short_commit.clone());
    ResolvedSource {
        project_name,
        branch: branch
            .or(git_branch)
            .unwrap_or_else(|| LOCAL_SOURCE.to_string()),
        short_commit: short_commit
            .or(git_commit)
            .unwrap_or_else(|| LOCAL_SOURCE.to_string()),
    }
}

async fn preview_layout(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let mut profile = load_profile(ctx, args.required_str("profileId")?).await?;
    if let Some(preset_id) = args.optional_str("presetId") {
        find_preset(&preset_id)?.apply_to(&mut profile.output_config);
    }
    if let Some(channel) = args.optional_str("channel") {
        profile.output_config.channel = validate_channel(ctx, channel).await?;
    }
    let branch = args.optional_str("branch");
    let short_commit = args.optional_str("shortCommit");
    run_blocking(move || {
        let source = resolve_source(&profile, branch, short_commit);
        let layout = previews::output_layout_preview(&profile, source.context());
        Ok(json!({
            "layout": to_value(&layout)?,
            "source": {
                "projectName": source.project_name,
                "branch": source.branch,
                "shortCommit": source.short_commit,
            },
            "outputConfig": to_value(&profile.output_config)?,
            "matchingPresetId": output_presets::all()
                .iter()
                .find(|p| p.matches(&profile.output_config))
                .map(|p| p.id),
        }))
    })
    .await
}

async fn disk_usage(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let root_path = match (
        args.optional_str("rootPath"),
        args.optional_str("profileId"),
    ) {
        (Some(path), _) => path,
        (None, Some(profile_id)) => {
            load_profile(ctx, profile_id)
                .await?
                .output_config
                .output_root_dir
        }
        (None, None) => return Err("Informe profileId ou rootPath.".to_string()),
    };
    let history = ctx.state().history();
    let info = run_blocking(move || Ok(history.disk_volume_info(&root_path))).await?;
    to_value(&info)
}

fn find_preset(id: &str) -> Result<&'static OutputPreset, String> {
    output_presets::find(id).ok_or_else(|| {
        let ids: Vec<&str> = output_presets::all().iter().map(|p| p.id).collect();
        format!("Preset desconhecido: {id}. Disponíveis: {}", ids.join(", "))
    })
}

async fn output_channels(ctx: &ToolContext) -> Result<Vec<String>, String> {
    let service = ctx.state().settings();
    Ok(run_blocking(move || service.load()).await?.output_channels)
}

async fn validate_channel(ctx: &ToolContext, channel: String) -> Result<String, String> {
    let channels = output_channels(ctx).await?;
    if channels.contains(&channel) {
        Ok(channel)
    } else {
        Err(format!(
            "Canal desconhecido: {channel}. Canais configurados: {}. Novos canais são adicionados em Configurações (settings_patch outputChannels).",
            channels.join(", ")
        ))
    }
}

async fn list_presets(ctx: &ToolContext) -> Result<Value, String> {
    Ok(json!({
        "presets": to_value(&output_presets::list_output_presets())?,
        "channels": output_channels(ctx).await?,
    }))
}

async fn apply_preset(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_id = args.required_str("profileId")?;
    let preset = find_preset(&args.required_str("presetId")?)?;
    let mut output_config = load_profile(ctx, profile_id.clone()).await?.output_config;
    preset.apply_to(&mut output_config);
    if let Some(channel) = args.optional_str("channel") {
        output_config.channel = validate_channel(ctx, channel).await?;
    }
    let patch = json!({ "outputConfig": to_value(&output_config)? });
    let expected = args.required_str("expectedUpdatedAt")?;
    let dry_run: bool = args.optional_as("dryRun")?.unwrap_or(false);
    run_profile_patch(ctx, profile_id, patch, expected, dry_run).await
}

/// Builds still on disk beyond the newest `keep_last` of each profile, oldest first.
/// `keep_last` of None uses each profile's own keep-last setting.
fn cleanup_candidates<'a>(
    history: &'a [BuildHistoryEntry],
    profile_filter: Option<&str>,
    keep_last: impl Fn(&str) -> usize,
    on_disk: impl Fn(&BuildHistoryEntry) -> bool,
) -> Vec<&'a BuildHistoryEntry> {
    let mut by_profile: HashMap<&str, Vec<&BuildHistoryEntry>> = HashMap::new();
    for entry in history
        .iter()
        .filter(|e| profile_filter.is_none_or(|p| e.profile_id == p))
        .filter(|e| on_disk(e))
    {
        by_profile.entry(entry.profile_id.as_str()).or_default().push(entry);
    }
    let mut candidates: Vec<&BuildHistoryEntry> = Vec::new();
    for (profile_id, mut entries) in by_profile {
        entries.sort_by(|a, b| b.finished_at.cmp(&a.finished_at));
        candidates.extend(
            entries
                .into_iter()
                .skip(keep_last(profile_id))
                .filter(|e| !e.pinned),
        );
    }
    candidates.sort_by(|a, b| a.finished_at.cmp(&b.finished_at));
    candidates
}

fn entry_on_disk(entry: &BuildHistoryEntry) -> bool {
    let exists = |p: &str| !p.trim().is_empty() && Path::new(p.trim()).exists();
    exists(&entry.output_path) || entry.zip_path.as_deref().is_some_and(exists)
}

fn describe_entry(entry: &BuildHistoryEntry) -> String {
    format!(
        "{} #{} v{} ({}) · {:.1} GB · {}",
        entry.profile_name,
        entry.build_number,
        entry.version,
        entry.finished_at,
        entry.output_size_bytes as f64 / 1_073_741_824.0,
        entry.output_path
    )
}

async fn cleanup_plan(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_filter = args.optional_str("profileId");
    let keep_override = args.optional_usize("keepLast");
    let history = ctx.state().history();
    let profiles = ctx.state().profiles();
    run_blocking(move || {
        let entries = history.list()?;
        let keep: HashMap<String, usize> = profiles
            .list_or_seed()?
            .into_iter()
            .map(|p| (p.id, p.output_config.keep_last_count))
            .collect();
        let keep_last = |id: &str| keep_override.unwrap_or_else(|| keep.get(id).copied().unwrap_or(0));
        let candidates = cleanup_candidates(&entries, profile_filter.as_deref(), keep_last, entry_on_disk);
        let total: u64 = candidates.iter().map(|e| e.output_size_bytes).sum();
        Ok(json!({
            "candidates": candidates.iter().map(|e| json!({
                "historyId": e.id,
                "profileId": e.profile_id,
                "profileName": e.profile_name,
                "buildNumber": e.build_number,
                "version": e.version,
                "finishedAt": e.finished_at,
                "outputPath": e.output_path,
                "zipPath": e.zip_path,
                "sizeBytes": e.output_size_bytes,
            })).collect::<Vec<Value>>(),
            "totalBytes": total,
        }))
    })
    .await
}

fn history_ids(args: &ToolArgs) -> Result<Vec<String>, String> {
    let ids: Vec<String> = args
        .optional_as("historyIds")?
        .ok_or_else(|| "Parâmetro obrigatório ausente: historyIds".to_string())?;
    if ids.is_empty() {
        return Err("Informe ao menos uma build.".to_string());
    }
    Ok(ids)
}

async fn describe_cleanup(ctx: &ToolContext, args: ToolArgs) -> Result<ApprovalDraft, String> {
    let ids = history_ids(&args)?;
    let history = ctx.state().history();
    let entries = run_blocking(move || history.list()).await?;
    let selected: Vec<&BuildHistoryEntry> = entries.iter().filter(|e| ids.contains(&e.id)).collect();
    if selected.is_empty() {
        return Err("Nenhuma das builds informadas está no histórico.".to_string());
    }
    let total: u64 = selected.iter().map(|e| e.output_size_bytes).sum();
    let mut details: Vec<String> = selected.iter().take(MAX_CLEANUP_DETAILS).map(|e| describe_entry(e)).collect();
    if selected.len() > MAX_CLEANUP_DETAILS {
        details.push(format!("… e mais {} builds", selected.len() - MAX_CLEANUP_DETAILS));
    }
    Ok(ApprovalDraft {
        title: format!("Apagar {} build(s) do disco", selected.len()),
        summary: format!(
            "Pastas e zips serão apagados ({:.1} GB). Não dá para desfazer; o histórico continua.",
            total as f64 / 1_073_741_824.0
        ),
        details,
        grant: None,
    })
}

async fn cleanup(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let ids = history_ids(&args)?;
    let history = ctx.state().history();
    let result = run_blocking(move || history.delete_artifacts(&ids)).await?;
    to_value(&result)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, profile: &str, finished: &str, pinned: bool) -> BuildHistoryEntry {
        let raw = json!({
            "id": id, "profileId": profile, "profileName": profile, "projectName": "P",
            "startedAt": finished, "finishedAt": finished, "durationSecs": 1.0, "author": "a",
            "gitBranch": "main", "gitCommit": "c", "gitCommitSubject": "s", "version": "1.0",
            "buildNumber": 1, "engineVersion": "5.4", "platform": "Win64", "configuration": "Shipping",
            "outputPath": format!("D:\\B\\{id}"), "zipPath": null, "outputSizeBytes": 10,
            "steamUploaded": false, "steamAppId": null, "steamBuildId": null, "steamBranch": null,
            "steamPreview": false, "stagesExecuted": [], "status": "success", "errorMessage": null,
            "logFilePath": "", "pinned": pinned
        });
        serde_json::from_value(raw).expect("history entry")
    }

    #[test]
    fn cleanup_keeps_newest_per_profile_and_pinned_builds() {
        let history = vec![
            entry("a1", "a", "2026-01-01", false),
            entry("a2", "a", "2026-01-02", true),
            entry("a3", "a", "2026-01-03", false),
            entry("a4", "a", "2026-01-04", false),
            entry("b1", "b", "2026-01-01", false),
            entry("gone", "a", "2026-01-00", false),
        ];
        let on_disk = |e: &BuildHistoryEntry| e.id != "gone";
        let ids = |list: Vec<&BuildHistoryEntry>| list.into_iter().map(|e| e.id.clone()).collect::<Vec<_>>();

        let all = cleanup_candidates(&history, None, |_| 1, on_disk);
        assert_eq!(ids(all), vec!["a1".to_string(), "a3".to_string()]);

        let keep_none = cleanup_candidates(&history, Some("a"), |_| 0, on_disk);
        assert_eq!(ids(keep_none), vec!["a1".to_string(), "a3".to_string(), "a4".to_string()]);

        let per_profile = cleanup_candidates(&history, None, |p| if p == "b" { 0 } else { 4 }, on_disk);
        assert_eq!(ids(per_profile), vec!["b1".to_string()]);
    }
}

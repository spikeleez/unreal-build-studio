use super::super::args::ToolArgs;
use super::super::policy::ApprovalGrant;
use super::super::registry::{object_schema, ApprovalDraft, ToolContext};
use super::load_profile;
use crate::build_sequences::platform_label;
use crate::models::{
    BuildProfile, BuildSource, EnqueueBuildRequest, PipelineActionMode, SteamConfig, StorageTarget,
    StorageTargetKind,
};
use crate::plan::PipelinePlan;
use crate::queue_dispatcher::{apply_schedule_overrides, expand_request};
use crate::services::run_blocking;
use crate::storage_targets::selected_targets;
use serde_json::{json, Value};

pub(super) const MODE_VALUES: &[&str] = &[
    "full_pipeline",
    "git_only",
    "unreal_only",
    "zip_only",
    "steam_only",
    "compile_cpp",
    "generate_project_files",
    "steam_login_test",
];

pub(super) fn mode_schema() -> Value {
    json!({ "type": "string", "enum": MODE_VALUES, "default": "full_pipeline" })
}

pub(super) fn overrides_schema() -> Value {
    json!({
        "type": "object",
        "description": "One-off overrides for this run only; the saved profile is not changed.",
        "properties": {
            "branch": { "type": "string" },
            "platform": { "type": "string", "description": "Unreal platform name, e.g. Win64, Linux or Android." },
            "configuration": { "type": "string", "enum": ["Development", "DebugGame", "Test", "Shipping"] },
            "cleanBuild": { "type": "boolean" },
            "createZip": { "type": "boolean" },
            "steamLiveBranch": { "type": "string" },
            "steamPreviewOnly": { "type": "boolean" },
            "steamUpload": { "type": "boolean", "description": "Turns the Steam stage of full_pipeline on or off." },
            "steamDepotIds": { "type": "array", "items": { "type": "string" }, "description": "Depots to upload, by their `id` in the profile (not the Steam depotId)." },
            "version": {
                "type": "object",
                "description": "Which version the build gets. Default: next. repeat builds the last version again (another configuration, or replacing it); exact takes the version as written by versions_get, e.g. {\"kind\":\"exact\",\"version\":\"0.1.0.22-dev\"}.",
                "properties": {
                    "kind": { "type": "string", "enum": ["next", "repeat", "exact"] },
                    "version": { "type": "string" }
                },
                "required": ["kind"]
            },
            "gitPull": { "type": "boolean", "description": "false builds the branch as it is locally, without pulling from the remote." }
        },
        "additionalProperties": false
    })
}

/// Arguments shared by the tools that start or queue builds.
pub(super) fn run_schema() -> Value {
    object_schema(
        json!({
            "profileId": { "type": "string" },
            "mode": mode_schema(),
            "sequenceId": {
                "type": "string",
                "description": "Runs a saved sequence of the profile (runConfig.sequences in profiles_get): several builds in one go, each with its own Steam branch. Replaces mode."
            },
            "source": {
                "type": "object",
                "description": "Build that steam_only sends, taken from outputs_list_packages. Default: the newest one of the profile's platform and configuration. With a build mode, that build is delivered (zip, cloud, Steam) without compiling again. A folder or .zip works as {\"kind\":\"path\",\"path\":\"...\"}."
            },
            "overrides": overrides_schema()
        }),
        &["profileId"],
    )
}

pub(super) fn mode_label(mode: &PipelineActionMode) -> &'static str {
    match mode {
        PipelineActionMode::FullPipeline => "Pipeline completa",
        PipelineActionMode::GitOnly => "Somente Git Sync",
        PipelineActionMode::UnrealOnly => "Somente build Unreal",
        PipelineActionMode::ZipOnly => "Somente ZIP",
        PipelineActionMode::SteamOnly => "Somente upload Steam",
        PipelineActionMode::CompileCpp => "Compilar C++",
        PipelineActionMode::GenerateProjectFiles => "Gerar arquivos de projeto",
        PipelineActionMode::SteamLoginTest => "Teste de login Steam",
        PipelineActionMode::PluginPackage => "Empacotar plugin",
    }
}

/// A run as it would execute: the profile with the one-off overrides applied and the stages it covers.
struct PlannedRun {
    profile: BuildProfile,
    mode: PipelineActionMode,
    source: Option<BuildSource>,
    plan: PipelinePlan,
    copy_targets: Vec<StorageTarget>,
}

impl PlannedRun {
    fn new(profile: &BuildProfile, request: &EnqueueBuildRequest, targets: &[StorageTarget]) -> Self {
        let mut profile = profile.clone();
        apply_schedule_overrides(&mut profile, &request.overrides);
        let plan = PipelinePlan::for_run(&request.mode, &profile, request.source.as_ref());
        let copy_targets = if plan.run_copy {
            selected_targets(
                targets,
                &profile.output_config.storage_target_ids,
                &profile.output_config.channel,
            )
            .into_iter()
            .cloned()
            .collect()
        } else {
            Vec::new()
        };
        Self {
            profile,
            mode: request.mode.clone(),
            source: request.source.clone(),
            plan,
            copy_targets,
        }
    }

    fn syncs_to_cloud(&self) -> bool {
        self.copy_targets
            .iter()
            .any(|t| t.kind == StorageTargetKind::SyncedFolder)
    }

    fn publishes_to_steam(&self) -> bool {
        self.plan.run_steam && !self.profile.steam_config.preview_only
    }

    fn stages(&self) -> Vec<&'static str> {
        [
            (self.plan.run_git, "git"),
            (self.plan.run_unreal, "unreal"),
            (self.plan.run_zip, "zip"),
            (self.plan.run_copy, "copy"),
            (self.plan.run_steam, "steam"),
        ]
        .into_iter()
        .filter_map(|(enabled, stage)| enabled.then_some(stage))
        .collect()
    }

    fn details(&self) -> Vec<String> {
        let unreal = &self.profile.unreal_config;
        let mut details = vec![format!(
            "{}: {} · {}",
            mode_label(&self.mode),
            platform_label(&unreal.platform),
            unreal.configuration.as_str()
        )];
        if let Some(source) = &self.source {
            details.push(source_line(source));
        }
        if self.plan.run_steam {
            details.push(steam_line(&self.profile.steam_config));
        }
        for target in &self.copy_targets {
            let kind = match target.kind {
                StorageTargetKind::SyncedFolder => "pasta sincronizada",
                StorageTargetKind::LocalDisk => "disco local",
            };
            details.push(format!("Cópia ({kind}): {} · {}", target.label, target.root_path));
        }
        details
    }

    fn summary(&self) -> Value {
        json!({
            "mode": self.mode,
            "platform": self.profile.unreal_config.platform,
            "configuration": self.profile.unreal_config.configuration,
            "stages": self.stages(),
            "steamBranch": self.plan.run_steam.then_some(self.profile.steam_config.set_live_branch.as_str()),
            "publishesToSteam": self.publishes_to_steam(),
            "copyTargets": self.copy_targets.iter().map(|t| t.label.as_str()).collect::<Vec<_>>(),
        })
    }
}

/// Every run one request starts, as they would execute.
pub(super) struct PlannedClick {
    pub(super) request: EnqueueBuildRequest,
    pub(super) profile: BuildProfile,
    sequence_name: String,
    runs: Vec<PlannedRun>,
}

impl PlannedClick {
    pub(super) fn new(
        profile: BuildProfile,
        request: EnqueueBuildRequest,
        targets: &[StorageTarget],
    ) -> Result<Self, String> {
        let (sequence_name, builds) = expand_request(&profile, &request)?;
        let runs = builds
            .iter()
            .map(|build| PlannedRun::new(&profile, build, targets))
            .collect();
        Ok(Self {
            request,
            profile,
            sequence_name,
            runs,
        })
    }

    fn publishes_to_steam(&self) -> bool {
        self.runs.iter().any(PlannedRun::publishes_to_steam)
    }

    /// Whether any run hands the build to someone outside this machine (Steam or a synced folder).
    pub(super) fn publishes(&self) -> bool {
        self.publishes_to_steam() || self.runs.iter().any(PlannedRun::syncs_to_cloud)
    }

    /// What the click runs, for approval titles, e.g. `a sequência "Lançamento" de "Egg Smash"`.
    pub(super) fn label(&self) -> String {
        if self.sequence_name.is_empty() {
            format!("o projeto \"{}\"", self.profile.name)
        } else {
            format!("a sequência \"{}\" de \"{}\"", self.sequence_name, self.profile.name)
        }
    }

    pub(super) fn run_details(&self) -> Vec<String> {
        match self.runs.as_slice() {
            [run] => run.details(),
            runs => runs
                .iter()
                .enumerate()
                .map(|(position, run)| format!("{}. {}", position + 1, run.details().join(" · ")))
                .collect(),
        }
    }

    /// Local runs offer a per-profile "always allow"; Steam uploads always ask.
    pub(super) fn approval(&self, title: String) -> ApprovalDraft {
        let mut details = vec![format!("Projeto: {}", self.profile.uproject_path)];
        if let Some(branch) = self
            .request
            .overrides
            .branch
            .as_deref()
            .filter(|b| !b.trim().is_empty())
        {
            details.push(format!("Branch Git: {branch}"));
        }
        details.extend(self.run_details());
        let publishing = match (
            self.publishes_to_steam(),
            self.runs.iter().any(PlannedRun::syncs_to_cloud),
        ) {
            (true, true) => Some("Esta execução envia a build para a Steam e para a nuvem."),
            (true, false) => Some("Esta execução envia a build para a Steam."),
            (false, true) => Some("Esta execução copia a build para uma pasta sincronizada na nuvem."),
            (false, false) => None,
        };
        ApprovalDraft {
            title,
            summary: publishing
                .unwrap_or("Execução local, sem publicar nada.")
                .to_string(),
            details,
            grant: publishing.is_none().then(|| ApprovalGrant::LocalRuns {
                profile_id: self.profile.id.clone(),
                profile_name: self.profile.name.clone(),
            }),
        }
    }

    pub(super) fn summary(&self) -> Value {
        json!({
            "profileId": self.profile.id,
            "profileName": self.profile.name,
            "sequence": (!self.sequence_name.is_empty()).then_some(self.sequence_name.as_str()),
            "publishesToSteam": self.publishes_to_steam(),
            "builds": self.runs.iter().map(PlannedRun::summary).collect::<Vec<_>>(),
        })
    }
}

fn source_line(source: &BuildSource) -> String {
    match source {
        BuildSource::History { entry_id } => format!("Build do histórico: {entry_id}"),
        BuildSource::Path { path } => format!("Build pronta: {path}"),
        BuildSource::Drive { file_name, .. } => format!("Build do Google Drive: {file_name}"),
        BuildSource::Batch => "Usa a build gerada nesta mesma execução".to_string(),
    }
}

fn steam_line(steam: &SteamConfig) -> String {
    let depots: Vec<&str> = steam
        .depots
        .iter()
        .filter(|d| d.enabled)
        .map(|d| d.depot_id.as_str())
        .collect();
    let branch = match steam.set_live_branch.trim() {
        "" => "nenhuma (sem setlive)",
        _ if steam.targets_default_branch() => "default, a que todos os jogadores recebem",
        branch => branch,
    };
    let kind = if steam.preview_only {
        "preview, sem upload"
    } else {
        "upload"
    };
    format!(
        "Steam ({kind}): AppID {} · branch {branch} · depots {}",
        steam.app_id,
        if depots.is_empty() {
            "-".to_string()
        } else {
            depots.join(", ")
        }
    )
}

pub(super) async fn plan_from_args(
    ctx: &ToolContext,
    args: &ToolArgs,
) -> Result<PlannedClick, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let request = request_from_args(&profile.id, args)?;
    PlannedClick::new(profile, request, &storage_targets(ctx).await?)
}

fn request_from_args(profile_id: &str, args: &ToolArgs) -> Result<EnqueueBuildRequest, String> {
    let mode: PipelineActionMode = args
        .optional_as("mode")?
        .unwrap_or(PipelineActionMode::FullPipeline);
    Ok(EnqueueBuildRequest {
        source: args.optional_as("source")?,
        sequence_id: args.optional_str("sequenceId"),
        ..EnqueueBuildRequest::new(
            profile_id,
            mode,
            args.optional_as("overrides")?.unwrap_or_default(),
        )
    })
}

pub(super) async fn storage_targets(ctx: &ToolContext) -> Result<Vec<StorageTarget>, String> {
    let service = ctx.state().settings();
    Ok(run_blocking(move || service.load()).await?.storage_targets)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        BuildAction, BuildConfiguration, BuildSequence, BuildStep, ScheduleBuildOverrides,
    };
    use crate::storage;

    fn profile_with_steam(enabled: bool, preview_only: bool) -> BuildProfile {
        let mut profile = storage::create_blank_profile("Egg Smash", "D:\\Builds");
        profile.steam_config.enabled_in_pipeline = enabled;
        profile.steam_config.preview_only = preview_only;
        profile.steam_config.app_id = "480".to_string();
        profile.steam_config.set_live_branch = "beta".to_string();
        profile
    }

    fn click(
        profile: BuildProfile,
        mode: PipelineActionMode,
        overrides: ScheduleBuildOverrides,
    ) -> PlannedClick {
        let request = EnqueueBuildRequest::new(&profile.id, mode, overrides);
        PlannedClick::new(profile, request, &[]).expect("click")
    }

    #[test]
    fn local_runs_offer_a_grant_and_steam_uploads_never_do() {
        let local = click(
            profile_with_steam(false, false),
            PipelineActionMode::FullPipeline,
            ScheduleBuildOverrides::default(),
        );
        assert!(!local.publishes_to_steam());
        assert!(local.approval("Build".to_string()).grant.is_some());

        let upload = click(
            profile_with_steam(true, false),
            PipelineActionMode::FullPipeline,
            ScheduleBuildOverrides::default(),
        );
        assert!(upload.publishes_to_steam());
        let draft = upload.approval("Build".to_string());
        assert!(draft.grant.is_none());
        assert!(draft
            .details
            .iter()
            .any(|d| d.contains("AppID 480") && d.contains("beta")));

        let steam_only = click(
            profile_with_steam(false, false),
            PipelineActionMode::SteamOnly,
            ScheduleBuildOverrides::default(),
        );
        assert!(steam_only.publishes_to_steam());
    }

    #[test]
    fn overrides_decide_whether_the_run_publishes() {
        let preview = click(
            profile_with_steam(true, false),
            PipelineActionMode::FullPipeline,
            ScheduleBuildOverrides {
                steam_preview_only: Some(true),
                ..Default::default()
            },
        );
        assert!(!preview.publishes_to_steam());
        assert!(preview.runs[0].stages().contains(&"steam"));

        let forced_upload = click(
            profile_with_steam(true, true),
            PipelineActionMode::FullPipeline,
            ScheduleBuildOverrides {
                steam_preview_only: Some(false),
                ..Default::default()
            },
        );
        assert!(forced_upload.publishes_to_steam());
    }

    #[test]
    fn a_sequence_with_one_upload_asks_and_names_every_destination() {
        let mut profile = profile_with_steam(false, false);
        let upload = |configuration, branch: &str| BuildStep {
            action: BuildAction::BuildAndSteam,
            configuration: Some(configuration),
            steam_branch: Some(branch.to_string()),
            ..Default::default()
        };
        profile.run_config.sequences = vec![BuildSequence {
            id: "release".to_string(),
            name: "Lançamento".to_string(),
            steps: vec![
                upload(BuildConfiguration::Shipping, "default"),
                upload(BuildConfiguration::Development, "rebirth"),
            ],
        }];
        let args = ToolArgs::new(json!({ "sequenceId": "release" }).as_object().cloned());
        let request = request_from_args(&profile.id, &args).expect("request");
        let planned = PlannedClick::new(profile, request, &[]).expect("click");
        let draft = planned.approval(planned.label());
        assert!(draft.grant.is_none());
        assert_eq!(draft.title, "a sequência \"Lançamento\" de \"Egg Smash\"");
        assert!(draft.details.iter().any(|d| d.starts_with("1.") && d.contains("todos os jogadores")));
        assert!(draft.details.iter().any(|d| d.starts_with("2.") && d.contains("rebirth")));
    }

    #[test]
    fn mode_values_match_the_serialized_enum() {
        for value in MODE_VALUES {
            let parsed: Result<PipelineActionMode, _> = serde_json::from_value(json!(value));
            assert!(parsed.is_ok(), "{value}");
        }
    }
}

use super::super::args::ToolArgs;
use super::super::policy::ApprovalGrant;
use super::super::registry::{ApprovalDraft, ToolContext};
use super::load_profile;
use crate::models::{BuildProfile, PipelineActionMode, ScheduleBuildOverrides};
use crate::plan::PipelinePlan;
use crate::queue_dispatcher::apply_schedule_overrides;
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
            "configuration": { "type": "string", "enum": ["Development", "DebugGame", "Test", "Shipping"] },
            "cleanBuild": { "type": "boolean" },
            "createZip": { "type": "boolean" },
            "steamLiveBranch": { "type": "string" },
            "steamPreviewOnly": { "type": "boolean" }
        },
        "additionalProperties": false
    })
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
    }
}

/// A run as it would execute: the profile with the one-off overrides applied and the stages it covers.
pub(super) struct PlannedRun {
    pub(super) profile: BuildProfile,
    pub(super) mode: PipelineActionMode,
    pub(super) overrides: ScheduleBuildOverrides,
    pub(super) plan: PipelinePlan,
}

impl PlannedRun {
    pub(super) fn new(
        mut profile: BuildProfile,
        mode: PipelineActionMode,
        overrides: ScheduleBuildOverrides,
    ) -> Self {
        apply_schedule_overrides(&mut profile, &overrides);
        let plan = PipelinePlan::for_mode(&mode, &profile);
        Self {
            profile,
            mode,
            overrides,
            plan,
        }
    }

    pub(super) fn publishes_to_steam(&self) -> bool {
        self.plan.run_steam && !self.profile.steam_config.preview_only
    }

    pub(super) fn stages(&self) -> Vec<&'static str> {
        [
            (self.plan.run_git, "git"),
            (self.plan.run_unreal, "unreal"),
            (self.plan.run_zip, "zip"),
            (self.plan.run_steam, "steam"),
        ]
        .into_iter()
        .filter_map(|(enabled, stage)| enabled.then_some(stage))
        .collect()
    }

    /// Local runs offer a per-profile "always allow"; Steam uploads always ask.
    pub(super) fn approval(&self, title: String) -> ApprovalDraft {
        let profile = &self.profile;
        let mut details = vec![
            format!("Modo: {}", mode_label(&self.mode)),
            format!("Projeto: {}", profile.uproject_path),
            format!(
                "Build: {} · {}",
                profile.unreal_config.platform,
                profile.unreal_config.configuration.as_str()
            ),
        ];
        if let Some(branch) = self
            .overrides
            .branch
            .as_deref()
            .filter(|b| !b.trim().is_empty())
        {
            details.push(format!("Branch Git: {branch}"));
        }
        if self.plan.run_steam {
            details.push(steam_line(self));
        }
        let (summary, grant) = if self.publishes_to_steam() {
            (
                "Esta execução envia a build para a Steam.".to_string(),
                None,
            )
        } else {
            (
                "Execução local, sem publicar nada.".to_string(),
                Some(ApprovalGrant::LocalRuns {
                    profile_id: profile.id.clone(),
                    profile_name: profile.name.clone(),
                }),
            )
        };
        ApprovalDraft {
            title,
            summary,
            details,
            grant,
        }
    }

    pub(super) fn summary(&self) -> Value {
        json!({
            "profileId": self.profile.id,
            "profileName": self.profile.name,
            "mode": self.mode,
            "stages": self.stages(),
            "publishesToSteam": self.publishes_to_steam(),
        })
    }
}

fn steam_line(run: &PlannedRun) -> String {
    let steam = &run.profile.steam_config;
    let depots: Vec<&str> = steam
        .depots
        .iter()
        .filter(|d| d.enabled)
        .map(|d| d.depot_id.as_str())
        .collect();
    let branch = if steam.set_live_branch.trim().is_empty() {
        "nenhuma (sem setlive)".to_string()
    } else {
        steam.set_live_branch.trim().to_string()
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
) -> Result<PlannedRun, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let mode: PipelineActionMode = args
        .optional_as("mode")?
        .unwrap_or(PipelineActionMode::FullPipeline);
    let overrides: ScheduleBuildOverrides = args.optional_as("overrides")?.unwrap_or_default();
    Ok(PlannedRun::new(profile, mode, overrides))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage;

    fn profile_with_steam(enabled: bool, preview_only: bool) -> BuildProfile {
        let mut profile = storage::create_blank_profile("Egg Smash", "D:\\Builds");
        profile.steam_config.enabled_in_pipeline = enabled;
        profile.steam_config.preview_only = preview_only;
        profile.steam_config.app_id = "480".to_string();
        profile.steam_config.set_live_branch = "beta".to_string();
        profile
    }

    #[test]
    fn local_runs_offer_a_grant_and_steam_uploads_never_do() {
        let local = PlannedRun::new(
            profile_with_steam(false, false),
            PipelineActionMode::FullPipeline,
            ScheduleBuildOverrides::default(),
        );
        assert!(!local.publishes_to_steam());
        assert!(local.approval("Build".to_string()).grant.is_some());

        let upload = PlannedRun::new(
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

        let steam_only = PlannedRun::new(
            profile_with_steam(false, false),
            PipelineActionMode::SteamOnly,
            ScheduleBuildOverrides::default(),
        );
        assert!(steam_only.publishes_to_steam());
    }

    #[test]
    fn overrides_decide_whether_the_run_publishes() {
        let preview = PlannedRun::new(
            profile_with_steam(true, false),
            PipelineActionMode::FullPipeline,
            ScheduleBuildOverrides {
                steam_preview_only: Some(true),
                ..Default::default()
            },
        );
        assert!(!preview.publishes_to_steam());
        assert!(preview.stages().contains(&"steam"));

        let forced_upload = PlannedRun::new(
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
    fn mode_values_match_the_serialized_enum() {
        for value in MODE_VALUES {
            let parsed: Result<PipelineActionMode, _> = serde_json::from_value(json!(value));
            assert!(parsed.is_ok(), "{value}");
        }
    }
}

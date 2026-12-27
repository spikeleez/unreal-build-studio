use crate::models::{
    BuildAction, BuildConfiguration, BuildHistoryEntry, BuildProfile, BuildSequence, BuildSource, BuildStatus,
    BuildStep, EnqueueBuildRequest, PipelineActionMode, ProjectRunConfig, ScheduleBuildOverrides,
};
use crate::output_mgr::add_platform_to_names;
use uuid::Uuid;

/// A step with everything the project decides already filled in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedStep {
    pub action: BuildAction,
    pub platform: String,
    pub configuration: BuildConfiguration,
    pub steam_branch: String,
    pub steam_depot_ids: Vec<String>,
    pub source: Option<BuildSource>,
}

impl ResolvedStep {
    pub fn new(profile: &BuildProfile, step: &BuildStep) -> Self {
        let platform = match step.platform.trim() {
            "" => profile.unreal_config.platform.clone(),
            platform => platform.to_string(),
        };
        let configuration = step
            .configuration
            .clone()
            .unwrap_or_else(|| project_configuration(profile, step.action));
        let steam_branch = step
            .steam_branch
            .clone()
            .unwrap_or_else(|| profile.steam_config.set_live_branch.clone());
        Self {
            action: step.action,
            platform,
            configuration,
            steam_branch: steam_branch.trim().to_string(),
            steam_depot_ids: step.steam_depot_ids.clone(),
            source: step.source.clone(),
        }
    }

    /// Short name for error messages, e.g. `Shipping · Windows`.
    pub fn label(&self) -> String {
        format!("{} · {}", self.configuration.as_str(), platform_label(&self.platform))
    }

    fn builds_same_package(&self, other: &Self) -> bool {
        self.platform == other.platform && self.configuration == other.configuration
    }

    fn validate(&self, profile: &BuildProfile) -> Result<(), String> {
        if !self.action.uploads() {
            return Ok(());
        }
        if self.platform == "Android" {
            return Err(format!("{}: Android não é enviado para a Steam.", self.label()));
        }
        if profile.steam_config.app_id.trim().is_empty() {
            return Err("Configure o App ID da Steam deste projeto antes de enviar.".to_string());
        }
        let missing_depot = self
            .steam_depot_ids
            .iter()
            .any(|id| !profile.steam_config.depots.iter().any(|depot| &depot.id == id));
        if missing_depot {
            return Err(format!(
                "{}: um dos depots escolhidos não existe mais neste projeto.",
                self.label()
            ));
        }
        Ok(())
    }

    fn into_request(self, profile_id: &str, shared: &ScheduleBuildOverrides) -> EnqueueBuildRequest {
        let uploads = self.action.uploads();
        let mode = match self.action {
            BuildAction::Build => PipelineActionMode::UnrealOnly,
            BuildAction::BuildAndSteam => PipelineActionMode::FullPipeline,
            BuildAction::SteamOnly => PipelineActionMode::SteamOnly,
        };
        let overrides = ScheduleBuildOverrides {
            platform: Some(self.platform),
            configuration: Some(self.configuration),
            steam_upload: self.action.builds().then_some(uploads),
            steam_live_branch: uploads.then_some(self.steam_branch),
            steam_depot_ids: (uploads && !self.steam_depot_ids.is_empty())
                .then_some(self.steam_depot_ids),
            ..shared.clone()
        };
        EnqueueBuildRequest {
            profile_id: profile_id.to_string(),
            mode,
            overrides,
            source: self.source.filter(|_| !self.action.builds()),
            sequence_id: None,
        }
    }
}

pub fn platform_label(platform: &str) -> &str {
    if platform == "Win64" { "Windows" } else { platform }
}

/// Steam receives Shipping when the project builds it. Other actions take the project's first configuration.
fn project_configuration(profile: &BuildProfile, action: BuildAction) -> BuildConfiguration {
    let mut configurations = profile.unreal_config.effective_configurations();
    if action.uploads() && configurations.contains(&BuildConfiguration::Shipping) {
        return BuildConfiguration::Shipping;
    }
    configurations.remove(0)
}

/// Turns the steps of one click into runs. `shared` carries the choices common to all of them (branch, pull, zip).
///
/// A package needed twice, such as the same Shipping build for two Steam branches, is built only once.
pub fn requests_for_steps(
    profile: &BuildProfile,
    steps: &[BuildStep],
    shared: &ScheduleBuildOverrides,
) -> Result<Vec<EnqueueBuildRequest>, String> {
    if steps.is_empty() {
        return Err("Nenhuma build escolhida para rodar.".to_string());
    }
    let mut planned: Vec<ResolvedStep> = Vec::with_capacity(steps.len());
    for step in steps {
        let mut resolved = ResolvedStep::new(profile, step);
        resolved.validate(profile)?;
        let already_built = planned
            .iter()
            .any(|p| p.action.builds() && p.builds_same_package(&resolved));
        if already_built && resolved.action == BuildAction::Build {
            continue;
        }
        if already_built && (resolved.action.builds() || resolved.source.is_none()) {
            resolved.action = BuildAction::SteamOnly;
            resolved.source = Some(BuildSource::Batch);
        }
        planned.push(resolved);
    }
    Ok(planned
        .into_iter()
        .map(|step| step.into_request(&profile.id, shared))
        .collect())
}

/// Request that runs a history entry again. A build that failed after Unreal finished is not compiled again:
/// its package goes on from the stage that stopped it.
pub fn retry_request(entry: &BuildHistoryEntry, is_package_available: bool) -> EnqueueBuildRequest {
    let mut request = entry
        .request
        .clone()
        .unwrap_or_else(|| request_before_records(entry));
    let compiles = matches!(
        request.mode,
        PipelineActionMode::FullPipeline | PipelineActionMode::UnrealOnly
    );
    if compiles {
        request.source = (is_package_available && entry.status != BuildStatus::Success)
            .then(|| package_of(entry));
    } else if matches!(request.source, None | Some(BuildSource::Batch)) {
        request.source = entry.source_entry_id.is_some().then(|| package_of(entry));
    }
    request
}

/// The package a history entry made or, when it did not compile, the one it worked with.
fn package_of(entry: &BuildHistoryEntry) -> BuildSource {
    BuildSource::History {
        entry_id: package_id_of(entry).to_string(),
    }
}

pub fn package_id_of(entry: &BuildHistoryEntry) -> &str {
    entry.source_entry_id.as_deref().unwrap_or(&entry.id)
}

/// Entries written before the request was recorded only tell what was built.
fn request_before_records(entry: &BuildHistoryEntry) -> EnqueueBuildRequest {
    let mode = if entry.is_steam_only() {
        PipelineActionMode::SteamOnly
    } else {
        PipelineActionMode::FullPipeline
    };
    let overrides = ScheduleBuildOverrides {
        platform: Some(entry.platform.clone()),
        configuration: BuildConfiguration::from_name(&entry.configuration),
        ..Default::default()
    };
    EnqueueBuildRequest::new(&entry.profile_id, mode, overrides)
}

pub fn find_sequence<'a>(profile: &'a BuildProfile, sequence_id: &str) -> Result<&'a BuildSequence, String> {
    profile
        .run_config
        .sequences
        .iter()
        .find(|sequence| sequence.id == sequence_id)
        .ok_or_else(|| format!("A sequência escolhida não existe mais no projeto \"{}\".", profile.name))
}

/// Profiles that built several configurations at once keep that click as a saved sequence.
pub fn seed_run_config(profile: &mut BuildProfile) {
    let configurations = profile.unreal_config.effective_configurations();
    if configurations.len() < 2 || !profile.run_config.sequences.is_empty() {
        return;
    }
    let uploads = profile.steam_config.enabled_in_pipeline && !profile.steam_config.app_id.trim().is_empty();
    let steam_configuration = project_configuration(profile, BuildAction::BuildAndSteam);
    let name = configurations
        .iter()
        .map(BuildConfiguration::as_str)
        .collect::<Vec<_>>()
        .join(" + ");
    let steps = configurations
        .into_iter()
        .map(|configuration| BuildStep {
            id: Uuid::new_v4().to_string(),
            action: if uploads && configuration == steam_configuration {
                BuildAction::BuildAndSteam
            } else {
                BuildAction::Build
            },
            configuration: Some(configuration),
            ..Default::default()
        })
        .collect();
    profile.run_config = ProjectRunConfig {
        sequences: vec![BuildSequence {
            id: Uuid::new_v4().to_string(),
            name,
            steps,
        }],
        ..profile.run_config.clone()
    };
}

/// Every configuration and platform the project's buttons and sequences build, plus the ones in `requests`.
/// More than one of a kind means folders and archives need it in their names.
pub fn package_kinds(
    profile: &BuildProfile,
    requests: &[EnqueueBuildRequest],
) -> (Vec<BuildConfiguration>, Vec<String>) {
    let mut configurations = profile.unreal_config.effective_configurations();
    let mut platforms = vec![profile.unreal_config.platform.clone()];
    let run_config = &profile.run_config;
    let saved = [&run_config.build, &run_config.build_and_steam]
        .into_iter()
        .flatten()
        .chain(run_config.sequences.iter().flat_map(|sequence| &sequence.steps))
        .filter(|step| step.action.builds())
        .map(|step| ResolvedStep::new(profile, step))
        .map(|step| (Some(step.configuration), Some(step.platform)));
    let requested = requests
        .iter()
        .map(|request| (request.overrides.configuration.clone(), request.overrides.platform.clone()));
    for (configuration, platform) in saved.chain(requested) {
        configurations.extend(configuration.filter(|c| !configurations.contains(c)));
        platforms.extend(platform.filter(|p| !platforms.contains(p)));
    }
    (configurations, platforms)
}

/// Puts the configuration and the platform in the folder and archive names when the project builds several of them.
pub fn separate_package_names(
    profile: &mut BuildProfile,
    (mut configurations, mut platforms): (Vec<BuildConfiguration>, Vec<String>),
) {
    let current = &profile.unreal_config;
    if !configurations.contains(&current.configuration) {
        configurations.push(current.configuration.clone());
    }
    if !platforms.contains(&current.platform) {
        platforms.push(current.platform.clone());
    }
    profile.unreal_config.configurations = configurations;
    if platforms.len() > 1 {
        add_platform_to_names(&mut profile.output_config);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{SteamDepotConfig, UNREAL_STAGE};
    use crate::storage::create_blank_profile;

    fn steam_profile() -> BuildProfile {
        let mut profile = create_blank_profile("Egg Smash", "D:\\Builds");
        profile.unreal_config.platform = "Win64".to_string();
        profile.unreal_config.configuration = BuildConfiguration::Development;
        profile.steam_config.app_id = "4601710".to_string();
        profile.steam_config.set_live_branch = "rebirth".to_string();
        profile
    }

    fn step(action: BuildAction, configuration: BuildConfiguration, branch: &str) -> BuildStep {
        BuildStep {
            action,
            configuration: Some(configuration),
            steam_branch: Some(branch.to_string()),
            ..Default::default()
        }
    }

    fn failed_entry(profile: &BuildProfile, stages: &[&str], request: Option<EnqueueBuildRequest>) -> BuildHistoryEntry {
        let mut entry: BuildHistoryEntry = serde_json::from_value(serde_json::json!({
            "id": "run-1", "profileId": profile.id, "profileName": "", "projectName": "",
            "startedAt": "", "finishedAt": "", "durationSecs": 1.0, "author": "", "gitBranch": "",
            "gitCommit": "", "gitCommitSubject": "", "version": "", "buildNumber": 1,
            "engineVersion": "", "platform": "Win64", "configuration": "Shipping",
            "outputPath": "D:\\Builds\\a", "zipPath": null, "outputSizeBytes": 0,
            "steamUploaded": false, "steamAppId": null, "steamBuildId": null, "steamBranch": null,
            "steamPreview": false, "stagesExecuted": stages, "status": "failed",
            "errorMessage": null, "logFilePath": ""
        }))
        .unwrap();
        entry.request = request;
        entry
    }

    #[test]
    fn retrying_an_upload_reuses_what_was_built() {
        let profile = steam_profile();
        let request = plan(
            &profile,
            &[step(BuildAction::BuildAndSteam, BuildConfiguration::Shipping, "default")],
        )
        .remove(0);

        let after_unreal = failed_entry(&profile, &[UNREAL_STAGE], Some(request.clone()));
        let retry = retry_request(&after_unreal, true);
        assert_eq!(retry.mode, PipelineActionMode::FullPipeline);
        assert_eq!(retry.source, Some(BuildSource::History { entry_id: "run-1".to_string() }));
        assert_eq!(retry.overrides.steam_live_branch.as_deref(), Some("default"));

        let mut failed_again = failed_entry(&profile, &["Google Drive"], Some(retry.clone()));
        failed_again.id = "run-2".to_string();
        failed_again.source_entry_id = Some("run-1".to_string());
        assert_eq!(retry_request(&failed_again, true), retry);
        assert_eq!(retry_request(&failed_again, false), request);

        assert_eq!(retry_request(&after_unreal, false), request);

        let mut finished = after_unreal;
        finished.status = BuildStatus::Success;
        assert_eq!(retry_request(&finished, true), request);
    }

    #[test]
    fn retrying_a_plain_build_never_uploads() {
        let profile = steam_profile();
        let request =
            plan(&profile, &[step(BuildAction::Build, BuildConfiguration::Development, "")]).remove(0);
        let entry = failed_entry(&profile, &[UNREAL_STAGE], Some(request.clone()));
        let retry = retry_request(&entry, true);
        assert_eq!(retry.mode, PipelineActionMode::UnrealOnly);
        assert_eq!(retry.overrides, request.overrides);
        assert_eq!(retry.source, Some(BuildSource::History { entry_id: "run-1".to_string() }));
    }

    #[test]
    fn retrying_a_failed_upload_sends_the_same_package() {
        let profile = steam_profile();
        let mut request = EnqueueBuildRequest::new(
            &profile.id,
            PipelineActionMode::SteamOnly,
            ScheduleBuildOverrides::default(),
        );
        request.source = Some(BuildSource::Batch);
        let mut entry = failed_entry(&profile, &["SteamOnly"], Some(request));
        entry.source_entry_id = Some("built-before".to_string());
        assert_eq!(
            retry_request(&entry, false).source,
            Some(BuildSource::History { entry_id: "built-before".to_string() })
        );
    }

    #[test]
    fn entries_without_a_recorded_request_build_the_same_configuration() {
        let mut profile = steam_profile();
        profile.steam_config.enabled_in_pipeline = false;
        let retry = retry_request(&failed_entry(&profile, &["Git Sync"], None), false);
        assert_eq!(retry.mode, PipelineActionMode::FullPipeline);
        assert_eq!(retry.overrides.configuration, Some(BuildConfiguration::Shipping));
        assert_eq!(retry.overrides.platform.as_deref(), Some("Win64"));
    }

    fn plan(profile: &BuildProfile, steps: &[BuildStep]) -> Vec<EnqueueBuildRequest> {
        requests_for_steps(profile, steps, &ScheduleBuildOverrides::default()).unwrap()
    }

    #[test]
    fn each_build_goes_to_its_own_steam_branch() {
        let requests = plan(
            &steam_profile(),
            &[
                step(BuildAction::BuildAndSteam, BuildConfiguration::Shipping, "default"),
                step(BuildAction::BuildAndSteam, BuildConfiguration::Development, "rebirth"),
            ],
        );

        let summary: Vec<_> = requests
            .iter()
            .map(|r| {
                (
                    r.mode.clone(),
                    r.overrides.configuration.clone().unwrap(),
                    r.overrides.steam_live_branch.clone().unwrap(),
                    r.overrides.steam_upload,
                )
            })
            .collect();
        assert_eq!(
            summary,
            vec![
                (
                    PipelineActionMode::FullPipeline,
                    BuildConfiguration::Shipping,
                    "default".to_string(),
                    Some(true)
                ),
                (
                    PipelineActionMode::FullPipeline,
                    BuildConfiguration::Development,
                    "rebirth".to_string(),
                    Some(true)
                ),
            ]
        );
    }

    #[test]
    fn a_package_for_two_branches_is_built_once() {
        let requests = plan(
            &steam_profile(),
            &[
                step(BuildAction::BuildAndSteam, BuildConfiguration::Shipping, "default"),
                step(BuildAction::BuildAndSteam, BuildConfiguration::Shipping, "beta"),
                step(BuildAction::Build, BuildConfiguration::Shipping, ""),
            ],
        );

        assert_eq!(requests.len(), 2);
        assert_eq!(requests[1].mode, PipelineActionMode::SteamOnly);
        assert_eq!(requests[1].source, Some(BuildSource::Batch));
        assert_eq!(requests[1].overrides.steam_live_branch.as_deref(), Some("beta"));
        assert_eq!(requests[1].overrides.steam_upload, None);
    }

    #[test]
    fn an_upload_keeps_the_package_chosen_by_hand() {
        let chosen = BuildSource::History { entry_id: "old".to_string() };
        let mut upload = step(BuildAction::SteamOnly, BuildConfiguration::Shipping, "beta");
        upload.source = Some(chosen.clone());
        let requests = plan(
            &steam_profile(),
            &[step(BuildAction::Build, BuildConfiguration::Shipping, ""), upload],
        );
        assert_eq!(requests[1].source, Some(chosen));
    }

    #[test]
    fn unset_choices_follow_the_project() {
        let mut profile = steam_profile();
        let build = ResolvedStep::new(&profile, &BuildStep::default());
        assert_eq!(build.platform, "Win64");
        assert_eq!(build.configuration, BuildConfiguration::Development);

        profile.unreal_config.configurations =
            vec![BuildConfiguration::Development, BuildConfiguration::Shipping];
        let upload = ResolvedStep::new(
            &profile,
            &BuildStep { action: BuildAction::BuildAndSteam, ..Default::default() },
        );
        assert_eq!(upload.configuration, BuildConfiguration::Shipping);
        assert_eq!(upload.steam_branch, "rebirth");
        assert_eq!(upload.label(), "Shipping · Windows");
    }

    #[test]
    fn a_build_never_reaches_steam() {
        let requests = plan(
            &steam_profile(),
            &[step(BuildAction::Build, BuildConfiguration::Shipping, "default")],
        );
        assert_eq!(requests[0].mode, PipelineActionMode::UnrealOnly);
        assert_eq!(requests[0].overrides.steam_upload, Some(false));
        assert_eq!(requests[0].overrides.steam_live_branch, None);
    }

    #[test]
    fn shared_choices_reach_every_build() {
        let shared = ScheduleBuildOverrides {
            branch: Some("release".to_string()),
            git_pull: Some(true),
            ..Default::default()
        };
        let requests = requests_for_steps(
            &steam_profile(),
            &[
                step(BuildAction::Build, BuildConfiguration::Shipping, ""),
                step(BuildAction::Build, BuildConfiguration::Development, ""),
            ],
            &shared,
        )
        .unwrap();
        assert!(requests
            .iter()
            .all(|r| r.overrides.branch.as_deref() == Some("release") && r.overrides.git_pull == Some(true)));
    }

    #[test]
    fn impossible_uploads_are_refused_before_anything_runs() {
        let shared = ScheduleBuildOverrides::default();
        let mut profile = steam_profile();
        assert!(requests_for_steps(&profile, &[], &shared).is_err());

        let mut android = step(BuildAction::BuildAndSteam, BuildConfiguration::Shipping, "beta");
        android.platform = "Android".to_string();
        assert!(requests_for_steps(&profile, &[android], &shared).unwrap_err().contains("Android"));

        let mut upload = step(BuildAction::SteamOnly, BuildConfiguration::Shipping, "beta");
        upload.steam_depot_ids = vec!["removed".to_string()];
        assert!(requests_for_steps(&profile, &[upload.clone()], &shared).unwrap_err().contains("depots"));

        profile.steam_config.depots.push(SteamDepotConfig {
            id: "removed".to_string(),
            enabled: false,
            label: "Demo".to_string(),
            depot_id: "4601712".to_string(),
            source_target: "client".to_string(),
            content_root_override: String::new(),
            file_mappings: Vec::new(),
            file_exclusions: Vec::new(),
            install_script: String::new(),
            file_properties: Vec::new(),
        });
        assert_eq!(
            plan(&profile, &[upload.clone()])[0].overrides.steam_depot_ids,
            Some(vec!["removed".to_string()])
        );

        profile.steam_config.app_id.clear();
        assert!(requests_for_steps(&profile, &[upload], &shared).unwrap_err().contains("App ID"));
    }

    #[test]
    fn multi_configuration_profiles_become_a_sequence_once() {
        let mut profile = steam_profile();
        profile.steam_config.enabled_in_pipeline = true;
        profile.unreal_config.configurations =
            vec![BuildConfiguration::Development, BuildConfiguration::Shipping];
        seed_run_config(&mut profile);
        seed_run_config(&mut profile);

        assert_eq!(profile.run_config.sequences.len(), 1);
        let sequence = &profile.run_config.sequences[0];
        assert_eq!(sequence.name, "Development + Shipping");
        let actions: Vec<_> = sequence.steps.iter().map(|s| s.action).collect();
        assert_eq!(actions, vec![BuildAction::Build, BuildAction::BuildAndSteam]);
        assert!(find_sequence(&profile, &sequence.id).is_ok());
        assert!(find_sequence(&profile, "gone").is_err());

        let mut single = steam_profile();
        seed_run_config(&mut single);
        assert!(single.run_config.sequences.is_empty());
    }

    #[test]
    fn package_kinds_cover_every_button_and_sequence() {
        let mut profile = steam_profile();
        assert_eq!(
            package_kinds(&profile, &[]),
            (vec![BuildConfiguration::Development], vec!["Win64".to_string()])
        );

        profile.run_config.build_and_steam =
            Some(step(BuildAction::BuildAndSteam, BuildConfiguration::Shipping, "beta"));
        let mut linux = step(BuildAction::Build, BuildConfiguration::Test, "");
        linux.platform = "Linux".to_string();
        let requests = plan(&profile, &[linux]);
        assert_eq!(
            package_kinds(&profile, &requests),
            (
                vec![BuildConfiguration::Development, BuildConfiguration::Shipping, BuildConfiguration::Test],
                vec!["Win64".to_string(), "Linux".to_string()]
            )
        );
    }
}

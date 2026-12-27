use crate::build_sequences::separate_package_names;
use crate::models::{BuildConfiguration, BuildHistoryEntry, BuildProfile, KnownBuild, VersionChoice};
use crate::pipeline::PipelineRun;
use crate::queue_dispatcher::pin_batch_version;
use crate::runner::LogSink;
use crate::version_history::{describe_build, VersionHistory, VersionRequest, VersionReservation};
use crate::versioning::format_version;
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, Emitter};

/// The version a run builds with, reserved for it.
pub struct RunVersion {
    reservation: VersionReservation,
    /// The same version, configuration and platform exist and were asked for again on purpose.
    pub replaces_build: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct VersionConflictEvent<'a> {
    run_id: &'a str,
    profile_id: &'a str,
    profile_name: &'a str,
    version: String,
    build: KnownBuild,
}

/// Decides the version of a run that compiles the project and leaves it in the run's profile.
pub fn reserve_run_version(
    data_dir: &Path,
    run_id: &str,
    run: &mut PipelineRun,
    sink: &LogSink,
) -> Result<RunVersion, String> {
    let choice = run.overrides.version.clone().unwrap_or_default();
    let pinned = run.batch.as_ref().and_then(|batch| batch.version.as_ref());
    let reservation = VersionHistory::new(data_dir.to_path_buf()).reserve(
        &VersionRequest {
            run_id,
            profile: &run.profile,
            settings: &run.settings,
            choice: &choice,
            pinned,
        },
        &|level, message| sink.emit("version", level, message),
    )?;
    let is_pinned = pinned.is_some();

    let profile = &mut run.profile;
    reservation.version.apply_to(&mut profile.version_config);
    separate_from_existing(profile, &reservation.existing);

    let unreal = &profile.unreal_config;
    let replaced = reservation
        .existing_package(unreal.configuration.as_str(), &unreal.platform)
        .filter(|_| choice != VersionChoice::Next);
    let version = format_version(&profile.version_config);
    let (level, message) = match replaced {
        Some(build) => (
            "warn",
            format!("A versão {version} já tem {}. Esta build toma o lugar dela.", describe_build(build)),
        ),
        None => ("info", version_origin(&version, &choice, is_pinned, &reservation)),
    };
    sink.emit("version", level, &message);
    Ok(RunVersion { replaces_build: replaced.is_some(), reservation })
}

/// Tells the team and the rest of the click how the run ended.
pub fn settle_run_version(
    app: &AppHandle,
    data_dir: &Path,
    run: &PipelineRun,
    version: &RunVersion,
    entry: &BuildHistoryEntry,
    sink: &LogSink,
) {
    let has_build = entry.has_packaged_build();
    if let Some(batch) = run.batch.as_ref().filter(|_| has_build) {
        pin_batch_version(app, batch, &version.reservation.version);
    }
    let settled = VersionHistory::new(data_dir.to_path_buf()).settle(
        &version.reservation,
        &run.profile,
        &run.settings,
        entry,
    );
    match settled {
        Ok(None) => {}
        Ok(Some(build)) => {
            sink.emit(
                "version",
                "warn",
                &format!(
                    "A versão {} também existe em outro PC: {}. Avise a equipe ou gere esta build de novo com a próxima versão.",
                    entry.version,
                    describe_build(&build)
                ),
            );
            let _ = app.emit(
                "version-conflict",
                VersionConflictEvent {
                    run_id: &entry.id,
                    profile_id: &run.profile.id,
                    profile_name: &run.profile.name,
                    version: entry.version.clone(),
                    build,
                },
            );
        }
        Err(error) if has_build => sink.emit(
            "version",
            "warn",
            &format!("A versão {} ainda não foi registrada no Google Drive. Isso acontece na próxima build. ({error})", entry.version),
        ),
        Err(_) => {}
    }
}

/// Another configuration or platform of a version never lands on the files of the first one.
fn separate_from_existing(profile: &mut BuildProfile, existing: &[KnownBuild]) {
    let mut configurations = profile.unreal_config.configurations.clone();
    let mut platforms: Vec<String> = Vec::new();
    for build in existing {
        let configuration = build.configuration.as_deref().and_then(BuildConfiguration::from_name);
        configurations.extend(configuration.filter(|c| !configurations.contains(c)));
        platforms.extend(build.platform.clone().filter(|p| !platforms.contains(p)));
    }
    separate_package_names(profile, (configurations, platforms));
}

fn version_origin(
    version: &str,
    choice: &VersionChoice,
    is_pinned: bool,
    reservation: &VersionReservation,
) -> String {
    if is_pinned {
        return format!("Versão {version}, a mesma das outras builds deste clique.");
    }
    if *choice == VersionChoice::Next {
        return match &reservation.previous {
            Some(last) => {
                format!("Versão {version}. A última build conhecida é a {} ({}).", last.version, describe_build(last))
            }
            None => format!("Versão {version}, a primeira deste projeto."),
        };
    }
    let existing: Vec<String> = reservation.existing.iter().map(describe_build).collect();
    if existing.is_empty() {
        format!("Versão {version}, escolhida para esta build.")
    } else {
        format!("Versão {version} de novo. Já existe em {}.", existing.join("; "))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::KnownBuildSource;
    use crate::storage::create_blank_profile;
    use crate::versioning::VersionNumber;

    fn build(configuration: Option<&str>, platform: &str) -> KnownBuild {
        KnownBuild {
            number: VersionNumber { major: 0, minor: 1, patch: 0, build: 22 },
            version: "0.1.0.22-dev".to_string(),
            stage: None,
            configuration: configuration.map(str::to_string),
            platform: Some(platform.to_string()),
            source: KnownBuildSource::Cloud,
            in_progress: false,
            author: "Ana".to_string(),
            built_at: String::new(),
            run_id: None,
        }
    }

    #[test]
    fn another_configuration_of_a_version_gets_its_own_names() {
        let mut profile = create_blank_profile("Egg Smash", "D:\\Builds");
        profile.unreal_config.configuration = BuildConfiguration::Development;
        profile.unreal_config.configurations = vec![BuildConfiguration::Development];

        separate_from_existing(&mut profile, &[build(Some("Development"), "Win64"), build(None, "Win64")]);
        assert!(!profile.unreal_config.is_multi_configuration());

        separate_from_existing(&mut profile, &[build(Some("Shipping"), "Win64")]);
        assert!(profile.unreal_config.is_multi_configuration());
        assert_eq!(profile.unreal_config.configuration, BuildConfiguration::Development);
        assert!(!profile.output_config.folder_name_pattern.contains("{Platform}"));

        separate_from_existing(&mut profile, &[build(Some("Shipping"), "Linux")]);
        assert!(profile.output_config.folder_name_pattern.contains("{Platform}"));
    }
}

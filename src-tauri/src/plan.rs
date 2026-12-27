use crate::build_packages::PackageDeliveries;
use crate::cloud_storage;
use crate::models::{BuildProfile, BuildSource, PipelineActionMode};

/// Whether the run works with a build made earlier. A build mode with a package does not compile it again,
/// it only delivers it: zip, copies, cloud and Steam.
pub fn uses_finished_build(mode: &PipelineActionMode, source: Option<&BuildSource>) -> bool {
    match mode {
        PipelineActionMode::SteamOnly | PipelineActionMode::ZipOnly => true,
        PipelineActionMode::FullPipeline | PipelineActionMode::UnrealOnly => source.is_some(),
        _ => false,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PipelinePlan {
    pub run_git: bool,
    pub run_unreal: bool,
    pub run_zip: bool,
    pub run_copy: bool,
    pub run_cloud_upload: bool,
    pub run_steam: bool,
}

impl PipelinePlan {
    pub fn for_mode(mode: &PipelineActionMode, profile: &BuildProfile) -> Self {
        let full = *mode == PipelineActionMode::FullPipeline;
        let run_git = match mode {
            PipelineActionMode::FullPipeline | PipelineActionMode::UnrealOnly => {
                profile.git_config.enabled_in_pipeline
            }
            PipelineActionMode::GitOnly => true,
            _ => false,
        };
        let run_unreal = match mode {
            PipelineActionMode::FullPipeline => profile.unreal_config.enabled_in_pipeline,
            PipelineActionMode::UnrealOnly => true,
            _ => false,
        };
        let run_zip = ((full || *mode == PipelineActionMode::UnrealOnly)
            && profile.output_config.create_zip
            && run_unreal)
            || *mode == PipelineActionMode::ZipOnly;
        let run_copy = (full || *mode == PipelineActionMode::UnrealOnly)
            && run_unreal
            && !profile.output_config.storage_target_ids.is_empty();
        let run_cloud_upload = (full || *mode == PipelineActionMode::UnrealOnly)
            && run_unreal
            && cloud_storage::is_cloud_upload_configured(profile);
        let run_steam = match mode {
            PipelineActionMode::FullPipeline => profile.steam_config.enabled_in_pipeline,
            PipelineActionMode::SteamOnly => true,
            _ => false,
        };
        Self {
            run_git,
            run_unreal,
            run_zip,
            run_copy,
            run_cloud_upload,
            run_steam,
        }
    }

    pub fn for_run(mode: &PipelineActionMode, profile: &BuildProfile, source: Option<&BuildSource>) -> Self {
        let plan = Self::for_mode(mode, profile);
        if uses_finished_build(mode, source) {
            plan.without_build()
        } else {
            plan
        }
    }

    pub fn without_build(self) -> Self {
        Self {
            run_git: false,
            run_unreal: false,
            ..self
        }
    }

    /// Leaves out what an earlier run already did with the package. The file sent to the cloud is its .zip.
    pub fn without_finished(self, done: &PackageDeliveries) -> Self {
        Self {
            run_zip: self.run_zip && done.zip_path.is_none() && done.cloud_uploads.is_empty(),
            run_copy: self.run_copy && done.copies.is_empty(),
            run_cloud_upload: self.run_cloud_upload && done.cloud_uploads.is_empty(),
            ..self
        }
    }

    pub fn total_stages(&self) -> usize {
        [
            self.run_git,
            self.run_unreal,
            self.run_zip,
            self.run_copy,
            self.run_cloud_upload,
            self.run_steam,
        ]
        .iter()
        .filter(|&&b| b)
        .count()
        .max(1)
    }

    pub fn needs_project(&self) -> bool {
        self.run_git
            || self.run_unreal
            || self.run_zip
            || self.run_copy
            || self.run_cloud_upload
            || self.run_steam
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::OutputDestinationMode;
    use crate::storage::create_blank_profile;

    fn profile() -> BuildProfile {
        let mut profile = create_blank_profile("Egg Smash", "D:\\Builds");
        profile.output_config.create_zip = true;
        profile.output_config.cloud_target.mode = OutputDestinationMode::GoogleDrive;
        profile.steam_config.enabled_in_pipeline = true;
        profile
    }

    fn history_source() -> BuildSource {
        BuildSource::History {
            entry_id: "run-1".to_string(),
        }
    }

    #[test]
    fn a_build_with_a_package_only_delivers_it() {
        let plan =
            PipelinePlan::for_run(&PipelineActionMode::FullPipeline, &profile(), Some(&history_source()));
        assert!(!plan.run_git && !plan.run_unreal);
        assert!(plan.run_zip && plan.run_cloud_upload && plan.run_steam);

        let plain =
            PipelinePlan::for_run(&PipelineActionMode::UnrealOnly, &profile(), Some(&history_source()));
        assert!(plain.run_cloud_upload && !plain.run_steam);
        assert!(PipelinePlan::for_run(&PipelineActionMode::UnrealOnly, &profile(), None).run_unreal);
    }

    #[test]
    fn what_was_already_delivered_is_not_repeated() {
        let done = PackageDeliveries {
            zip_path: Some("D:\\Builds\\egg.zip".to_string()),
            ..Default::default()
        };
        let plan =
            PipelinePlan::for_run(&PipelineActionMode::FullPipeline, &profile(), Some(&history_source()))
                .without_finished(&done);
        assert!(!plan.run_zip);
        assert!(plan.run_cloud_upload && plan.run_steam);
        assert_eq!(plan.total_stages(), 2);
    }
}

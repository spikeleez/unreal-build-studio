use crate::cloud_storage;
use crate::models::{BuildProfile, PipelineActionMode};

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

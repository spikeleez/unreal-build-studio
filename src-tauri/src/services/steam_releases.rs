use crate::models::{BuildHistoryEntry, GlobalSecretsStatus, SteamLiveStatus};
use crate::steam_live::{self, DefaultBranchRelease};
use crate::{discovery, storage, vault};
use std::path::PathBuf;

/// Publishing of uploaded builds on the default branch of Steam.
#[derive(Debug, Clone)]
pub(crate) struct SteamReleaseService {
    data_dir: PathBuf,
}

impl SteamReleaseService {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    /// Saves the publisher key once Steam confirms it covers the game. An empty key removes the saved one.
    pub(crate) fn save_key(&self, key: &str, app_id: &str) -> Result<GlobalSecretsStatus, String> {
        let key = key.trim();
        if !key.is_empty() {
            steam_live::check_publisher_key(key, app_id)?;
        }
        vault::set_steam_publisher_key(&self.data_dir, key)
    }

    /// Asks Steam again to publish a build that was uploaded for the default branch.
    pub(crate) fn release(&self, entry_id: &str) -> Result<Vec<BuildHistoryEntry>, String> {
        let entry = storage::load_history(&self.data_dir)?
            .into_iter()
            .find(|entry| entry.id == entry_id)
            .ok_or_else(|| "Esta build não está mais no histórico.".to_string())?;
        let (Some(app_id), Some(build_id)) = (&entry.steam_app_id, &entry.steam_build_id) else {
            return Err("Esta build ainda não foi enviada para a Steam.".to_string());
        };
        if steam_live::is_on_default(&self.data_dir, app_id, build_id) {
            return self.record(&entry.id, SteamLiveStatus::Live);
        }
        let profile = storage::get_profile(&self.data_dir, &entry.profile_id)?;
        let settings = storage::load_settings(&self.data_dir)?;
        let sdk = discovery::inspect_steam_sdk(
            profile.steam_config.sdk_path(&settings.default_steam_sdk_path),
        );
        let secrets = vault::get_profile_secrets(&self.data_dir, &profile.id)?;
        let release = DefaultBranchRelease {
            app_id,
            build_id,
            description: &format!("{} (Build #{})", entry.version, entry.build_number),
        };
        let status = steam_live::release_with_saved_key(&self.data_dir, &sdk, &secrets, release)?
            .ok_or_else(|| "Salve a chave de publicação da Steam antes de publicar na default.".to_string())?;
        self.record(&entry.id, status)
    }

    /// Records that the build was published by hand on the Steamworks site.
    pub(crate) fn confirm(&self, entry_id: &str) -> Result<Vec<BuildHistoryEntry>, String> {
        self.record(entry_id, SteamLiveStatus::Live)
    }

    fn record(&self, entry_id: &str, status: SteamLiveStatus) -> Result<Vec<BuildHistoryEntry>, String> {
        storage::modify_history(&self.data_dir, |history| {
            if let Some(saved) = history.iter_mut().find(|saved| saved.id == entry_id) {
                saved.steam_live = Some(status);
                if status == SteamLiveStatus::Live {
                    saved.steam_branch = saved.steam_target_branch.clone();
                }
            }
            history.clone()
        })
    }
}

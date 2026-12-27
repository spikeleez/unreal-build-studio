use crate::models::SteamSessionStatus;
use crate::{discovery, steam_session, storage, vault};
use std::collections::HashMap;
use std::path::PathBuf;

/// Steam connection of every project, keyed by profile id.
#[derive(Debug, Clone)]
pub(crate) struct SteamSessionService {
    data_dir: PathBuf,
}

impl SteamSessionService {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    pub(crate) fn statuses(&self) -> Result<HashMap<String, SteamSessionStatus>, String> {
        let settings = storage::load_settings(&self.data_dir)?;
        storage::list_profiles(&self.data_dir)?
            .into_iter()
            .map(|profile| {
                let sdk = discovery::inspect_steam_sdk(
                    profile.steam_config.sdk_path(&settings.default_steam_sdk_path),
                );
                let secrets = vault::get_profile_secrets(&self.data_dir, &profile.id)?;
                let status = steam_session::status(&self.data_dir, &sdk, &secrets);
                Ok((profile.id, status))
            })
            .collect()
    }

    pub(crate) fn reuse_account(
        &self,
        profile_id: &str,
        source_profile_id: &str,
    ) -> Result<(), String> {
        vault::copy_steam_account(&self.data_dir, source_profile_id, profile_id)
    }
}

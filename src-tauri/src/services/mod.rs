pub(crate) mod app_data;
pub(crate) mod build_copies;
pub(crate) mod environment;
pub(crate) mod history;
pub(crate) mod plugins;
pub(crate) mod previews;
pub(crate) mod profiles;
pub(crate) mod runs;
pub(crate) mod settings;
pub(crate) mod steam_releases;
pub(crate) mod steam_sessions;
pub(crate) mod versions;

pub(crate) use app_data::AppDataService;
pub(crate) use build_copies::BuildCopyService;
pub(crate) use environment::{EnvironmentCatalog, EnvironmentSnapshot};
pub(crate) use history::HistoryService;
pub(crate) use plugins::PluginService;
pub(crate) use previews::SourceContext;
pub(crate) use profiles::{ProfileService, ProfilesRemoval};
pub(crate) use settings::SettingsService;
pub(crate) use steam_releases::SteamReleaseService;
pub(crate) use steam_sessions::SteamSessionService;
pub(crate) use versions::VersionService;

pub(crate) async fn run_blocking<T, F>(task: F) -> Result<T, String>
where
    F: FnOnce() -> Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

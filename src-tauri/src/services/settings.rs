use super::run_blocking;
use crate::models::GlobalSettings;
use crate::mcp::McpHost;
use crate::{app_updater, storage, tray_manager, AppState};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone)]
pub(crate) struct SettingsService {
    data_dir: PathBuf,
}

impl SettingsService {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    pub(crate) fn load(&self) -> Result<GlobalSettings, String> {
        storage::load_settings(&self.data_dir)
    }

    pub(crate) fn persist(&self, settings: &GlobalSettings) -> Result<(), String> {
        storage::save_settings(&self.data_dir, settings)?;
        tray_manager::apply_windows_autostart(settings.launch_on_startup)
    }
}

/// Persists the settings and refreshes every runtime component that depends on them.
pub(crate) async fn save_and_apply(
    app: &AppHandle,
    settings: GlobalSettings,
) -> Result<GlobalSettings, String> {
    let state = app.state::<AppState>();
    let service = state.settings();
    let saved = run_blocking(move || {
        service.persist(&settings)?;
        Ok(settings)
    })
    .await?;

    state.environment.invalidate().await;
    app.state::<McpHost>().apply_settings(&saved);
    app_updater::on_settings_saved(app, &saved);
    Ok(saved)
}

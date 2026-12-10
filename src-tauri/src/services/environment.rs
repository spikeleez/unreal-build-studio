use crate::discovery;
use crate::models::{EngineInstallation, IdeInstallation};
use crate::storage;
use serde::Serialize;
use std::path::PathBuf;
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EnvironmentSnapshot {
    pub(crate) engines: Vec<EngineInstallation>,
    pub(crate) ides: Vec<IdeInstallation>,
}

/// Lazily discovers installed engines and IDEs and keeps them until invalidated.
pub(crate) struct EnvironmentCatalog {
    data_dir: PathBuf,
    engines: Mutex<Option<Vec<EngineInstallation>>>,
    ides: Mutex<Option<Vec<IdeInstallation>>>,
}

impl EnvironmentCatalog {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self {
            data_dir,
            engines: Mutex::new(None),
            ides: Mutex::new(None),
        }
    }

    pub(crate) async fn engines(&self) -> Result<Vec<EngineInstallation>, String> {
        if let Some(ref list) = *self.engines.lock().await {
            return Ok(list.clone());
        }
        let data_dir = self.data_dir.clone();
        let discovered = tauri::async_runtime::spawn_blocking(move || {
            let settings = storage::load_settings(&data_dir)?;
            Ok::<Vec<EngineInstallation>, String>(discovery::discover_unreal_engines(
                &settings.custom_engines,
            ))
        })
        .await
        .map_err(|e| format!("Falha interna buscando engines: {e}"))??;

        *self.engines.lock().await = Some(discovered.clone());
        Ok(discovered)
    }

    pub(crate) async fn ides(&self) -> Result<Vec<IdeInstallation>, String> {
        if let Some(ref list) = *self.ides.lock().await {
            return Ok(list.clone());
        }
        let data_dir = self.data_dir.clone();
        let discovered = tauri::async_runtime::spawn_blocking(move || {
            let settings = storage::load_settings(&data_dir)?;
            Ok::<Vec<IdeInstallation>, String>(discovery::discover_ides(&settings.custom_ides))
        })
        .await
        .map_err(|e| format!("Falha interna buscando IDEs: {e}"))??;

        *self.ides.lock().await = Some(discovered.clone());
        Ok(discovered)
    }

    pub(crate) async fn invalidate(&self) {
        *self.engines.lock().await = None;
        *self.ides.lock().await = None;
    }

    pub(crate) async fn rescan(&self) -> Result<EnvironmentSnapshot, String> {
        self.invalidate().await;
        Ok(EnvironmentSnapshot {
            engines: self.engines().await?,
            ides: self.ides().await?,
        })
    }
}

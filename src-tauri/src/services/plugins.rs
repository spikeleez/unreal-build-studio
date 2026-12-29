use super::run_blocking;
use crate::models::{BuildTrigger, EngineInstallation, EnqueueBuildRequest, RunReceipt};
use crate::path_keys::normalize_path_key;
use crate::plugins::{self, DiscoveredPlugin, PluginEngineTarget, PluginPackageConfig, PluginProfile};
use crate::{discovery, queue_dispatcher, storage, AppState};
use chrono::Utc;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

const PLUGINS_FILE: &str = "plugins.json";

static PLUGINS_LOCK: Mutex<()> = Mutex::new(());

/// Plugins of the Hub.
#[derive(Debug, Clone)]
pub(crate) struct PluginService {
    data_dir: PathBuf,
}

impl PluginService {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    pub(crate) fn list(&self) -> Result<Vec<PluginProfile>, String> {
        let _guard = PLUGINS_LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        self.read()
    }

    pub(crate) fn get(&self, plugin_id: &str) -> Result<PluginProfile, String> {
        self.list()?
            .into_iter()
            .find(|plugin| plugin.id == plugin_id)
            .ok_or_else(|| "Este plugin não está mais no Hub.".to_string())
    }

    pub(crate) fn add(&self, uplugin_path: &str) -> Result<PluginProfile, String> {
        let path = uplugin_path.trim();
        let is_uplugin = Path::new(path)
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("uplugin"));
        if !is_uplugin {
            return Err("Escolha o arquivo .uplugin do plugin.".to_string());
        }
        let name = plugins::friendly_name(Path::new(path))?;
        self.modify(|list| {
            let key = normalize_path_key(path);
            if let Some(other) = list.iter().find(|plugin| normalize_path_key(&plugin.uplugin_path) == key) {
                return Err(format!("Este plugin já está no Hub como \"{}\".", other.name));
            }
            let now = Utc::now().to_rfc3339();
            let plugin = PluginProfile {
                id: Uuid::new_v4().to_string(),
                name,
                uplugin_path: path.to_string(),
                created_at: now.clone(),
                updated_at: now,
                package_config: PluginPackageConfig::default(),
            };
            list.push(plugin.clone());
            Ok(plugin)
        })
    }

    /// Only the name and the options change. The rest is what the Hub already knows.
    pub(crate) fn save(&self, plugin: PluginProfile) -> Result<PluginProfile, String> {
        self.modify(|list| {
            let saved = list
                .iter_mut()
                .find(|other| other.id == plugin.id)
                .ok_or_else(|| "Este plugin não está mais no Hub.".to_string())?;
            saved.name = plugin.name;
            saved.package_config = plugin.package_config;
            saved.updated_at = Utc::now().to_rfc3339();
            Ok(saved.clone())
        })
    }

    pub(crate) fn remove(&self, plugin_ids: &[String]) -> Result<Vec<PluginProfile>, String> {
        self.modify(|list| {
            list.retain(|plugin| !plugin_ids.contains(&plugin.id));
            Ok(list.clone())
        })
    }

    pub(crate) fn preview_output(&self, plugin_id: &str, engine: &EngineInstallation) -> Result<String, String> {
        let plugin = self.get(plugin_id)?;
        let settings = storage::load_settings(&self.data_dir)?;
        plugins::package_layout(&plugin, &engine.version, &settings.default_builds_root)
            .map(|layout| layout.package_dir.to_string_lossy().to_string())
    }

    fn path(&self) -> PathBuf {
        self.data_dir.join(PLUGINS_FILE)
    }

    fn read(&self) -> Result<Vec<PluginProfile>, String> {
        let path = self.path();
        if !path.exists() {
            return Ok(Vec::new());
        }
        let raw = fs::read_to_string(&path).map_err(|e| format!("Erro lendo os plugins: {e}"))?;
        serde_json::from_str(&raw).map_err(|e| format!("Erro parseando os plugins: {e}"))
    }

    fn modify<R>(
        &self,
        change: impl FnOnce(&mut Vec<PluginProfile>) -> Result<R, String>,
    ) -> Result<R, String> {
        let _guard = PLUGINS_LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let mut list = self.read()?;
        let result = change(&mut list)?;
        fs::create_dir_all(&self.data_dir).map_err(|e| format!("Erro criando pasta AppData: {e}"))?;
        let json = serde_json::to_string_pretty(&list).map_err(|e| format!("Erro serializando os plugins: {e}"))?;
        storage::write_atomic(&self.path(), json.as_bytes()).map_err(|e| format!("Erro salvando os plugins: {e}"))?;
        Ok(result)
    }
}

/// Engine a package can be made for. The ones compiled from source are never offered.
fn launcher_engine<'a>(engines: &'a [EngineInstallation], engine_id: &str) -> Result<&'a EngineInstallation, String> {
    engines
        .iter()
        .find(|engine| engine.id == engine_id && engine.is_launcher)
        .ok_or_else(|| {
            format!("A engine {engine_id} não foi encontrada entre as instaladas pelo Epic Games Launcher.")
        })
}

fn package_requests(
    plugin_id: &str,
    engine_ids: &[String],
    engines: &[EngineInstallation],
) -> Result<Vec<EnqueueBuildRequest>, String> {
    if engine_ids.is_empty() {
        return Err("Escolha ao menos uma versão da Unreal.".to_string());
    }
    engine_ids
        .iter()
        .map(|engine_id| {
            let engine = launcher_engine(engines, engine_id)?;
            Ok(EnqueueBuildRequest::for_plugin(
                plugin_id,
                PluginEngineTarget {
                    engine_id: engine.id.clone(),
                    engine_version: engine.version.clone(),
                },
            ))
        })
        .collect()
}

pub(crate) async fn discover(app: AppHandle, extra_roots: Vec<String>) -> Result<Vec<DiscoveredPlugin>, String> {
    let engines = app.state::<AppState>().environment.engines().await?;
    run_blocking(move || {
        let projects: Vec<String> = discovery::discover_unreal_projects(&engines, &extra_roots)
            .into_iter()
            .map(|project| project.uproject_path)
            .collect();
        let engine_dirs: Vec<String> = engines.into_iter().map(|engine| engine.install_dir).collect();
        Ok(plugins::discover_plugins(&projects, &engine_dirs))
    })
    .await
}

pub(crate) async fn preview_output(app: AppHandle, plugin_id: String, engine_id: String) -> Result<String, String> {
    let state = app.state::<AppState>();
    let engine = launcher_engine(&state.environment.engines().await?, &engine_id)?.clone();
    let service = state.plugins();
    run_blocking(move || service.preview_output(&plugin_id, &engine)).await
}

/// Packages the plugin once for each engine, now or after the builds already running.
pub(crate) async fn package(
    app: AppHandle,
    plugin_id: String,
    engine_ids: Vec<String>,
    trigger: BuildTrigger,
) -> Result<RunReceipt, String> {
    let engines = app.state::<AppState>().environment.engines().await?;
    let requests = package_requests(&plugin_id, &engine_ids, &engines)?;
    run_blocking(move || start(&app, requests, &plugin_id, &trigger)).await
}

/// Queues requests that already say their engine. Blocking: call from a worker thread.
pub(crate) fn start(
    app: &AppHandle,
    requests: Vec<EnqueueBuildRequest>,
    plugin_id: &str,
    trigger: &BuildTrigger,
) -> Result<RunReceipt, String> {
    let plugin = app.state::<AppState>().plugins().get(plugin_id)?;
    queue_dispatcher::start_or_enqueue_plugin(app, &plugin.name, requests, trigger)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn engine(id: &str, is_launcher: bool) -> EngineInstallation {
        EngineInstallation {
            id: id.to_string(),
            name: format!("Unreal Engine {id}"),
            version: format!("{id}.0"),
            major_version: 5,
            minor_version: 9,
            patch_version: 0,
            changelist: 0,
            branch_name: String::new(),
            install_dir: String::new(),
            source: "registry".to_string(),
            is_valid: true,
            is_launcher,
            game_platforms: Vec::new(),
        }
    }

    #[test]
    fn a_plugin_enters_the_hub_once_and_keeps_its_options() {
        let dir = std::env::temp_dir().join(format!("ubs_plugin_service_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let uplugin = dir.join("Dash.uplugin");
        fs::write(&uplugin, r#"{ "FriendlyName": "Dash Pro" }"#).unwrap();
        let path = uplugin.to_string_lossy().to_string();
        let service = PluginService::new(dir.join("data"));

        let added = service.add(&path).unwrap();
        assert_eq!(added.name, "Dash Pro");
        assert!(service.add(&path.to_uppercase()).is_err());
        assert!(service.add(&dir.to_string_lossy()).is_err());

        let changed = PluginProfile {
            uplugin_path: "elsewhere".to_string(),
            package_config: PluginPackageConfig { create_zip: false, ..Default::default() },
            ..added.clone()
        };
        service.save(changed.clone()).unwrap();
        let stored = service.get(&added.id).unwrap();
        assert!(!stored.package_config.create_zip);
        assert_eq!(stored.uplugin_path, path);

        assert!(service.remove(std::slice::from_ref(&added.id)).unwrap().is_empty());
        assert!(service.save(changed).is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn engines_compiled_from_source_are_refused() {
        let engines = [engine("5.9", true), engine("{GUID}", false)];
        let request = |ids: &[&str]| {
            let ids: Vec<String> = ids.iter().map(|id| id.to_string()).collect();
            package_requests("plugin", &ids, &engines)
        };
        let built = request(&["5.9"]).unwrap();
        assert_eq!(built[0].plugin_target.as_ref().unwrap().engine_version, "5.9.0");
        assert!(request(&["5.9", "{GUID}"]).is_err());
        assert!(request(&[]).is_err());
    }
}

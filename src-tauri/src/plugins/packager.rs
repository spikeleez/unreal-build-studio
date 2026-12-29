use super::dependencies::{engine_plugin_names, resolve_dependencies};
use super::descriptor::{file_stem, PluginDescriptor};
use super::models::{PluginContents, PluginEngineTarget, PluginProfile};
use super::output_root;
use super::package_plan::{
    build_plugin_command, check_output_root, choose_platforms, folders_to_strip, plan_dependencies, staging_dir,
    staging_root, DependencyPlan, PackageLayout,
};
use crate::discovery::discover_unreal_engines;
use crate::models::{
    BuildBatch, BuildHistoryEntry, BuildStatus, BuildTrigger, EngineInstallation, EnqueueBuildRequest,
    GlobalSettings, PipelineActionMode, UNREAL_STAGE,
};
use crate::output_mgr::{compress_folder_to_zip, dir_size_bytes};
use crate::path_keys::normalize_path_key;
use crate::pipeline::{emit_progress, emit_stage_completed};
use crate::runner::{run_streaming_cmd_line, ActiveRunControl, LogSink};
use crate::storage;
use chrono::Utc;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::AppHandle;

const ZIP_STAGE: &str = "Compactação ZIP";
const FILE_LOCK_ATTEMPTS: u32 = 10;
const FILE_LOCK_WAIT: Duration = Duration::from_millis(500);

/// One plugin packaged for one engine.
pub struct PluginPackageRun {
    pub plugin: PluginProfile,
    pub settings: GlobalSettings,
    pub target: PluginEngineTarget,
    pub batch: Option<BuildBatch>,
    pub trigger: BuildTrigger,
}

/// What the run has produced so far, recorded even when it fails later.
#[derive(Default)]
struct PackageArtifacts {
    version: String,
    platforms: Vec<String>,
    stages_executed: Vec<String>,
    package_dir: Option<PathBuf>,
    zip_path: Option<PathBuf>,
}

struct PackageStages<'a> {
    app: &'a AppHandle,
    run_id: &'a str,
    total: usize,
}

impl PackageStages<'_> {
    fn enter(&self, stage: &str, index: usize, percent: u8, message: &str) {
        emit_progress(self.app, self.run_id, stage, index, self.total, percent, message, true, None);
    }

    fn finish(&self, stage: &str, message: &str, status: &str) {
        emit_progress(self.app, self.run_id, stage, 1, 1, 100, message, false, Some(status));
    }
}

/// Unreal writes `Config/FilterPlugin.ini` in the plugin when it is missing. The plugin stays as it was.
struct FilterFileGuard {
    config_dir: PathBuf,
    had_file: bool,
}

impl FilterFileGuard {
    fn new(uplugin_path: &Path) -> Self {
        let config_dir = uplugin_path.parent().unwrap_or(Path::new("")).join("Config");
        let had_file = config_dir.join("FilterPlugin.ini").exists();
        Self { config_dir, had_file }
    }
}

impl Drop for FilterFileGuard {
    fn drop(&mut self) {
        if !self.had_file && fs::remove_file(self.config_dir.join("FilterPlugin.ini")).is_ok() {
            // Only goes away when it is empty.
            let _ = fs::remove_dir(&self.config_dir);
        }
    }
}

/// Removes what is left of the work folder, whatever way the run ends.
struct StagingGuard {
    dir: PathBuf,
    root: PathBuf,
}

impl Drop for StagingGuard {
    fn drop(&mut self) {
        if self.dir.exists() {
            let _ = retry_while_locked(|| fs::remove_dir_all(&self.dir));
        }
        let _ = fs::remove_dir(&self.root);
    }
}

/// Compilers and antivirus keep files open for a moment after Unreal ends.
fn retry_while_locked(action: impl Fn() -> std::io::Result<()>) -> std::io::Result<()> {
    for _ in 1..FILE_LOCK_ATTEMPTS {
        match action() {
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => std::thread::sleep(FILE_LOCK_WAIT),
            result => return result,
        }
    }
    action()
}

pub fn execute_plugin_package(
    app: AppHandle,
    data_dir: PathBuf,
    run: PluginPackageRun,
    control: Arc<ActiveRunControl>,
) -> Result<Option<BuildHistoryEntry>, String> {
    let started_at = Utc::now().to_rfc3339();
    let timer = Instant::now();
    let log_path = storage::get_logs_dir(&data_dir).join(format!("{}.log", control.run_id));
    let sink = LogSink::new(app.clone(), control.run_id.clone(), &log_path);
    let stages = PackageStages {
        app: &app,
        run_id: &control.run_id,
        total: if run.plugin.package_config.create_zip { 2 } else { 1 },
    };
    let mut artifacts = PackageArtifacts::default();

    let result = package_plugin(&run, &stages, &sink, &control, &mut artifacts);
    let status = match &result {
        Ok(()) => BuildStatus::Success,
        Err(_) if control.cancelled.load(Ordering::SeqCst) => BuildStatus::Cancelled,
        Err(_) => BuildStatus::Failed,
    };
    let entry = history_entry(&run, &artifacts, &control.run_id, status.clone(), result.as_ref().err());
    let entry = BuildHistoryEntry {
        started_at,
        duration_secs: timer.elapsed().as_secs_f64(),
        log_file_path: log_path.to_string_lossy().to_string(),
        ..entry
    };
    if !entry.output_path.is_empty() {
        let _ = storage::modify_history(&data_dir, |history| forget_replaced_package(history, &entry.output_path));
    }
    let _ = storage::append_history_entry(&data_dir, entry.clone(), run.settings.max_history_entries);

    match result {
        Ok(()) => {
            stages.finish("Concluído", "Plugin empacotado com sucesso!", "success");
            Ok(Some(entry))
        }
        Err(error) => {
            sink.emit("pipeline", "error", &error);
            let (stage, event_status) = if status == BuildStatus::Cancelled {
                ("Cancelado", "cancelled")
            } else {
                ("Erro", "failed")
            };
            stages.finish(stage, &error, event_status);
            Err(error)
        }
    }
}

fn package_plugin(
    run: &PluginPackageRun,
    stages: &PackageStages,
    sink: &LogSink,
    control: &ActiveRunControl,
    artifacts: &mut PackageArtifacts,
) -> Result<(), String> {
    let config = &run.plugin.package_config;
    let uplugin_path = PathBuf::from(&run.plugin.uplugin_path);
    stages.enter(UNREAL_STAGE, 1, 10, "Preparando o plugin...");

    if !uplugin_path.is_file() {
        return Err(format!("O arquivo {} não existe mais.", uplugin_path.display()));
    }
    let descriptor = PluginDescriptor::read(&uplugin_path)?;
    artifacts.version = descriptor.version.clone();
    let engine = find_launcher_engine(&run.target, &run.settings)?;
    sink.emit("unreal", "info", &format!("Engine selecionada: {} ({})", engine.name, engine.install_dir));

    let root = output_root(config, &run.settings.default_builds_root);
    check_output_root(&root, &uplugin_path, Path::new(&engine.install_dir))?;
    let platforms = choose_platforms(config, &engine)?;
    if !platforms.missing.is_empty() {
        sink.emit(
            "unreal",
            "warn",
            &format!(
                "{} fica de fora: a {} não tem essa plataforma instalada.",
                platforms.missing.join(", "),
                engine.name
            ),
        );
    }
    let dependencies = find_dependencies(&uplugin_path, &descriptor, &engine)?;
    if !dependencies.missing.is_empty() {
        sink.emit(
            "unreal",
            "warn",
            &format!("Plugins necessários que não foram encontrados: {}.", dependencies.missing.join(", ")),
        );
    }

    let staging = StagingGuard {
        dir: staging_dir(&root, stages.run_id),
        root: staging_root(&root),
    };
    fs::create_dir_all(&staging.root)
        .map_err(|e| format!("Erro criando a pasta {}: {e}", staging.root.display()))?;

    stages.enter(UNREAL_STAGE, 1, 35, "Compilando e empacotando o plugin...");
    let command = build_plugin_command(
        &engine,
        &uplugin_path,
        &staging.dir,
        &platforms.included,
        &dependencies.uplugin_paths,
        config,
    );
    let exit_code = {
        let _filter_file = FilterFileGuard::new(&uplugin_path);
        run_streaming_cmd_line(&command, uplugin_path.parent(), "unreal", sink, control)?
    };
    if exit_code != 0 || !staging.dir.is_dir() {
        return Err(failure_message(&engine, exit_code, &dependencies.missing));
    }
    strip_folders(&staging.dir, config.contents)?;
    artifacts.platforms = platforms.included;

    let layout = PackageLayout::new(&root, &file_stem(&uplugin_path), &descriptor.version, &engine.version);
    replace_package(&staging.dir, &layout.package_dir)?;
    // A ZIP of the package that was just replaced would no longer match it.
    let _ = fs::remove_file(&layout.zip_path);
    artifacts.package_dir = Some(layout.package_dir.clone());
    artifacts.stages_executed.push(UNREAL_STAGE.to_string());
    sink.emit("unreal", "success", &format!("Plugin empacotado em {}", layout.package_dir.display()));

    if config.create_zip {
        emit_stage_completed(stages.app, stages.run_id, UNREAL_STAGE, 1, stages.total, "Plugin compilado e empacotado.");
        stages.enter(ZIP_STAGE, 2, 85, "Compactando o plugin em .zip...");
        if let Err(e) = compress_folder_to_zip(&layout.package_dir, &layout.zip_path, |l, m| sink.emit("zip", l, m)) {
            let _ = fs::remove_file(&layout.zip_path);
            return Err(e);
        }
        artifacts.zip_path = Some(layout.zip_path);
        artifacts.stages_executed.push("ZIP".to_string());
    }
    Ok(())
}

fn find_launcher_engine(target: &PluginEngineTarget, settings: &GlobalSettings) -> Result<EngineInstallation, String> {
    discover_unreal_engines(&settings.custom_engines)
        .into_iter()
        .find(|engine| engine.id == target.engine_id && engine.is_launcher)
        .ok_or_else(|| {
            format!(
                "A Unreal Engine {} do Epic Games Launcher não foi encontrada neste PC.",
                target.engine_version
            )
        })
}

fn find_dependencies(
    uplugin_path: &Path,
    descriptor: &PluginDescriptor,
    engine: &EngineInstallation,
) -> Result<DependencyPlan, String> {
    let dependencies = resolve_dependencies(uplugin_path, descriptor);
    if dependencies.is_empty() {
        return Ok(DependencyPlan::default());
    }
    let engine_plugins: HashSet<String> = engine_plugin_names(Path::new(&engine.install_dir));
    plan_dependencies(&dependencies, engine, &engine_plugins)
}

fn failure_message(engine: &EngineInstallation, exit_code: i32, missing_plugins: &[String]) -> String {
    let message = format!("A {} não conseguiu empacotar o plugin (código {exit_code}).", engine.name);
    if missing_plugins.is_empty() {
        return message;
    }
    format!("{message} Ele precisa de plugins que não foram encontrados: {}.", missing_plugins.join(", "))
}

fn strip_folders(package_dir: &Path, contents: PluginContents) -> Result<(), String> {
    for folder in folders_to_strip(contents) {
        let path = package_dir.join(folder);
        if path.is_dir() {
            retry_while_locked(|| fs::remove_dir_all(&path))
                .map_err(|e| format!("Erro removendo {}: {e}", path.display()))?;
        }
    }
    Ok(())
}

/// Whether the folder holds a package of this plugin, and not files of someone else.
fn can_replace(package_dir: &Path) -> bool {
    let is_empty = fs::read_dir(package_dir).is_ok_and(|mut entries| entries.next().is_none());
    is_empty
        || package_dir
            .file_name()
            .is_some_and(|name| package_dir.join(format!("{}.uplugin", name.to_string_lossy())).is_file())
}

/// Moves a finished package to its place. The older one only goes away once the new one is there.
fn replace_package(staging: &Path, package_dir: &Path) -> Result<(), String> {
    let move_error = |e: std::io::Error| format!("Erro movendo o pacote para {}: {e}", package_dir.display());
    if let Some(parent) = package_dir.parent() {
        fs::create_dir_all(parent).map_err(move_error)?;
    }
    if !package_dir.exists() {
        return retry_while_locked(|| fs::rename(staging, package_dir)).map_err(move_error);
    }
    if !can_replace(package_dir) {
        return Err(format!(
            "A pasta {} já tem outros arquivos. Mova-os ou escolha outro destino nas opções do pacote.",
            package_dir.display()
        ));
    }
    let older = staging.with_extension("old");
    retry_while_locked(|| fs::rename(package_dir, &older)).map_err(|e| {
        format!(
            "Não foi possível substituir {}. Feche o que estiver usando a pasta e tente de novo: {e}",
            package_dir.display()
        )
    })?;
    if let Err(e) = retry_while_locked(|| fs::rename(staging, package_dir)) {
        let _ = fs::rename(&older, package_dir);
        return Err(move_error(e));
    }
    let _ = retry_while_locked(|| fs::remove_dir_all(&older));
    Ok(())
}

/// Packages of the same version and engine share a folder. Only the last one owns the files, so cleaning an
/// older entry never deletes them.
fn forget_replaced_package(history: &mut [BuildHistoryEntry], package_dir: &str) {
    let key = normalize_path_key(package_dir);
    for entry in history.iter_mut().filter(|entry| normalize_path_key(&entry.output_path) == key) {
        entry.output_path = String::new();
        entry.output_size_bytes = 0;
        entry.zip_path = None;
    }
}

/// The caller fills in when the run started, how long it took and its log.
fn history_entry(
    run: &PluginPackageRun,
    artifacts: &PackageArtifacts,
    run_id: &str,
    status: BuildStatus,
    error: Option<&String>,
) -> BuildHistoryEntry {
    let platforms = if artifacts.platforms.is_empty() {
        &run.plugin.package_config.platforms
    } else {
        &artifacts.platforms
    };
    let path_text = |path: &Option<PathBuf>| path.as_ref().map(|path| path.to_string_lossy().to_string());
    BuildHistoryEntry {
        id: run_id.to_string(),
        profile_id: run.plugin.id.clone(),
        profile_name: run.plugin.name.clone(),
        project_name: run.plugin.name.clone(),
        started_at: String::new(),
        finished_at: Utc::now().to_rfc3339(),
        duration_secs: 0.0,
        author: run.settings.author_display_name.clone(),
        git_branch: String::new(),
        git_commit: String::new(),
        git_commit_subject: String::new(),
        version: artifacts.version.clone(),
        build_number: 0,
        engine_version: run.target.engine_version.clone(),
        platform: platforms.join("+"),
        configuration: String::new(),
        output_path: path_text(&artifacts.package_dir).unwrap_or_default(),
        zip_path: path_text(&artifacts.zip_path),
        output_size_bytes: artifacts.package_dir.as_deref().map(dir_size_bytes).unwrap_or(0),
        steam_uploaded: false,
        steam_app_id: None,
        steam_build_id: None,
        steam_branch: None,
        steam_preview: false,
        stages_executed: if artifacts.stages_executed.is_empty() {
            vec![format!("{:?}", PipelineActionMode::PluginPackage)]
        } else {
            artifacts.stages_executed.clone()
        },
        status,
        error_message: error.cloned(),
        log_file_path: String::new(),
        pinned: false,
        maps_used: Vec::new(),
        trigger: run.trigger.clone(),
        config_variant: None,
        copies: Vec::new(),
        cloud_uploads: Vec::new(),
        batch: run.batch.as_ref().map(BuildBatch::info),
        steam_target_branch: None,
        steam_live: None,
        source_entry_id: None,
        request: Some(EnqueueBuildRequest::for_plugin(&run.plugin.id, run.target.clone())),
    }
}

#[cfg(test)]
mod tests {
    use super::super::models::PluginPackageConfig;
    use super::*;
    use uuid::Uuid;

    fn temp_root() -> PathBuf {
        let root = std::env::temp_dir().join(format!("ubs_package_{}", Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        root
    }

    fn write(path: &Path, content: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, content).unwrap();
    }

    fn sample_run() -> PluginPackageRun {
        PluginPackageRun {
            plugin: PluginProfile {
                id: "plugin".to_string(),
                name: "Dash".to_string(),
                uplugin_path: "D:\\Dash\\Dash.uplugin".to_string(),
                created_at: String::new(),
                updated_at: String::new(),
                package_config: PluginPackageConfig::default(),
            },
            settings: storage::default_global_settings(),
            target: PluginEngineTarget {
                engine_id: "5.9".to_string(),
                engine_version: "5.9.0".to_string(),
            },
            batch: None,
            trigger: BuildTrigger::manual(),
        }
    }

    #[test]
    fn a_new_package_replaces_the_older_one() {
        let root = temp_root();
        let package = root.join("Plugins").join("Dash");
        for content in ["one", "two"] {
            let staging = root.join(".ubs").join("run");
            write(&staging.join("Dash.uplugin"), content);
            write(&staging.join(format!("{content}.txt")), "");
            replace_package(&staging, &package).unwrap();
            assert!(!staging.exists());
        }
        assert_eq!(fs::read_to_string(package.join("Dash.uplugin")).unwrap(), "two");
        assert!(!package.join("one.txt").exists());
        assert!(!root.join(".ubs").join("run.old").exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_folder_with_other_files_is_never_replaced() {
        let root = temp_root();
        let package = root.join("Dash");
        write(&package.join("notes.txt"), "mine");
        let staging = root.join(".ubs").join("run");
        write(&staging.join("Dash.uplugin"), "{}");
        assert!(replace_package(&staging, &package).is_err());
        assert_eq!(fs::read_to_string(package.join("notes.txt")).unwrap(), "mine");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn source_packages_go_without_what_was_compiled() {
        let root = temp_root();
        for file in ["Binaries/a.dll", "Intermediate/b.lib", "Source/c.cpp"] {
            write(&root.join(file), "");
        }
        strip_folders(&root, PluginContents::ReadyToUse).unwrap();
        assert!(root.join("Binaries").exists());
        strip_folders(&root, PluginContents::SourceOnly).unwrap();
        assert!(!root.join("Binaries").exists() && !root.join("Intermediate").exists());
        assert!(root.join("Source").exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_filter_file_of_unreal_does_not_stay_in_the_plugin() {
        let root = temp_root();
        let uplugin = root.join("Dash.uplugin");
        let filter = root.join("Config").join("FilterPlugin.ini");
        {
            let _guard = FilterFileGuard::new(&uplugin);
            write(&filter, "");
        }
        assert!(!root.join("Config").exists());

        write(&filter, "mine");
        drop(FilterFileGuard::new(&uplugin));
        assert!(filter.exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn older_entries_let_go_of_a_replaced_package() {
        let run = sample_run();
        let artifacts = PackageArtifacts {
            package_dir: Some(PathBuf::from("D:\\Builds\\Dash")),
            zip_path: Some(PathBuf::from("D:\\Builds\\Dash.zip")),
            ..Default::default()
        };
        let mut history = vec![
            history_entry(&run, &artifacts, "old", BuildStatus::Success, None),
            BuildHistoryEntry {
                output_path: "D:\\Builds\\Other".to_string(),
                ..history_entry(&run, &artifacts, "other", BuildStatus::Success, None)
            },
        ];
        forget_replaced_package(&mut history, "d:/builds/dash/");
        assert!(history[0].output_path.is_empty() && history[0].zip_path.is_none());
        assert_eq!(history[1].output_path, "D:\\Builds\\Other");
        assert!(history[1].zip_path.is_some());
    }

    #[test]
    fn a_failed_run_records_what_to_try_again() {
        let error = "falhou".to_string();
        let entry = history_entry(&sample_run(), &PackageArtifacts::default(), "run", BuildStatus::Failed, Some(&error));
        let request = entry.request.clone().unwrap();
        assert_eq!(request.mode, PipelineActionMode::PluginPackage);
        assert_eq!(request.plugin_target.unwrap().engine_id, "5.9");
        assert_eq!(entry.platform, "Win64");
        assert!(!entry.has_packaged_build() && !entry.has_partial_build());
    }
}

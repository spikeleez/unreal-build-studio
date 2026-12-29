use crate::models::{
    CppCompileProgressEvent, EngineInstallation, IdeInstallation, IdeKind, MapSelectionMode,
    ProjectEngineKind, ProjectInspection, UnrealBuildConfig,
};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Emitter};
use walkdir::WalkDir;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub fn resolve_engine_for_project<'a>(
    engines: &'a [EngineInstallation],
    engine_override_id: Option<&str>,
    project_association: &str,
) -> Option<&'a EngineInstallation> {
    if let Some(ov) = engine_override_id {
        let trimmed = ov.trim();
        if !trimmed.is_empty() {
            if let Some(found) = engines.iter().find(|e| {
                e.id.eq_ignore_ascii_case(trimmed)
                    || e.install_dir.eq_ignore_ascii_case(trimmed)
                    || e.version.eq_ignore_ascii_case(trimmed)
            }) {
                return Some(found);
            }
        }
    }

    // Never fall back to another install: building with a different engine version
    // converts the project, so an unresolved project must be linked explicitly.
    engines
        .iter()
        .find(|e| engine_matches_association(e, project_association))
}

/// `"5.4"` / `"5.4.4"` match any 5.4 install; anything else (registry GUID, custom id)
/// must equal the engine id.
pub fn engine_matches_association(engine: &EngineInstallation, association: &str) -> bool {
    let assoc = association.trim();
    if assoc.is_empty() {
        return false;
    }
    if engine.id.eq_ignore_ascii_case(assoc) {
        return true;
    }
    match crate::discovery::classify_engine_association(assoc) {
        ProjectEngineKind::Launcher => {
            let mut parts = assoc.split('.');
            let major = parts.next().and_then(|v| v.parse::<u32>().ok());
            let minor = parts.next().and_then(|v| v.parse::<u32>().ok());
            major == Some(engine.major_version) && minor == Some(engine.minor_version)
        }
        ProjectEngineKind::Source => false,
    }
}

/// User-facing error for a project whose engine could not be resolved.
pub fn engine_not_found_message(project_association: &str) -> String {
    match crate::discovery::classify_engine_association(project_association) {
        ProjectEngineKind::Source => "Este projeto usa uma Unreal Engine compilada da Source e não tem uma engine específica vinculada. Escolha a engine em Configurar projeto.".to_string(),
        ProjectEngineKind::Launcher => format!(
            "A Unreal Engine {} usada por este projeto não está instalada ou não foi encontrada. Instale essa versão ou vincule outra engine ao projeto no Hub.",
            project_association.trim()
        ),
    }
}

pub fn check_engine_version_warning(
    selected: &EngineInstallation,
    project_association: &str,
) -> Option<String> {
    let assoc = project_association.trim();
    if assoc.is_empty() {
        return None;
    }
    let parts: Vec<&str> = assoc.split('.').collect();
    if parts.len() >= 2 {
        if let (Ok(proj_maj), Ok(proj_min)) = (parts[0].parse::<u32>(), parts[1].parse::<u32>()) {
            if selected.major_version > 0 {
                if (selected.major_version, selected.minor_version) < (proj_maj, proj_min) {
                    return Some(format!(
                        "ATENÇÃO: O projeto pede Unreal {assoc}, mas você selecionou {}.{}. Compilar em versão inferior pode falhar ou corromper assets.",
                        selected.major_version, selected.minor_version
                    ));
                } else if (selected.major_version, selected.minor_version) > (proj_maj, proj_min) {
                    return Some(format!(
                        "Aviso: O projeto está associado à Unreal {assoc}, mas será compilado com {}.{}.",
                        selected.major_version, selected.minor_version
                    ));
                }
            }
        }
    }
    None
}

pub fn build_uat_command_string(
    engine_dir: &Path,
    uproject_path: &Path,
    cfg: &UnrealBuildConfig,
    archive_dir: &Path,
    is_server_pass: bool,
) -> String {
    let run_uat = engine_dir
        .join("Engine")
        .join("Build")
        .join("BatchFiles")
        .join("RunUAT.bat");

    let mut args: Vec<String> = Vec::new();
    args.push(format!("\"{}\"", run_uat.display()));
    args.push("BuildCookRun".to_string());
    args.push(format!("-project=\"{}\"", uproject_path.display()));

    if is_server_pass {
        args.push("-server".to_string());
        args.push("-noclient".to_string());
        args.push(format!("-serverplatform={}", cfg.server_platform));
        args.push(format!("-serverconfig={}", cfg.server_configuration.as_str()));
        if !cfg.server_target_name.trim().is_empty() {
            args.push(format!("-servertarget={}", cfg.server_target_name.trim()));
        }
    } else {
        args.push(format!("-platform={}", cfg.platform));
        args.push(format!("-clientconfig={}", cfg.configuration.as_str()));
        if !cfg.target_name.trim().is_empty() {
            args.push(format!("-target={}", cfg.target_name.trim()));
        }
    }

    if cfg.no_p4_flag() {
        args.push("-noP4".to_string());
    }

    // Pipeline step flags
    if cfg.step_build {
        args.push("-build".to_string());
    } else {
        args.push("-skipbuild".to_string());
    }

    if cfg.step_cook {
        args.push("-cook".to_string());
    } else {
        args.push("-skipcook".to_string());
    }

    if cfg.step_stage {
        args.push("-stage".to_string());
    } else {
        args.push("-skipstage".to_string());
    }

    if cfg.step_package {
        args.push("-package".to_string());
    } else {
        args.push("-skippackage".to_string());
    }

    if cfg.step_archive {
        args.push("-archive".to_string());
        args.push(format!("-archivedirectory=\"{}\"", archive_dir.display()));
    }

    // Map selection (verified directly against UE5 ProjectParams.cs)
    match cfg.map_selection_mode {
        MapSelectionMode::Selected => {
            if !cfg.selected_maps.is_empty() {
                let joined = cfg.selected_maps.join("+");
                args.push(format!("-MapsToCook=\"{joined}\""));
            }
        }
        MapSelectionMode::CookAll => {
            args.push("-CookAll".to_string());
        }
        MapSelectionMode::MapsOnly => {
            args.push("-CookMapsOnly".to_string());
        }
        MapSelectionMode::IniDefault => {}
    }

    if cfg.distribution {
        args.push("-distribution".to_string());
    }
    if cfg.pak {
        args.push("-pak".to_string());
    }
    if cfg.iostore {
        args.push("-iostore".to_string());
    } else {
        args.push("-skipiostore".to_string());
    }
    if cfg.compressed {
        args.push("-compressed".to_string());
    } else {
        args.push("-ForceUncompressed".to_string());
    }
    if cfg.make_binary_config {
        args.push("-makebinaryconfig".to_string());
    }
    if cfg.prereqs {
        args.push("-prereqs".to_string());
    }
    if cfg.no_bootstrap_exe {
        args.push("-NoBootstrapExe".to_string());
    }
    if cfg.crash_reporter {
        args.push("-CrashReporter".to_string());
    }
    if cfg.clean {
        args.push("-clean".to_string());
    }
    if cfg.incremental_cook {
        args.push("-cookincremental".to_string());
    }
    if cfg.iterative_deploy {
        args.push("-iterativedeploy".to_string());
    }
    if cfg.no_clean_stage {
        args.push("-nocleanstage".to_string());
    }
    if cfg.fast_cook {
        args.push("-FastCook".to_string());
    }
    if cfg.no_debug_info {
        args.push("-nodebuginfo".to_string());
    }
    if cfg.separate_debug_info {
        args.push("-separatedebuginfo".to_string());
    }
    if cfg.map_file {
        args.push("-MapFile".to_string());
    }
    if cfg.skip_cooking_editor_content {
        args.push("-SkipCookingEditorContent".to_string());
    }
    if cfg.ignore_cook_errors {
        args.push("-IgnoreCookErrors".to_string());
    }
    if cfg.ignore_light_map_errors {
        args.push("-IgnoreLightMapErrors".to_string());
    }
    if cfg.cook_partial_gc {
        args.push("-CookPartialgc".to_string());
    }
    if cfg.noxge {
        args.push("-noxge".to_string());
    }
    if cfg.unattended {
        args.push("-unattended".to_string());
    }
    if cfg.utf8_output {
        args.push("-utf8output".to_string());
    }
    if cfg.zen_store {
        args.push("-zenstore".to_string());
    }

    if !cfg.cultures_to_cook.trim().is_empty() {
        args.push(format!("-cookcultures={}", cfg.cultures_to_cook.trim()));
    }
    if !cfg.i18n_preset.trim().is_empty() {
        args.push(format!("-i18npreset={}", cfg.i18n_preset.trim()));
    }
    if !cfg.sign_pak_key_file.trim().is_empty() {
        args.push(format!("-signpak=\"{}\"", cfg.sign_pak_key_file.trim()));
    }
    if !cfg.package_encryption_key_file.trim().is_empty() {
        args.push(format!(
            "-PackageEncryptionKeyFile=\"{}\"",
            cfg.package_encryption_key_file.trim()
        ));
    }
    if !cfg.cmdline.trim().is_empty() {
        args.push(format!("-cmdline=\"{}\"", cfg.cmdline.trim()));
    }
    if !cfg.ubt_args.trim().is_empty() {
        args.push(format!("-UbtArgs=\"{}\"", cfg.ubt_args.trim()));
    }
    if !cfg.additional_build_options.trim().is_empty() {
        args.push(format!(
            "-AdditionalBuildOptions=\"{}\"",
            cfg.additional_build_options.trim()
        ));
    }
    if !cfg.additional_cooker_options.trim().is_empty() {
        args.push(format!(
            "-AdditionalCookerOptions=\"{}\"",
            cfg.additional_cooker_options.trim()
        ));
    }
    if !cfg.additional_pak_options.trim().is_empty() {
        args.push(format!(
            "-AdditionalPakOptions=\"{}\"",
            cfg.additional_pak_options.trim()
        ));
    }

    args.join(" ")
}

trait NoP4Helper {
    fn no_p4_flag(&self) -> bool;
}

impl NoP4Helper for UnrealBuildConfig {
    fn no_p4_flag(&self) -> bool {
        true
    }
}

pub fn build_generate_project_files_cmd(
    engine_dir: &Path,
    uproject_path: &Path,
    ide_kind: Option<&IdeKind>,
) -> String {
    let ubt_dll = engine_dir
        .join("Engine")
        .join("Binaries")
        .join("DotNET")
        .join("UnrealBuildTool")
        .join("UnrealBuildTool.dll");
    let run_dotnet = engine_dir
        .join("Engine")
        .join("Build")
        .join("BatchFiles")
        .join("RunDotnet.bat");

    let format_flag = match ide_kind {
        Some(IdeKind::Rider) => "-Rider -ProjectFiles",
        Some(IdeKind::VsCode) => "-VSCode -ProjectFiles",
        _ => "-ProjectFiles",
    };

    if ubt_dll.exists() && run_dotnet.exists() {
        format!(
            "\"{}\" \"{}\" {format_flag} -project=\"{}\" -game -engine -progress",
            run_dotnet.display(),
            ubt_dll.display(),
            uproject_path.display()
        )
    } else {
        let ubt_exe = engine_dir
            .join("Engine")
            .join("Binaries")
            .join("DotNET")
            .join("UnrealBuildTool")
            .join("UnrealBuildTool.exe");
        format!(
            "\"{}\" {format_flag} -project=\"{}\" -game -engine -progress",
            ubt_exe.display(),
            uproject_path.display()
        )
    }
}

pub fn build_compile_cpp_cmd(
    engine_dir: &Path,
    uproject_path: &Path,
    target_name: &str,
    platform: &str,
    configuration: &str,
) -> String {
    let build_bat = engine_dir
        .join("Engine")
        .join("Build")
        .join("BatchFiles")
        .join("Build.bat");
    format!(
        "\"{}\" {} {} {} -Project=\"{}\" -WaitMutex -FromMsBuild",
        build_bat.display(),
        target_name,
        platform,
        configuration,
        uproject_path.display()
    )
}

pub fn launch_unreal_editor(engine_dir: &Path, uproject_path: &Path) -> Result<(), String> {
    let editor_exe = engine_dir
        .join("Engine")
        .join("Binaries")
        .join("Win64")
        .join("UnrealEditor.exe");
    if !editor_exe.exists() {
        return Err(format!(
            "UnrealEditor.exe não encontrado em {}",
            editor_exe.display()
        ));
    }

    Command::new(&editor_exe)
        .arg(uproject_path)
        .spawn()
        .map_err(|e| format!("Falha ao abrir UnrealEditor.exe: {e}"))?;
    Ok(())
}

pub fn launch_ide_for_project(
    ide: &IdeInstallation,
    inspection: &ProjectInspection,
) -> Result<(), String> {
    let exe = PathBuf::from(&ide.executable_path);
    if !exe.exists() {
        return Err(format!(
            "Executável da IDE não encontrado: {}",
            ide.executable_path
        ));
    }

    let sln_or_uproj = inspection
        .sln_path
        .as_deref()
        .unwrap_or(&inspection.uproject_path);

    let tpl = if ide.args_template.trim().is_empty() {
        match ide.kind {
            IdeKind::Rider => "\"{uproject}\"".to_string(),
            IdeKind::VisualStudio => "\"{sln}\"".to_string(),
            IdeKind::VsCode | IdeKind::Custom => "\"{projectDir}\"".to_string(),
        }
    } else {
        ide.args_template.clone()
    };

    let resolved = tpl
        .replace("{uproject}", &inspection.uproject_path)
        .replace("{sln}", sln_or_uproj)
        .replace("{projectDir}", &inspection.project_dir);

    let mut cmd = Command::new(&exe);
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.raw_arg(&resolved);
    }
    cmd.spawn()
        .map_err(|e| format!("Falha ao abrir {}: {e}", ide.name))?;
    Ok(())
}

pub fn resolve_editor_target_name(inspection: &ProjectInspection) -> String {
    if let Some(target) = inspection
        .targets
        .iter()
        .find(|t| t.target_type.eq_ignore_ascii_case("Editor"))
    {
        return target.name.clone();
    }
    format!("{}Editor", inspection.project_name)
}

fn is_cpp_source_file(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .as_deref(),
        Some("h" | "hpp" | "cpp" | "c" | "cc" | "cs")
    )
}

fn newest_mtime_in_dir(dir: &Path, predicate: fn(&Path) -> bool) -> Option<SystemTime> {
    if !dir.is_dir() {
        return None;
    }
    let mut newest: Option<SystemTime> = None;
    for entry in WalkDir::new(dir)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 || !e.file_type().is_dir() {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            !matches!(
                name.to_ascii_lowercase().as_str(),
                "intermediate" | "binaries" | "saved" | ".git" | ".vs"
            )
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if !predicate(path) {
            continue;
        }
        if let Ok(meta) = entry.metadata() {
            if let Ok(mtime) = meta.modified() {
                if newest.map(|prev| mtime > prev).unwrap_or(true) {
                    newest = Some(mtime);
                }
            }
        }
    }
    newest
}

/// Checks whether a C++ Unreal project is missing Editor binaries or has source files
/// newer than the compiled Editor DLLs/modules.
pub fn project_needs_cpp_compile(project_dir: &Path, has_cpp_source: bool) -> bool {
    if !has_cpp_source {
        return false;
    }

    let bin_dir = project_dir.join("Binaries").join("Win64");
    if !bin_dir.is_dir() {
        return true;
    }

    let mut newest_bin: Option<SystemTime> = None;
    if let Ok(entries) = fs::read_dir(&bin_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let fname = entry.file_name().to_string_lossy().to_ascii_lowercase();
            let is_editor_artifact =
                fname.ends_with(".modules") || (fname.contains("editor") && fname.ends_with(".dll"));
            if !is_editor_artifact {
                continue;
            }
            if let Ok(meta) = entry.metadata() {
                if let Ok(mtime) = meta.modified() {
                    if newest_bin.map(|prev| mtime > prev).unwrap_or(true) {
                        newest_bin = Some(mtime);
                    }
                }
            }
        }
    }

    let Some(bin_mtime) = newest_bin else {
        return true;
    };

    let threshold = bin_mtime + Duration::from_secs(2);
    if let Some(src_mtime) = newest_mtime_in_dir(&project_dir.join("Source"), is_cpp_source_file) {
        if src_mtime > threshold {
            return true;
        }
    }

    let plugins_dir = project_dir.join("Plugins");
    if plugins_dir.is_dir() {
        for entry in WalkDir::new(&plugins_dir)
            .max_depth(3)
            .into_iter()
            .filter_entry(|e| {
                if e.depth() == 0 || !e.file_type().is_dir() {
                    return true;
                }
                let name = e.file_name().to_string_lossy();
                !matches!(
                    name.to_ascii_lowercase().as_str(),
                    "content" | "intermediate" | "binaries" | "saved" | "resources" | ".git"
                )
            })
            .flatten()
        {
            if entry.file_type().is_dir()
                && entry.file_name().to_string_lossy().eq_ignore_ascii_case("Source")
            {
                if let Some(plugin_src_mtime) =
                    newest_mtime_in_dir(entry.path(), is_cpp_source_file)
                {
                    if plugin_src_mtime > threshold {
                        return true;
                    }
                }
            }
        }
    }

    false
}

/// Parses UnrealBuildTool progress lines such as `[12/48] Compile Foo.cpp` into a 5..=96% value.
pub fn parse_ubt_progress_line(line: &str) -> Option<(u8, String)> {
    let trimmed = line.trim();
    if !trimmed.starts_with('[') {
        return None;
    }
    let close = trimmed.find(']')?;
    let inside = &trimmed[1..close];
    let (done_str, total_str) = inside.split_once('/')?;
    let done: u32 = done_str.trim().parse().ok()?;
    let total: u32 = total_str.trim().parse().ok()?;
    if total == 0 || done > total {
        return None;
    }
    let pct = 10 + ((done as f64 / total as f64) * 84.0).round() as u8;
    let detail = trimmed[close + 1..].trim();
    let msg = if detail.is_empty() {
        format!("Compilando C++ ({done}/{total})...")
    } else {
        let short = if detail.len() > 72 {
            format!("{}...", &detail[..69])
        } else {
            detail.to_string()
        };
        format!("[{done}/{total}] {short}")
    };
    Some((pct.clamp(10, 96), msg))
}

fn emit_cpp_progress(app: &AppHandle, evt: CppCompileProgressEvent) {
    let _ = app.emit("cpp-compile-progress", evt);
}

#[allow(clippy::too_many_arguments)]
pub fn compile_editor_cpp_blocking(
    app: &AppHandle,
    engine_dir: &Path,
    uproject_path: &Path,
    profile_id: &str,
    project_name: &str,
    target_name: &str,
    open_after_compile: bool,
) -> Result<(), String> {
    let build_bat = engine_dir
        .join("Engine")
        .join("Build")
        .join("BatchFiles")
        .join("Build.bat");
    if !build_bat.exists() {
        let msg = format!("Build.bat não encontrado em {}", build_bat.display());
        emit_cpp_progress(
            app,
            CppCompileProgressEvent {
                profile_id: profile_id.to_string(),
                project_name: project_name.to_string(),
                phase: "error".to_string(),
                percent: 0,
                message: msg.clone(),
                done: true,
                ok: false,
                error: Some(msg.clone()),
            },
        );
        return Err(msg);
    }

    emit_cpp_progress(
        app,
        CppCompileProgressEvent {
            profile_id: profile_id.to_string(),
            project_name: project_name.to_string(),
            phase: "preparing".to_string(),
            percent: 6,
            message: format!("Preparando compilação C++ ({target_name})..."),
            done: false,
            ok: true,
            error: None,
        },
    );

    let full_cmd = build_compile_cpp_cmd(
        engine_dir,
        uproject_path,
        target_name,
        "Win64",
        "Development",
    );

    let mut cmd = Command::new("cmd.exe");
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.raw_arg(format!("/C \"{}\"", full_cmd));
    }
    #[cfg(not(windows))]
    {
        cmd.args(["/C", &full_cmd]);
    }
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            let msg = format!("Falha iniciando Build.bat: {e}");
            emit_cpp_progress(
                app,
                CppCompileProgressEvent {
                    profile_id: profile_id.to_string(),
                    project_name: project_name.to_string(),
                    phase: "error".to_string(),
                    percent: 0,
                    message: msg.clone(),
                    done: true,
                    ok: false,
                    error: Some(msg.clone()),
                },
            );
            return Err(msg);
        }
    };

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let last_error = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
    let app_out = app.clone();
    let profile_out = profile_id.to_string();
    let proj_out = project_name.to_string();
    let err_out = std::sync::Arc::clone(&last_error);

    let stdout_handle = std::thread::spawn(move || {
        if let Some(pipe) = stdout {
            let reader = BufReader::new(pipe);
            let mut last_pct: u8 = 6;
            for line in reader.lines().map_while(Result::ok) {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                if trimmed.to_ascii_lowercase().contains("error ") {
                    if let Ok(mut guard) = err_out.lock() {
                        *guard = trimmed.to_string();
                    }
                }
                if let Some((pct, msg)) = parse_ubt_progress_line(trimmed) {
                    last_pct = pct;
                    emit_cpp_progress(
                        &app_out,
                        CppCompileProgressEvent {
                            profile_id: profile_out.clone(),
                            project_name: proj_out.clone(),
                            phase: "compiling".to_string(),
                            percent: pct,
                            message: msg,
                            done: false,
                            ok: true,
                            error: None,
                        },
                    );
                } else if trimmed.contains("Target is up to date") {
                    last_pct = 96;
                    emit_cpp_progress(
                        &app_out,
                        CppCompileProgressEvent {
                            profile_id: profile_out.clone(),
                            project_name: proj_out.clone(),
                            phase: "compiling".to_string(),
                            percent: last_pct,
                            message: "Módulos C++ já estão atualizados.".to_string(),
                            done: false,
                            ok: true,
                            error: None,
                        },
                    );
                } else if trimmed.contains("Building ") || trimmed.contains("Determining max actions")
                {
                    let next_pct = last_pct.max(12);
                    last_pct = next_pct;
                    emit_cpp_progress(
                        &app_out,
                        CppCompileProgressEvent {
                            profile_id: profile_out.clone(),
                            project_name: proj_out.clone(),
                            phase: "compiling".to_string(),
                            percent: next_pct,
                            message: "Analisando dependências C++ (UBT)...".to_string(),
                            done: false,
                            ok: true,
                            error: None,
                        },
                    );
                }
            }
        }
    });

    let err_stderr = std::sync::Arc::clone(&last_error);
    let stderr_handle = std::thread::spawn(move || {
        if let Some(pipe) = stderr {
            let reader = BufReader::new(pipe);
            for line in reader.lines().map_while(Result::ok) {
                let trimmed = line.trim();
                if !trimmed.is_empty() {
                    if let Ok(mut guard) = err_stderr.lock() {
                        *guard = trimmed.to_string();
                    }
                }
            }
        }
    });

    let status = child
        .wait()
        .map_err(|e| format!("Erro aguardando compilação C++: {e}"))?;
    let _ = stdout_handle.join();
    let _ = stderr_handle.join();

    if !status.success() {
        let code = status.code().unwrap_or(-1);
        let detail = last_error
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        let msg = if detail.is_empty() {
            format!("Compilação C++ falhou (código {code}).")
        } else {
            format!("Compilação C++ falhou (código {code}): {detail}")
        };
        emit_cpp_progress(
            app,
            CppCompileProgressEvent {
                profile_id: profile_id.to_string(),
                project_name: project_name.to_string(),
                phase: "error".to_string(),
                percent: 0,
                message: msg.clone(),
                done: true,
                ok: false,
                error: Some(msg.clone()),
            },
        );
        return Err(msg);
    }

    if open_after_compile {
        emit_cpp_progress(
            app,
            CppCompileProgressEvent {
                profile_id: profile_id.to_string(),
                project_name: project_name.to_string(),
                phase: "launching".to_string(),
                percent: 98,
                message: "Compilação concluída! Abrindo Unreal Editor...".to_string(),
                done: false,
                ok: true,
                error: None,
            },
        );
        if let Err(e) = launch_unreal_editor(engine_dir, uproject_path) {
            emit_cpp_progress(
                app,
                CppCompileProgressEvent {
                    profile_id: profile_id.to_string(),
                    project_name: project_name.to_string(),
                    phase: "error".to_string(),
                    percent: 100,
                    message: e.clone(),
                    done: true,
                    ok: false,
                    error: Some(e.clone()),
                },
            );
            return Err(e);
        }
    }

    emit_cpp_progress(
        app,
        CppCompileProgressEvent {
            profile_id: profile_id.to_string(),
            project_name: project_name.to_string(),
            phase: "done".to_string(),
            percent: 100,
            message: if open_after_compile {
                "C++ compilado e Unreal Editor iniciado.".to_string()
            } else {
                "Módulos C++ compilados com sucesso.".to_string()
            },
            done: true,
            ok: true,
            error: None,
        },
    );

    Ok(())
}

pub fn archived_dir_candidates(platform: &str, is_server: bool) -> Vec<String> {
    let names: &[&str] = match (platform, is_server) {
        ("Win64", false) => &["Windows", "WindowsClient", "WindowsNoEditor"],
        ("Win64", true) => &["WindowsServer", "Windows"],
        ("Linux", false) => &["Linux", "LinuxClient"],
        ("Linux", true) => &["LinuxServer", "Linux"],
        ("LinuxArm64", false) => &["LinuxArm64", "LinuxArm64Client"],
        ("LinuxArm64", true) => &["LinuxArm64Server", "LinuxArm64"],
        ("Mac", false) => &["Mac", "MacClient"],
        ("Mac", true) => &["MacServer", "Mac"],
        _ => &[],
    };
    if names.is_empty() {
        return if is_server {
            vec![format!("{platform}Server"), platform.to_string()]
        } else {
            vec![platform.to_string(), format!("{platform}Client")]
        };
    }
    names.iter().map(|n| n.to_string()).collect()
}

const MAX_WRAPPER_DIRS: usize = 3;

/// Extracted zips wrap the build in folders that hold nothing else. Synced folders may add a `desktop.ini`.
fn single_child_dir(dir: &Path) -> Option<PathBuf> {
    let mut child = None;
    for entry in fs::read_dir(dir).ok()?.flatten() {
        if entry.file_name().eq_ignore_ascii_case("desktop.ini") {
            continue;
        }
        let path = entry.path();
        if child.is_some() || !path.is_dir() {
            return None;
        }
        child = Some(path);
    }
    child
}

pub fn find_archived_target_dir(archive_dir: &Path, platform: &str, is_server: bool) -> Option<PathBuf> {
    if !archive_dir.exists() {
        return None;
    }
    let candidates = archived_dir_candidates(platform, is_server);
    let mut current = archive_dir.to_path_buf();
    for _ in 0..=MAX_WRAPPER_DIRS {
        if let Some(found) = candidates.iter().map(|name| current.join(name)).find(|p| p.is_dir()) {
            return Some(found);
        }
        match single_child_dir(&current) {
            Some(child) => current = child,
            None => break,
        }
    }
    Some(archive_dir.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_engine(id: &str, major: u32, minor: u32) -> EngineInstallation {
        EngineInstallation {
            id: id.to_string(),
            name: format!("Unreal Engine {major}.{minor}.0"),
            version: format!("{major}.{minor}.0"),
            major_version: major,
            minor_version: minor,
            patch_version: 0,
            changelist: 0,
            branch_name: String::new(),
            install_dir: format!("C:\\UE_{id}"),
            source: "launcher".to_string(),
            is_valid: true,
            is_launcher: true,
            game_platforms: Vec::new(),
        }
    }

    #[test]
    fn source_project_never_falls_back_to_another_engine() {
        let engines = vec![sample_engine("5.4", 5, 4), sample_engine("5.3", 5, 3)];
        assert!(resolve_engine_for_project(&engines, None, "").is_none());
        assert!(resolve_engine_for_project(&engines, None, "{0A1B2C3D-0000-0000-0000-000000000000}").is_none());
        assert_eq!(
            resolve_engine_for_project(&engines, Some("5.3"), "").map(|e| e.id.as_str()),
            Some("5.3")
        );
    }

    #[test]
    fn launcher_project_resolves_by_major_minor_only() {
        let engines = vec![
            sample_engine("5.4", 5, 4),
            sample_engine("5.3", 5, 3),
            sample_engine("5.10", 5, 10),
        ];
        assert_eq!(
            resolve_engine_for_project(&engines, None, "5.3").map(|e| e.id.as_str()),
            Some("5.3")
        );
        assert_eq!(
            resolve_engine_for_project(&engines, None, "5.10.1").map(|e| e.id.as_str()),
            Some("5.10")
        );
        assert!(resolve_engine_for_project(&engines, None, "5.1").is_none());
        assert!(resolve_engine_for_project(&engines, Some("missing"), "5.2").is_none());
    }

    #[test]
    fn server_depot_prefers_server_folder_on_shared_platform() {
        assert_eq!(archived_dir_candidates("Win64", true)[0], "WindowsServer");
        assert_eq!(archived_dir_candidates("Win64", false)[0], "Windows");
        assert!(!archived_dir_candidates("Win64", false).contains(&"WindowsServer".to_string()));
        assert_eq!(archived_dir_candidates("Linux", true)[0], "LinuxServer");
        assert_eq!(archived_dir_candidates("Android", true)[0], "AndroidServer");
    }

    #[test]
    fn archived_target_is_found_inside_wrapper_folders() {
        let root = std::env::temp_dir().join(format!("ubs_archive_{}", uuid::Uuid::new_v4()));
        let picked = root.join("Game-Win64Shipping");
        let platform_dir = picked.join("Game-Win64Shipping").join("Windows");
        fs::create_dir_all(platform_dir.join("Engine")).unwrap();
        fs::write(platform_dir.join("Game.exe"), b"exe").unwrap();
        fs::write(picked.join("desktop.ini"), b"").unwrap();

        assert_eq!(find_archived_target_dir(&picked, "Win64", false), Some(platform_dir.clone()));
        assert_eq!(
            find_archived_target_dir(&picked.join("Game-Win64Shipping"), "Win64", false),
            Some(platform_dir.clone())
        );
        assert_eq!(find_archived_target_dir(&platform_dir, "Win64", false), Some(platform_dir.clone()));

        // Two builds side by side are ambiguous, so the picked folder is kept.
        fs::create_dir_all(root.join("Game-Win64Development").join("Windows")).unwrap();
        assert_eq!(find_archived_target_dir(&root, "Win64", false), Some(root.clone()));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn ubt_progress_parser_extracts_percentage() {
        let parsed = parse_ubt_progress_line("[12/48] Compile MyCharacter.cpp").unwrap();
        assert!(parsed.0 >= 25 && parsed.0 <= 35);
        assert!(parsed.1.contains("[12/48]"));
        assert!(parse_ubt_progress_line("Building 48 actions...").is_none());
        assert!(parse_ubt_progress_line("[0/0] Invalid").is_none());
    }

    #[test]
    fn cpp_staleness_detects_missing_or_outdated_editor_binaries() {
        let dir = std::env::temp_dir().join(format!(
            "ubs_cpp_stale_{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(dir.join("Source").join("Game")).unwrap();
        fs::write(dir.join("Source").join("Game").join("Actor.cpp"), "// v1").unwrap();

        // Blueprint-only projects never need C++ compile
        assert!(!project_needs_cpp_compile(&dir, false));
        // Missing Binaries/Win64 triggers compile
        assert!(project_needs_cpp_compile(&dir, true));

        // Add up-to-date Editor DLL after a short wait
        std::thread::sleep(Duration::from_millis(50));
        fs::create_dir_all(dir.join("Binaries").join("Win64")).unwrap();
        fs::write(
            dir.join("Binaries").join("Win64").join("UnrealEditor-Game.dll"),
            b"dll",
        )
        .unwrap();
        assert!(!project_needs_cpp_compile(&dir, true));

        // Modifying source > 2s later marks project as stale
        let old_time = SystemTime::now() - Duration::from_secs(10);
        let dll_path = dir.join("Binaries").join("Win64").join("UnrealEditor-Game.dll");
        let file = fs::OpenOptions::new().write(true).open(&dll_path).unwrap();
        let _ = file.set_modified(old_time);
        fs::write(dir.join("Source").join("Game").join("Actor.cpp"), "// v2").unwrap();
        assert!(project_needs_cpp_compile(&dir, true));

        let _ = fs::remove_dir_all(&dir);
    }
}

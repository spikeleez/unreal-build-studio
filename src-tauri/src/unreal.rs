use crate::models::{
    EngineInstallation, IdeInstallation, IdeKind, MapSelectionMode, ProjectInspection,
    UnrealBuildConfig,
};
use std::path::{Path, PathBuf};
use std::process::Command;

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

    let assoc = project_association.trim();
    if !assoc.is_empty() {
        if let Some(found) = engines.iter().find(|e| {
            e.id.eq_ignore_ascii_case(assoc)
                || e.version.starts_with(assoc)
                || format!("{}.{}", e.major_version, e.minor_version) == assoc
        }) {
            return Some(found);
        }
    }

    engines.first()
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

pub fn find_archived_target_dir(archive_dir: &Path, platform: &str, is_server: bool) -> Option<PathBuf> {
    if !archive_dir.exists() {
        return None;
    }
    archived_dir_candidates(platform, is_server)
        .into_iter()
        .map(|name| archive_dir.join(name))
        .find(|p| p.is_dir())
        .or_else(|| Some(archive_dir.to_path_buf()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn server_depot_prefers_server_folder_on_shared_platform() {
        assert_eq!(archived_dir_candidates("Win64", true)[0], "WindowsServer");
        assert_eq!(archived_dir_candidates("Win64", false)[0], "Windows");
        assert!(!archived_dir_candidates("Win64", false).contains(&"WindowsServer".to_string()));
        assert_eq!(archived_dir_candidates("Linux", true)[0], "LinuxServer");
        assert_eq!(archived_dir_candidates("Android", true)[0], "AndroidServer");
    }
}

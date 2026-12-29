use crate::git_ops;
use crate::models::{
    DiscoveredMap, DiscoveredUnrealProject, EngineInstallation, HubProjectQuickInfo,
    IdeInstallation, IdeKind, ProjectEngineKind, ProjectInspection, SteamSdkInfo,
    UnrealTargetInfo,
};
use crate::repo_config;
use crate::steam_session::SavedLogins;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use walkdir::{DirEntry, WalkDir};
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
use winreg::RegKey;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const GAME_PLATFORMS: [&str; 3] = ["Win64", "Linux", "Android"];

#[derive(Deserialize)]
struct BuildVersionJson {
    #[serde(rename = "MajorVersion")]
    major_version: Option<u32>,
    #[serde(rename = "MinorVersion")]
    minor_version: Option<u32>,
    #[serde(rename = "PatchVersion")]
    patch_version: Option<u32>,
    #[serde(rename = "Changelist")]
    changelist: Option<u64>,
    #[serde(rename = "BranchName")]
    branch_name: Option<String>,
}

#[derive(Deserialize)]
struct LauncherInstalledDat {
    #[serde(rename = "InstallationList")]
    installation_list: Option<Vec<LauncherInstalledItem>>,
}

#[derive(Deserialize)]
struct LauncherInstalledItem {
    #[serde(rename = "InstallLocation")]
    install_location: Option<String>,
    #[serde(rename = "AppName")]
    app_name: Option<String>,
}

#[derive(Deserialize)]
struct UprojectJson {
    #[serde(rename = "EngineAssociation")]
    engine_association: Option<String>,
}

#[derive(Deserialize)]
struct VsWhereItem {
    #[serde(rename = "displayName")]
    display_name: Option<String>,
    #[serde(rename = "productPath")]
    product_path: Option<String>,
    #[serde(rename = "installationPath")]
    installation_path: Option<String>,
}

fn normalize_path_key(p: &Path) -> String {
    crate::path_keys::normalize_path_key(&p.to_string_lossy())
}

/// A platform the engine cannot compile games for has no target file for it.
fn installed_game_platforms(engine_dir: &Path) -> Vec<String> {
    let binaries = engine_dir.join("Engine").join("Binaries");
    GAME_PLATFORMS
        .iter()
        .filter(|platform| binaries.join(platform).join("UnrealGame.target").is_file())
        .map(|platform| platform.to_string())
        .collect()
}

/// `is_registered_by_launcher` comes from the lists the launcher keeps. Its installs also carry a `.egstore`
/// folder, which finds the ones added by hand.
fn read_engine_entry(
    id: String,
    dir: PathBuf,
    source: &str,
    is_registered_by_launcher: bool,
) -> Option<EngineInstallation> {
    let run_uat = dir
        .join("Engine")
        .join("Build")
        .join("BatchFiles")
        .join("RunUAT.bat");
    if !run_uat.exists() {
        return None;
    }

    let version_file = dir.join("Engine").join("Build").join("Build.version");
    let mut major = 0u32;
    let mut minor = 0u32;
    let mut patch = 0u32;
    let mut changelist = 0u64;
    let mut branch_name = String::new();

    if let Ok(raw) = fs::read_to_string(&version_file) {
        if let Ok(parsed) = serde_json::from_str::<BuildVersionJson>(&raw) {
            major = parsed.major_version.unwrap_or(0);
            minor = parsed.minor_version.unwrap_or(0);
            patch = parsed.patch_version.unwrap_or(0);
            changelist = parsed.changelist.unwrap_or(0);
            branch_name = parsed.branch_name.unwrap_or_default();
        }
    }

    let version = if major > 0 {
        format!("{major}.{minor}.{patch}")
    } else {
        id.clone()
    };

    let name = if major > 0 {
        format!("Unreal Engine {version}")
    } else {
        format!("Unreal Engine ({id})")
    };

    // An engine compiled from source can sit in any folder, but only installed builds have this file.
    let is_installed_build = dir
        .join("Engine")
        .join("Build")
        .join("InstalledBuild.txt")
        .is_file();
    let is_from_launcher = is_registered_by_launcher || dir.join(".egstore").is_dir();

    Some(EngineInstallation {
        id,
        name,
        version,
        major_version: major,
        minor_version: minor,
        patch_version: patch,
        changelist,
        branch_name,
        install_dir: dir.to_string_lossy().to_string(),
        source: source.to_string(),
        is_valid: true,
        is_launcher: is_installed_build && is_from_launcher,
        game_platforms: installed_game_platforms(&dir),
    })
}

pub fn discover_unreal_engines(custom_paths: &[String]) -> Vec<EngineInstallation> {
    let mut candidates: Vec<(String, PathBuf, &str)> = Vec::new();
    let mut launcher_dirs: HashSet<String> = HashSet::new();

    // 1. HKCU\SOFTWARE\Epic Games\Unreal Engine\Builds
    if let Ok(hkcu_builds) =
        RegKey::predef(HKEY_CURRENT_USER).open_subkey("SOFTWARE\\Epic Games\\Unreal Engine\\Builds")
    {
        for item in hkcu_builds.enum_values().flatten() {
            let (name, val) = item;
            let path_str = val.to_string();
            if !path_str.trim().is_empty() {
                candidates.push((name, PathBuf::from(path_str), "registry"));
            }
        }
    }

    // 2. HKLM\SOFTWARE\EpicGames\Unreal Engine\*
    if let Ok(hklm_ue) =
        RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey("SOFTWARE\\EpicGames\\Unreal Engine")
    {
        for sub_name in hklm_ue.enum_keys().flatten() {
            if let Ok(sub) = hklm_ue.open_subkey(&sub_name) {
                if let Ok(dir) = sub.get_value::<String, _>("InstalledDirectory") {
                    launcher_dirs.insert(normalize_path_key(Path::new(&dir)));
                    candidates.push((sub_name, PathBuf::from(dir), "registry"));
                }
            }
        }
    }

    // 3. C:\ProgramData\Epic\UnrealEngineLauncher\LauncherInstalled.dat
    let launcher_dat = PathBuf::from("C:\\ProgramData\\Epic\\UnrealEngineLauncher\\LauncherInstalled.dat");
    if let Ok(raw) = fs::read_to_string(&launcher_dat) {
        if let Ok(parsed) = serde_json::from_str::<LauncherInstalledDat>(&raw) {
            for item in parsed.installation_list.unwrap_or_default() {
                if let (Some(loc), Some(app)) = (item.install_location, item.app_name) {
                    if app.starts_with("UE_") {
                        let id = app.trim_start_matches("UE_").to_string();
                        launcher_dirs.insert(normalize_path_key(Path::new(&loc)));
                        candidates.push((id, PathBuf::from(loc), "launcher"));
                    }
                }
            }
        }
    }

    // 4. Common Epic Games folders across C..F
    for base in [
        "C:\\Program Files\\Epic Games",
        "D:\\Epic Games",
        "D:\\EpicGames",
        "E:\\Epic Games",
        "E:\\EpicGames",
        "F:\\Epic Games",
        "F:\\EpicGames",
    ] {
        if let Ok(entries) = fs::read_dir(base) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir() {
                    let fname = entry.file_name().to_string_lossy().to_string();
                    let id = fname.trim_start_matches("UE_").to_string();
                    candidates.push((id, p, "launcher"));
                }
            }
        }
    }

    // 5. Custom user paths
    for c in custom_paths {
        let p = PathBuf::from(c);
        let id = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("Custom")
            .trim_start_matches("UE_")
            .to_string();
        candidates.push((id, p, "custom"));
    }

    let mut seen = HashSet::new();
    let mut engines = Vec::new();

    for (id, dir, src) in candidates {
        let key = normalize_path_key(&dir);
        if seen.contains(&key) {
            continue;
        }
        if let Some(inst) = read_engine_entry(id, dir, src, launcher_dirs.contains(&key)) {
            seen.insert(key);
            engines.push(inst);
        }
    }

    engines.sort_by(|a, b| {
        (b.major_version, b.minor_version, b.patch_version)
            .cmp(&(a.major_version, a.minor_version, a.patch_version))
            .then_with(|| a.name.cmp(&b.name))
    });

    engines
}

pub fn discover_ides(custom_ides: &[IdeInstallation]) -> Vec<IdeInstallation> {
    let mut ides = Vec::new();
    let mut seen_paths = HashSet::new();

    // 1. JetBrains Rider
    let mut rider_candidates = Vec::new();
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let direct = PathBuf::from(&local_app)
            .join("Programs")
            .join("Rider")
            .join("bin")
            .join("rider64.exe");
        rider_candidates.push(direct);

        let toolbox_rider = PathBuf::from(&local_app)
            .join("JetBrains")
            .join("Toolbox")
            .join("apps")
            .join("Rider");
        if toolbox_rider.exists() {
            for entry in WalkDir::new(toolbox_rider).max_depth(4).into_iter().flatten() {
                if entry.file_name().to_string_lossy().eq_ignore_ascii_case("rider64.exe") {
                    rider_candidates.push(entry.into_path());
                }
            }
        }
    }
    if let Ok(pf) = std::env::var("ProgramFiles") {
        let jb = PathBuf::from(pf).join("JetBrains");
        if jb.exists() {
            for entry in WalkDir::new(jb).max_depth(3).into_iter().flatten() {
                if entry.file_name().to_string_lossy().eq_ignore_ascii_case("rider64.exe") {
                    rider_candidates.push(entry.into_path());
                }
            }
        }
    }
    for r in rider_candidates {
        if r.exists() {
            let key = normalize_path_key(&r);
            if seen_paths.insert(key) {
                ides.push(IdeInstallation {
                    id: "detected-rider".to_string(),
                    name: "JetBrains Rider".to_string(),
                    kind: IdeKind::Rider,
                    executable_path: r.to_string_lossy().to_string(),
                    args_template: "\"{uproject}\"".to_string(),
                    detected: true,
                });
                break;
            }
        }
    }

    // 2. Visual Studio via vswhere.exe
    let vswhere = PathBuf::from("C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe");
    if vswhere.exists() {
        let mut cmd = Command::new(&vswhere);
        cmd.args(["-all", "-format", "json", "-utf8"]);
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);
        if let Ok(out) = cmd.output()
        {
            if out.status.success() {
                if let Ok(items) = serde_json::from_slice::<Vec<VsWhereItem>>(&out.stdout) {
                    for (idx, item) in items.into_iter().enumerate() {
                        let exe = item.product_path.unwrap_or_else(|| {
                            item.installation_path
                                .as_deref()
                                .map(|p| format!("{p}\\Common7\\IDE\\devenv.exe"))
                                .unwrap_or_default()
                        });
                        if !exe.is_empty() && Path::new(&exe).exists() {
                            let key = normalize_path_key(Path::new(&exe));
                            if seen_paths.insert(key) {
                                ides.push(IdeInstallation {
                                    id: format!("detected-vs-{idx}"),
                                    name: item
                                        .display_name
                                        .unwrap_or_else(|| "Visual Studio".to_string()),
                                    kind: IdeKind::VisualStudio,
                                    executable_path: exe,
                                    args_template: "\"{sln}\"".to_string(),
                                    detected: true,
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    // 3. Visual Studio Code
    let mut vscode_candidates = Vec::new();
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        vscode_candidates.push(
            PathBuf::from(local_app)
                .join("Programs")
                .join("Microsoft VS Code")
                .join("Code.exe"),
        );
    }
    vscode_candidates.push(PathBuf::from("C:\\Program Files\\Microsoft VS Code\\Code.exe"));
    for c in vscode_candidates {
        if c.exists() {
            let key = normalize_path_key(&c);
            if seen_paths.insert(key) {
                ides.push(IdeInstallation {
                    id: "detected-vscode".to_string(),
                    name: "Visual Studio Code".to_string(),
                    kind: IdeKind::VsCode,
                    executable_path: c.to_string_lossy().to_string(),
                    args_template: "\"{projectDir}\"".to_string(),
                    detected: true,
                });
                break;
            }
        }
    }

    // 4. Custom user IDEs
    for custom in custom_ides {
        ides.push(custom.clone());
    }

    ides
}

fn read_ini_values(path: &Path) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Ok(raw) = fs::read_to_string(path) {
        for line in raw.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with(';') || trimmed.starts_with('[') {
                continue;
            }
            if let Some((k, v)) = trimmed.split_once('=') {
                map.insert(k.trim().to_string(), v.trim().to_string());
            }
        }
    }
    map
}

fn normalize_map_package(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some((pkg, _asset)) = trimmed.split_once('.') {
        pkg.to_string()
    } else {
        trimmed.to_string()
    }
}

fn is_ignored_dir(entry: &DirEntry) -> bool {
    if !entry.file_type().is_dir() {
        return false;
    }
    let name = entry.file_name().to_string_lossy();
    matches!(
        name.as_ref(),
        "Saved" | "Intermediate" | "DerivedDataCache" | "Binaries" | ".git" | ".vs" | ".idea"
    )
}

fn find_plugin_name_for_content_dir(content_dir: &Path, plugins_root: &Path) -> Option<String> {
    let mut cur = content_dir.parent();
    while let Some(dir) = cur {
        if dir == plugins_root {
            break;
        }
        if let Ok(entries) = fs::read_dir(dir) {
            for e in entries.flatten() {
                let p = e.path();
                if p.extension().and_then(|s| s.to_str()) == Some("uplugin") {
                    return p
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .map(|s| s.to_string());
                }
            }
        }
        cur = dir.parent();
    }
    None
}

fn scan_umap_folder(
    content_dir: &Path,
    mount_prefix: &str,
    plugin_name: Option<String>,
    default_game_map: &str,
    editor_startup_map: &str,
    out: &mut Vec<DiscoveredMap>,
) {
    if !content_dir.exists() {
        return;
    }
    for entry in WalkDir::new(content_dir)
        .into_iter()
        .filter_entry(|e| !is_ignored_dir(e))
        .flatten()
    {
        let p = entry.path();
        if p.is_file() && p.extension().and_then(|s| s.to_str()) == Some("umap") {
            if let Ok(rel) = p.strip_prefix(content_dir) {
                let mut rel_str = rel.to_string_lossy().replace('\\', "/");
                if let Some(stripped) = rel_str.strip_suffix(".umap") {
                    rel_str = stripped.to_string();
                }
                let package_path = format!("{mount_prefix}/{rel_str}");
                let name = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("Map")
                    .to_string();
                out.push(DiscoveredMap {
                    name,
                    is_default_game_map: package_path.eq_ignore_ascii_case(default_game_map),
                    is_editor_startup_map: package_path.eq_ignore_ascii_case(editor_startup_map),
                    package_path,
                    disk_path: p.to_string_lossy().to_string(),
                    plugin_name: plugin_name.clone(),
                });
            }
        }
    }
}

struct UprojectBasics {
    upath: PathBuf,
    project_dir: PathBuf,
    project_name: String,
    display_name: String,
    engine_association: String,
    has_cpp_source: bool,
    targets: Vec<UnrealTargetInfo>,
    default_game_map: String,
    editor_startup_map: String,
    ini_project_version: String,
    sln_path: Option<String>,
    git_repo_root: Option<String>,
    thumbnail_data_url: Option<String>,
}

fn discover_project_thumbnail(project_dir: &Path, project_name: &str) -> Option<String> {
    // Only honor explicit Project Settings thumbnail PNG/JPG stored right next to the .uproject
    // (ignores Saved/AutoScreenshot.* viewport captures and generic engine boilerplate icons).
    let candidates = [
        (project_dir.join(format!("{project_name}.png")), "image/png"),
        (project_dir.join(format!("{project_name}.jpg")), "image/jpeg"),
        (project_dir.join(format!("{project_name}.jpeg")), "image/jpeg"),
    ];
    for (path, mime) in candidates {
        if let Ok(meta) = fs::metadata(&path) {
            if meta.is_file() && meta.len() > 0 && meta.len() <= 750_000 {
                if let Ok(bytes) = fs::read(&path) {
                    let b64 = git_ops::base64_encode(&bytes);
                    return Some(format!("data:{mime};base64,{b64}"));
                }
            }
        }
    }
    None
}

fn read_uproject_basics(uproject_path: &str) -> Result<UprojectBasics, String> {
    let upath = PathBuf::from(uproject_path);
    if !upath.exists() {
        return Err(format!("Arquivo .uproject não encontrado: {uproject_path}"));
    }
    let project_dir = upath
        .parent()
        .ok_or_else(|| "Diretório do projeto inválido".to_string())?
        .to_path_buf();

    let project_name = upath
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("UnrealProject")
        .to_string();

    let raw_uproj =
        fs::read_to_string(&upath).map_err(|e| format!("Erro lendo .uproject: {e}"))?;
    let uproj_json: UprojectJson =
        serde_json::from_str(&raw_uproj).map_err(|e| format!("Erro parseando .uproject: {e}"))?;
    let engine_association = uproj_json.engine_association.unwrap_or_default();

    let default_engine_ini = read_ini_values(&project_dir.join("Config").join("DefaultEngine.ini"));
    let default_game_ini = read_ini_values(&project_dir.join("Config").join("DefaultGame.ini"));

    let display_name = default_game_ini
        .get("ProjectName")
        .cloned()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| project_name.clone());
    let ini_project_version = default_game_ini
        .get("ProjectVersion")
        .cloned()
        .unwrap_or_else(|| "0.1.0".to_string());

    let default_game_map = default_engine_ini
        .get("GameDefaultMap")
        .map(|s| normalize_map_package(s))
        .unwrap_or_default();
    let editor_startup_map = default_engine_ini
        .get("EditorStartupMap")
        .map(|s| normalize_map_package(s))
        .unwrap_or_default();

    // Targets from Source/*.Target.cs
    let source_dir = project_dir.join("Source");
    let has_cpp_source = source_dir.exists();
    let mut targets = Vec::new();
    if has_cpp_source {
        if let Ok(entries) = fs::read_dir(&source_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                let fname = entry.file_name().to_string_lossy().to_string();
                if p.is_file() && fname.ends_with(".Target.cs") {
                    let target_name = fname.trim_end_matches(".Target.cs").to_string();
                    let content = fs::read_to_string(&p).unwrap_or_default();
                    let target_type = if content.contains("TargetType.Editor") {
                        "Editor"
                    } else if content.contains("TargetType.Server") {
                        "Server"
                    } else if content.contains("TargetType.Client") {
                        "Client"
                    } else if content.contains("TargetType.Program") {
                        "Program"
                    } else {
                        "Game"
                    };
                    targets.push(UnrealTargetInfo {
                        name: target_name,
                        target_type: target_type.to_string(),
                    });
                }
            }
        }
    }

    // Solution file
    let mut sln_path = None;
    let candidate_sln = project_dir.join(format!("{project_name}.sln"));
    if candidate_sln.exists() {
        sln_path = Some(candidate_sln.to_string_lossy().to_string());
    } else if let Ok(entries) = fs::read_dir(&project_dir) {
        for e in entries.flatten() {
            let p = e.path();
            if matches!(p.extension().and_then(|s| s.to_str()), Some("sln") | Some("slnx")) {
                sln_path = Some(p.to_string_lossy().to_string());
                break;
            }
        }
    }

    // Git root
    let mut git_cmd = Command::new("git");
    git_cmd.env("GIT_OPTIONAL_LOCKS", "0");
    git_cmd.args(["-C", &project_dir.to_string_lossy(), "rev-parse", "--show-toplevel"]);
    #[cfg(windows)]
    git_cmd.creation_flags(CREATE_NO_WINDOW);
    let git_repo_root = git_cmd
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().replace('/', "\\"));

    let thumbnail_data_url = discover_project_thumbnail(&project_dir, &project_name);

    Ok(UprojectBasics {
        upath,
        project_dir,
        project_name,
        display_name,
        engine_association,
        has_cpp_source,
        targets,
        default_game_map,
        editor_startup_map,
        ini_project_version,
        sln_path,
        git_repo_root,
        thumbnail_data_url,
    })
}

pub fn inspect_hub_project_quick(uproject_path: &str) -> Result<HubProjectQuickInfo, String> {
    let basics = read_uproject_basics(uproject_path)?;
    let git = git_ops::inspect_git_quick(&basics.project_dir).unwrap_or_default();

    let repo_cfg_path = repo_config::locate_repo_config_path(uproject_path)
        .map(|p| p.to_string_lossy().to_string());

    Ok(HubProjectQuickInfo {
        uproject_path: basics.upath.to_string_lossy().to_string(),
        project_dir: basics.project_dir.to_string_lossy().to_string(),
        project_name: basics.project_name,
        display_name: basics.display_name,
        engine_association: basics.engine_association,
        has_cpp_source: basics.has_cpp_source,
        targets: basics.targets,
        ini_project_version: basics.ini_project_version,
        sln_path: basics.sln_path,
        git_repo_root: basics.git_repo_root,
        git_branch: git.branch,
        git_default_branch: git.default_branch,
        git_dirty: git.is_dirty,
        github_owner_repo: git.github_owner_repo,
        thumbnail_data_url: basics.thumbnail_data_url,
        has_repo_config: repo_cfg_path.is_some(),
        repo_config_path: repo_cfg_path,
    })
}

pub fn inspect_uproject(uproject_path: &str) -> Result<ProjectInspection, String> {
    let basics = read_uproject_basics(uproject_path)?;

    // Discover .umap files across Content/ and Plugins/**/Content/
    let mut maps = Vec::new();
    scan_umap_folder(
        &basics.project_dir.join("Content"),
        "/Game",
        None,
        &basics.default_game_map,
        &basics.editor_startup_map,
        &mut maps,
    );

    let plugins_dir = basics.project_dir.join("Plugins");
    if plugins_dir.exists() {
        for entry in WalkDir::new(&plugins_dir)
            .into_iter()
            .filter_entry(|e| !is_ignored_dir(e))
            .flatten()
        {
            let p = entry.path();
            if p.is_dir() && p.file_name().and_then(|s| s.to_str()) == Some("Content") {
                if let Some(plugin_name) = find_plugin_name_for_content_dir(p, &plugins_dir) {
                    let prefix = format!("/{plugin_name}");
                    scan_umap_folder(
                        p,
                        &prefix,
                        Some(plugin_name),
                        &basics.default_game_map,
                        &basics.editor_startup_map,
                        &mut maps,
                    );
                }
            }
        }
    }

    maps.sort_by(|a, b| {
        b.is_default_game_map
            .cmp(&a.is_default_game_map)
            .then_with(|| a.plugin_name.is_some().cmp(&b.plugin_name.is_some()))
            .then_with(|| a.package_path.cmp(&b.package_path))
    });

    Ok(ProjectInspection {
        uproject_path: basics.upath.to_string_lossy().to_string(),
        project_dir: basics.project_dir.to_string_lossy().to_string(),
        project_name: basics.project_name,
        display_name: basics.display_name,
        engine_association: basics.engine_association,
        has_cpp_source: basics.has_cpp_source,
        targets: basics.targets,
        maps,
        ini_project_version: basics.ini_project_version,
        sln_path: basics.sln_path,
        git_repo_root: basics.git_repo_root,
        thumbnail_data_url: basics.thumbnail_data_url,
        config_variants: crate::config_variants::discover_config_variants(
            &basics.project_dir,
            &crate::config_variants::OverlayRegistry::default(),
        ),
    })
}

pub fn inspect_steam_sdk(input_path: &str) -> SteamSdkInfo {
    let trimmed = input_path.trim();
    if trimmed.is_empty() {
        return SteamSdkInfo {
            valid: false,
            input_path: String::new(),
            sdk_root: String::new(),
            content_builder_path: String::new(),
            steam_cmd_path: String::new(),
            scripts_path: String::new(),
            output_path: String::new(),
            sdk_version: String::new(),
            has_cached_session: false,
            cached_accounts: Vec::new(),
            error: Some("Caminho do Steam SDK não informado.".to_string()),
        };
    }

    let p = PathBuf::from(trimmed);
    // Support: <SDK>, <SDK>/tools, <SDK>/tools/ContentBuilder, <SDK>/tools/ContentBuilder/builder
    let content_builder = if p.join("builder").join("steamcmd.exe").exists() {
        p.clone()
    } else if p.join("steamcmd.exe").exists() {
        p.parent().map(|x| x.to_path_buf()).unwrap_or_else(|| p.clone())
    } else if p
        .join("ContentBuilder")
        .join("builder")
        .join("steamcmd.exe")
        .exists()
    {
        p.join("ContentBuilder")
    } else if p
        .join("tools")
        .join("ContentBuilder")
        .join("builder")
        .join("steamcmd.exe")
        .exists()
    {
        p.join("tools").join("ContentBuilder")
    } else {
        return SteamSdkInfo {
            valid: false,
            input_path: trimmed.to_string(),
            sdk_root: trimmed.to_string(),
            content_builder_path: String::new(),
            steam_cmd_path: String::new(),
            scripts_path: String::new(),
            output_path: String::new(),
            sdk_version: String::new(),
            has_cached_session: false,
            cached_accounts: Vec::new(),
            error: Some(
                "Não foi encontrado tools\\ContentBuilder\\builder\\steamcmd.exe neste diretório."
                    .to_string(),
            ),
        };
    };

    let sdk_root = content_builder
        .parent()
        .and_then(|t| t.parent())
        .map(|r| r.to_path_buf())
        .unwrap_or_else(|| content_builder.clone());

    let steam_cmd = content_builder.join("builder").join("steamcmd.exe");
    let scripts_path = content_builder.join("scripts");
    let output_path = content_builder.join("output");

    // Parse SDK version from Readme.txt
    let mut sdk_version = "Desconhecida".to_string();
    let readme_path = sdk_root.join("Readme.txt");
    if let Ok(raw) = fs::read_to_string(&readme_path) {
        for line in raw.lines().take(40) {
            let t = line.trim();
            if t.starts_with('v') && t.chars().nth(1).map(|c| c.is_ascii_digit()).unwrap_or(false) {
                sdk_version = t.to_string();
                break;
            }
        }
    }

    let saved_logins = SavedLogins::load(&content_builder);

    SteamSdkInfo {
        valid: steam_cmd.exists(),
        input_path: trimmed.to_string(),
        sdk_root: sdk_root.to_string_lossy().to_string(),
        content_builder_path: content_builder.to_string_lossy().to_string(),
        steam_cmd_path: steam_cmd.to_string_lossy().to_string(),
        scripts_path: scripts_path.to_string_lossy().to_string(),
        output_path: output_path.to_string_lossy().to_string(),
        sdk_version,
        has_cached_session: saved_logins.has_session(),
        cached_accounts: saved_logins.account_names(),
        error: None,
    }
}

fn match_engine_for_association(
    engines: &[EngineInstallation],
    association: &str,
) -> Option<String> {
    engines
        .iter()
        .find(|e| crate::unreal::engine_matches_association(e, association))
        .map(|e| e.id.clone())
}

/// A project kept inside the folder of an engine has no association, because it always uses that
/// engine.
fn find_enclosing_engine<'a>(
    engines: &'a [EngineInstallation],
    uproject_path: &Path,
) -> Option<&'a EngineInstallation> {
    let project_key = normalize_path_key(uproject_path);
    engines.iter().find(|engine| {
        let engine_key = crate::path_keys::normalize_path_key(&engine.install_dir);
        !engine_key.is_empty() && project_key.starts_with(&format!("{engine_key}\\"))
    })
}

/// Launcher installs are associated by version ("5.4"); anything else (empty for projects
/// inside an engine tree, a `{GUID}` for registered source builds) is a source engine.
pub fn classify_engine_association(association: &str) -> ProjectEngineKind {
    let assoc = association.trim();
    let mut parts = assoc.split('.');
    let is_version = matches!(
        (parts.next(), parts.next()),
        (Some(major), Some(minor))
            if !major.is_empty()
                && !minor.is_empty()
                && major.chars().all(|c| c.is_ascii_digit())
                && minor.chars().all(|c| c.is_ascii_digit())
    ) && parts.all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()));
    if is_version {
        ProjectEngineKind::Launcher
    } else {
        ProjectEngineKind::Source
    }
}

pub fn parse_editor_settings_ini_paths(raw: &str) -> (Vec<PathBuf>, Vec<PathBuf>) {
    let mut uproject_files = Vec::new();
    let mut search_dirs = Vec::new();

    for line in raw.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("RecentlyOpenedProjectFiles=") {
            let val = rest.trim().trim_matches('"');
            if !val.is_empty() {
                uproject_files.push(PathBuf::from(val));
            }
        } else if let Some(rest) = trimmed.strip_prefix("CreatedProjectPaths=") {
            let val = rest.trim().trim_matches('"');
            if !val.is_empty() {
                search_dirs.push(PathBuf::from(val));
            }
        }
    }

    (uproject_files, search_dirs)
}

fn should_skip_project_scan_dir(entry: &DirEntry) -> bool {
    if entry.depth() == 0 {
        return false;
    }
    if !entry.file_type().is_dir() {
        return false;
    }
    let name = entry.file_name().to_string_lossy();
    matches!(
        name.to_ascii_lowercase().as_str(),
        "engine"
            | "intermediate"
            | "saved"
            | "binaries"
            | "deriveddatacache"
            | "content"
            | "plugins"
            | "source"
            | ".git"
            | ".vs"
            | ".idea"
            | "node_modules"
            | "builds"
    )
}

fn inspect_discovered_uproject(
    upath: &Path,
    engines: &[EngineInstallation],
) -> Option<DiscoveredUnrealProject> {
    if !upath.is_file() {
        return None;
    }
    let ext = upath.extension()?.to_str()?;
    if !ext.eq_ignore_ascii_case("uproject") {
        return None;
    }
    let project_dir = upath.parent()?;
    let project_name = upath.file_stem()?.to_string_lossy().to_string();
    let raw_uproj = fs::read_to_string(upath).ok()?;
    let uproj_json: UprojectJson = serde_json::from_str(&raw_uproj).ok()?;
    let engine_association = uproj_json.engine_association.unwrap_or_default();

    let default_game_ini = read_ini_values(&project_dir.join("Config").join("DefaultGame.ini"));
    let display_name = default_game_ini
        .get("ProjectName")
        .cloned()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| project_name.clone());

    let has_cpp_source = project_dir.join("Source").exists();
    let matched_engine_id = if engine_association.trim().is_empty() {
        find_enclosing_engine(engines, upath).map(|e| e.id.clone())
    } else {
        match_engine_for_association(engines, &engine_association)
    };
    let has_repo_config = repo_config::locate_repo_config_path(&upath.to_string_lossy()).is_some();
    let engine_kind = classify_engine_association(&engine_association);

    Some(DiscoveredUnrealProject {
        uproject_path: upath.to_string_lossy().replace('/', "\\"),
        project_dir: project_dir.to_string_lossy().replace('/', "\\"),
        project_name,
        display_name,
        engine_association,
        has_cpp_source,
        matched_engine_id,
        has_repo_config,
        engine_kind,
    })
}

pub fn discover_unreal_projects(
    engines: &[EngineInstallation],
    extra_search_roots: &[String],
) -> Vec<DiscoveredUnrealProject> {
    let mut candidate_uprojects: Vec<PathBuf> = Vec::new();
    let mut scan_roots: Vec<PathBuf> = Vec::new();

    // 1. Unreal Engine EditorSettings.ini recent project paths & created project folders
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let ue_local = PathBuf::from(&local_app).join("UnrealEngine");
        if let Ok(entries) = fs::read_dir(&ue_local) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_dir() {
                    continue;
                }
                for config_flavor in ["WindowsEditor", "Windows"] {
                    let ini = p
                        .join("Saved")
                        .join("Config")
                        .join(config_flavor)
                        .join("EditorSettings.ini");
                    if let Ok(raw) = fs::read_to_string(&ini) {
                        let (files, dirs) = parse_editor_settings_ini_paths(&raw);
                        candidate_uprojects.extend(files);
                        scan_roots.extend(dirs);
                    }
                }
            }
        }
    }

    // 2. Common Unreal Projects folders across user profile and drives C..F
    if let Ok(user_profile) = std::env::var("USERPROFILE") {
        scan_roots.push(PathBuf::from(&user_profile).join("Documents").join("Unreal Projects"));
        scan_roots.push(PathBuf::from(&user_profile).join("Unreal Projects"));
    }
    for base in [
        "C:\\Unreal Projects",
        "D:\\Unreal Projects",
        "E:\\Unreal Projects",
        "F:\\Unreal Projects",
        "D:\\UnrealProjects",
        "E:\\UnrealProjects",
        "F:\\UnrealProjects",
    ] {
        scan_roots.push(PathBuf::from(base));
    }

    // 3. Engine folders, where source builds often keep their own projects
    scan_roots.extend(engines.iter().map(|engine| PathBuf::from(&engine.install_dir)));

    // 4. Extra search roots (e.g. parent directories of already known projects)
    for root in extra_search_roots {
        let trimmed = root.trim();
        if !trimmed.is_empty() {
            scan_roots.push(PathBuf::from(trimmed));
        }
    }

    let mut seen_roots = HashSet::new();
    for root in scan_roots {
        if !root.is_dir() {
            continue;
        }
        let root_key = normalize_path_key(&root);
        if !seen_roots.insert(root_key) {
            continue;
        }
        for entry in WalkDir::new(&root)
            .max_depth(2)
            .into_iter()
            .filter_entry(|e| !should_skip_project_scan_dir(e))
            .flatten()
        {
            if entry.file_type().is_file() {
                let path = entry.path();
                if path
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|s| s.eq_ignore_ascii_case("uproject"))
                    .unwrap_or(false)
                {
                    candidate_uprojects.push(path.to_path_buf());
                }
            }
        }
    }

    let mut seen_uprojects = HashSet::new();
    let mut results = Vec::new();
    for upath in candidate_uprojects {
        if !upath.is_file() {
            continue;
        }
        let canonical = fs::canonicalize(&upath).unwrap_or(upath);
        let clean_str = canonical.to_string_lossy();
        let clean_path = PathBuf::from(clean_str.strip_prefix("\\\\?\\").unwrap_or(&clean_str));
        let key = normalize_path_key(&clean_path);
        if !seen_uprojects.insert(key) {
            continue;
        }
        if let Some(proj) = inspect_discovered_uproject(&clean_path, engines) {
            results.push(proj);
        }
    }

    results.sort_by(|a, b| {
        a.display_name
            .to_ascii_lowercase()
            .cmp(&b.display_name.to_ascii_lowercase())
            .then_with(|| a.uproject_path.cmp(&b.uproject_path))
    });
    results
}

const FONT_STYLE_SUFFIXES: &[&str] = &[
    "regular",
    "bold",
    "italic",
    "oblique",
    "light",
    "extralight",
    "extra light",
    "ultralight",
    "thin",
    "medium",
    "semibold",
    "semi bold",
    "demibold",
    "demi bold",
    "extrabold",
    "extra bold",
    "ultrabold",
    "black",
    "heavy",
    "book",
    "roman",
    "condensed",
    "semicondensed",
    "narrow",
    "wide",
    "extended",
    "slanted",
    "variable",
];

pub fn parse_registry_font_family(value_name: &str) -> Option<String> {
    // Strip trailing "(TrueType)", "(OpenType)", "(All res)" markers
    let base = match value_name.find('(') {
        Some(idx) => value_name[..idx].trim(),
        None => value_name.trim(),
    };
    if base.is_empty() || base.contains('&') {
        return None;
    }

    let mut current = base.to_string();
    loop {
        let lower = current.to_ascii_lowercase();
        let mut trimmed = None;
        for suffix in FONT_STYLE_SUFFIXES {
            if lower.ends_with(suffix) && current.len() > suffix.len() {
                let cut = current.len() - suffix.len();
                let before = &current[..cut];
                if before.ends_with(' ') || before.ends_with('-') {
                    let candidate = before.trim_end_matches([' ', '-']).trim();
                    if !candidate.is_empty() {
                        trimmed = Some(candidate.to_string());
                        break;
                    }
                }
            }
        }
        match trimmed {
            Some(next) => current = next,
            None => break,
        }
    }

    let clean = current.trim();
    if clean.is_empty() || clean.starts_with('@') {
        return None;
    }
    Some(clean.to_string())
}

pub fn discover_system_fonts() -> Vec<String> {
    let mut seen: HashMap<String, String> = HashMap::new();
    seen.insert("inter".to_string(), "Inter".to_string());

    for root in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        if let Ok(key) = RegKey::predef(root)
            .open_subkey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts")
        {
            for (name, _) in key.enum_values().flatten() {
                if let Some(family) = parse_registry_font_family(&name) {
                    let key_lower = family.to_ascii_lowercase();
                    seen.entry(key_lower).or_insert(family);
                }
            }
        }
    }

    let mut families: Vec<String> = seen.into_values().collect();
    families.sort_by_key(|a| a.to_ascii_lowercase());
    families
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quick_inspect_finds_thumbnail_and_version() {
        let dir = std::env::temp_dir().join(format!(
            "ubs_disc_test_{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(dir.join("Saved")).unwrap();
        fs::create_dir_all(dir.join("Config")).unwrap();
        let uproj = dir.join("DemoGame.uproject");
        fs::write(&uproj, r#"{"FileVersion": 3, "EngineAssociation": "5.8"}"#).unwrap();
        fs::write(
            dir.join("Config").join("DefaultGame.ini"),
            "[/Script/EngineSettings.GeneralProjectSettings]\nProjectName=Demo Studio\nProjectVersion=1.4.2\n",
        )
        .unwrap();
        // AutoScreenshot.png alone should NOT count as a custom Project Settings icon
        fs::write(dir.join("Saved").join("AutoScreenshot.png"), b"\x89PNG\r\n\x1a\n").unwrap();

        let info_no_custom = inspect_hub_project_quick(&uproj.to_string_lossy()).unwrap();
        assert_eq!(info_no_custom.display_name, "Demo Studio");
        assert_eq!(info_no_custom.ini_project_version, "1.4.2");
        assert_eq!(info_no_custom.engine_association, "5.8");
        assert!(info_no_custom.thumbnail_data_url.is_none());

        // Explicit <ProjectName>.png placed by Project Settings IS recognized
        fs::write(dir.join("DemoGame.png"), b"\x89PNG\r\n\x1a\n").unwrap();
        let info = inspect_hub_project_quick(&uproj.to_string_lossy()).unwrap();
        assert!(info
            .thumbnail_data_url
            .as_deref()
            .unwrap_or("")
            .starts_with("data:image/png;base64,"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn parses_editor_settings_ini_and_discovers_projects_in_roots() {
        let ini = r#"
[/Script/UnrealEd.EditorSettings]
RecentlyOpenedProjectFiles=F:/Unreal Projects/EggSmash/EggSmash.uproject
RecentlyOpenedProjectFiles="D:\Games\Demo\Demo.uproject"
CreatedProjectPaths=F:/Unreal Projects
"#;
        let (files, dirs) = parse_editor_settings_ini_paths(ini);
        assert_eq!(files.len(), 2);
        assert_eq!(dirs.len(), 1);
        assert!(files[0].to_string_lossy().contains("EggSmash.uproject"));
        assert!(files[1].to_string_lossy().contains("Demo.uproject"));

        let root = std::env::temp_dir().join(format!(
            "ubs_proj_disc_{}",
            uuid::Uuid::new_v4()
        ));
        let p1 = root.join("AlphaGame");
        let p2 = root.join("BetaGame");
        fs::create_dir_all(p1.join("Source")).unwrap();
        fs::create_dir_all(p1.join("Config")).unwrap();
        fs::create_dir_all(&p2).unwrap();
        fs::write(
            p1.join("AlphaGame.uproject"),
            r#"{"FileVersion": 3, "EngineAssociation": "5.9"}"#,
        )
        .unwrap();
        fs::write(
            p1.join("Config").join("DefaultGame.ini"),
            "[/Script/EngineSettings.GeneralProjectSettings]\nProjectName=Alpha Studio\n",
        )
        .unwrap();
        fs::write(
            p2.join("BetaGame.uproject"),
            r#"{"FileVersion": 3, "EngineAssociation": "5.8"}"#,
        )
        .unwrap();

        let engines = vec![EngineInstallation {
            id: "5.9".to_string(),
            name: "Unreal Engine 5.9.0".to_string(),
            version: "5.9.0".to_string(),
            major_version: 5,
            minor_version: 9,
            patch_version: 0,
            changelist: 0,
            branch_name: String::new(),
            install_dir: "C:\\Program Files\\Epic Games\\UE_5.9".to_string(),
            source: "launcher".to_string(),
            is_valid: true,
            is_launcher: false,
            game_platforms: Vec::new(),
        }];

        let found = discover_unreal_projects(&engines, &[root.to_string_lossy().to_string()]);
        let alpha = found.iter().find(|p| p.project_name == "AlphaGame");
        let beta = found.iter().find(|p| p.project_name == "BetaGame");
        assert!(alpha.is_some());
        assert!(beta.is_some());
        assert_eq!(alpha.unwrap().display_name, "Alpha Studio");
        assert!(alpha.unwrap().has_cpp_source);
        assert_eq!(alpha.unwrap().matched_engine_id.as_deref(), Some("5.9"));
        assert!(!beta.unwrap().has_cpp_source);
        assert_eq!(beta.unwrap().matched_engine_id, None);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn only_installed_builds_of_the_launcher_count_as_launcher_engines() {
        let root = std::env::temp_dir().join(format!("ubs_launcher_{}", uuid::Uuid::new_v4()));
        let engine_dir = |name: &str, files: &[&str]| {
            let dir = root.join(name);
            for file in ["Engine/Build/BatchFiles/RunUAT.bat"].iter().chain(files) {
                let path = dir.join(file);
                fs::create_dir_all(path.parent().unwrap()).unwrap();
                fs::write(path, "").unwrap();
            }
            dir
        };
        let installed = "Engine/Build/InstalledBuild.txt";
        let read = |dir: PathBuf, registered: bool| {
            read_engine_entry("5.9".to_string(), dir, "registry", registered).unwrap()
        };

        let launcher = read(
            engine_dir("launcher", &[installed, ".egstore/a.manifest", "Engine/Binaries/Win64/UnrealGame.target"]),
            false,
        );
        assert!(launcher.is_launcher);
        assert_eq!(launcher.game_platforms, vec!["Win64"]);
        assert!(read(engine_dir("listed", &[installed]), true).is_launcher);
        assert!(!read(engine_dir("own_installed_build", &[installed]), false).is_launcher);
        assert!(!read(engine_dir("source", &[]), true).is_launcher);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn projects_inside_an_engine_folder_use_that_engine() {
        let root = std::env::temp_dir().join(format!("ubs_native_{}", uuid::Uuid::new_v4()));
        let engine_dir = root.join("UnrealEngine");
        let inside = engine_dir.join("NativeGame");
        let outside = root.join("UnrealEngineGames").join("LooseGame");
        for (dir, name) in [(&inside, "NativeGame"), (&outside, "LooseGame")] {
            fs::create_dir_all(dir).unwrap();
            fs::write(
                dir.join(format!("{name}.uproject")),
                r#"{"FileVersion": 3, "EngineAssociation": ""}"#,
            )
            .unwrap();
        }
        let engines = vec![EngineInstallation {
            id: "{E6A7C4A1-4B1C-4D5E-9F11-2C3B4A5D6E7F}".to_string(),
            name: "Unreal Engine 5.9.0".to_string(),
            version: "5.9.0".to_string(),
            major_version: 5,
            minor_version: 9,
            patch_version: 0,
            changelist: 0,
            branch_name: String::new(),
            // Discovery resolves links and short names, so the engine folder has to match that.
            install_dir: fs::canonicalize(&engine_dir)
                .unwrap()
                .to_string_lossy()
                .trim_start_matches("\\\\?\\")
                .to_string(),
            source: "registry".to_string(),
            is_valid: true,
            is_launcher: false,
            game_platforms: Vec::new(),
        }];

        let extra_root = outside.parent().unwrap().to_string_lossy().to_string();
        let found = discover_unreal_projects(&engines, &[extra_root]);
        let engine_of = |name: &str| {
            found
                .iter()
                .find(|p| p.project_name == name)
                .map(|p| p.matched_engine_id.clone())
        };
        assert_eq!(engine_of("NativeGame"), Some(Some(engines[0].id.clone())));
        assert_eq!(engine_of("LooseGame"), Some(None));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn classifies_engine_association_as_launcher_or_source() {
        assert_eq!(classify_engine_association("5.4"), ProjectEngineKind::Launcher);
        assert_eq!(classify_engine_association(" 5.10 "), ProjectEngineKind::Launcher);
        assert_eq!(classify_engine_association("4.27.2"), ProjectEngineKind::Launcher);
        assert_eq!(classify_engine_association(""), ProjectEngineKind::Source);
        assert_eq!(
            classify_engine_association("{E6A7C4A1-4B1C-4D5E-9F11-2C3B4A5D6E7F}"),
            ProjectEngineKind::Source
        );
        assert_eq!(classify_engine_association("5."), ProjectEngineKind::Source);
        assert_eq!(classify_engine_association("MyEngine"), ProjectEngineKind::Source);
    }

    #[test]
    fn parses_windows_registry_font_family_names_cleanly() {
        assert_eq!(
            parse_registry_font_family("Segoe UI Semibold Italic (TrueType)").as_deref(),
            Some("Segoe UI")
        );
        assert_eq!(
            parse_registry_font_family("JetBrains Mono Bold (TrueType)").as_deref(),
            Some("JetBrains Mono")
        );
        assert_eq!(
            parse_registry_font_family("Inter Regular (OpenType)").as_deref(),
            Some("Inter")
        );
        assert_eq!(
            parse_registry_font_family("Arial & Arial Narrow (TrueType)"),
            None
        );
    }
}

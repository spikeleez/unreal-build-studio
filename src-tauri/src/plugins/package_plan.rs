use super::models::{PluginContents, PluginDependency, PluginPackageConfig};
use crate::models::EngineInstallation;
use crate::output_mgr::sanitize_segment;
use crate::path_keys::normalize_path_key;
use std::collections::HashSet;
use std::path::{Path, PathBuf};

const PLUGINS_FOLDER: &str = "Plugins";
const STAGING_FOLDER: &str = ".ubs";
/// First Unreal with `-Dependencies` in BuildPlugin.
const DEPENDENCIES_SINCE: (u32, u32) = (5, 8);

/// `5.9` for `5.9.0`: packages of a plugin work in every patch of the engine.
fn engine_series(version: &str) -> String {
    version.split('.').take(2).collect::<Vec<_>>().join(".")
}

/// Where the package of one version of the plugin for one engine goes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PackageLayout {
    pub package_dir: PathBuf,
    pub zip_path: PathBuf,
}

impl PackageLayout {
    /// `plugin` is the name of the `.uplugin`, which is also the one its folder must have to be installed.
    pub fn new(root: &Path, plugin: &str, version: &str, engine_version: &str) -> Self {
        let version = sanitize_segment(version);
        let engine = sanitize_segment(&engine_series(engine_version));
        let version_dir = root.join(PLUGINS_FOLDER).join(plugin).join(&version);
        Self {
            package_dir: version_dir.join(format!("UE_{engine}")).join(plugin),
            zip_path: version_dir.join(format!("{plugin}_{version}_UE{engine}.zip")),
        }
    }
}

/// Folder Unreal works in. It is short because the compiler does not open paths over 260 characters, and in the
/// same drive as the package so the result only has to be moved.
pub fn staging_dir(root: &Path, run_id: &str) -> PathBuf {
    root.join(STAGING_FOLDER).join(run_id.chars().take(8).collect::<String>())
}

pub fn staging_root(root: &Path) -> PathBuf {
    root.join(STAGING_FOLDER)
}

/// Unreal erases the folder of the package and refuses these places, but only after some time.
pub fn check_output_root(root: &Path, uplugin_path: &Path, engine_dir: &Path) -> Result<(), String> {
    let key = format!("{}\\", normalize_path_key(&root.to_string_lossy()));
    let is_inside = |dir: &Path| key.starts_with(&format!("{}\\", normalize_path_key(&dir.to_string_lossy())));
    if uplugin_path.parent().is_some_and(is_inside) {
        return Err("A pasta de destino fica dentro da pasta do plugin. Escolha outra nas opções do pacote.".to_string());
    }
    if is_inside(engine_dir) {
        return Err("A pasta de destino fica dentro da Unreal Engine. Escolha outra nas opções do pacote.".to_string());
    }
    Ok(())
}

/// Platforms of the package in this engine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlatformChoice {
    pub included: Vec<String>,
    /// Chosen, but Unreal would leave them out without a word because the engine does not have them.
    pub missing: Vec<String>,
}

pub fn choose_platforms(config: &PluginPackageConfig, engine: &EngineInstallation) -> Result<PlatformChoice, String> {
    let (included, missing): (Vec<String>, Vec<String>) = config
        .platforms
        .iter()
        .cloned()
        .partition(|platform| engine.game_platforms.contains(platform));
    if included.is_empty() && !missing.is_empty() {
        return Err(format!(
            "A {} não tem {} instalado. Adicione a plataforma nas opções dela no Epic Games Launcher ou escolha outra.",
            engine.name,
            missing.join(" nem ")
        ));
    }
    Ok(PlatformChoice { included, missing })
}

/// What the plugin needs from other plugins, matched with what the engine offers.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DependencyPlan {
    pub uplugin_paths: Vec<String>,
    /// In neither place, so Unreal will probably refuse the plugin.
    pub missing: Vec<String>,
}

pub fn plan_dependencies(
    dependencies: &[PluginDependency],
    engine: &EngineInstallation,
    engine_plugins: &HashSet<String>,
) -> Result<DependencyPlan, String> {
    let mut plan = DependencyPlan::default();
    let mut unsupported = Vec::new();
    let accepts_dependencies = (engine.major_version, engine.minor_version) >= DEPENDENCIES_SINCE;
    for dependency in dependencies {
        let is_beside = !dependency.uplugin_path.is_empty();
        if is_beside && accepts_dependencies {
            plan.uplugin_paths.push(dependency.uplugin_path.clone());
        } else if !engine_plugins.contains(&dependency.name.to_lowercase()) {
            if is_beside {
                unsupported.push(dependency.name.as_str());
            } else {
                plan.missing.push(dependency.name.clone());
            }
        }
    }
    if !unsupported.is_empty() {
        return Err(format!(
            "Este plugin depende de {}, e a {} não empacota plugins que dependem de outros do projeto. Use a Unreal 5.8 ou mais nova, ou instale a dependência nessa engine.",
            unsupported.join(", "),
            engine.name
        ));
    }
    Ok(plan)
}

pub fn build_plugin_command(
    engine: &EngineInstallation,
    uplugin_path: &Path,
    package_dir: &Path,
    platforms: &[String],
    dependencies: &[String],
    config: &PluginPackageConfig,
) -> String {
    let run_uat = Path::new(&engine.install_dir)
        .join("Engine")
        .join("Build")
        .join("BatchFiles")
        .join("RunUAT.bat");
    let mut args = vec![
        format!("\"{}\"", run_uat.display()),
        "BuildPlugin".to_string(),
        format!("-Plugin=\"{}\"", uplugin_path.display()),
        format!("-Package=\"{}\"", package_dir.display()),
        if platforms.is_empty() {
            "-NoTargetPlatforms".to_string()
        } else {
            format!("-TargetPlatforms={}", platforms.join("+"))
        },
    ];
    args.extend(dependencies.iter().map(|path| format!("-Dependencies=\"{path}\"")));
    if config.strict_includes {
        args.push("-StrictIncludes".to_string());
    }
    if config.unversioned {
        args.push("-Unversioned".to_string());
    }
    args.push("-noP4".to_string());
    args.push("-utf8output".to_string());
    if !config.extra_args.trim().is_empty() {
        args.push(config.extra_args.trim().to_string());
    }
    args.join(" ")
}

/// Folders of a finished package that this kind of content leaves out.
pub fn folders_to_strip(contents: PluginContents) -> &'static [&'static str] {
    match contents {
        PluginContents::ReadyToUse => &[],
        PluginContents::SourceOnly => &["Binaries", "Intermediate"],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn engine(version: &str, platforms: &[&str]) -> EngineInstallation {
        let parts: Vec<u32> = version.split('.').map(|part| part.parse().unwrap()).collect();
        EngineInstallation {
            id: engine_series(version),
            name: format!("Unreal Engine {version}"),
            version: version.to_string(),
            major_version: parts[0],
            minor_version: parts[1],
            patch_version: parts[2],
            changelist: 0,
            branch_name: String::new(),
            install_dir: "C:\\Epic Games\\UE".to_string(),
            source: "launcher".to_string(),
            is_valid: true,
            is_launcher: true,
            game_platforms: platforms.iter().map(|platform| platform.to_string()).collect(),
        }
    }

    fn dependency(name: &str, uplugin_path: &str) -> PluginDependency {
        PluginDependency {
            name: name.to_string(),
            uplugin_path: uplugin_path.to_string(),
        }
    }

    #[test]
    fn each_version_and_engine_has_its_own_folder() {
        let layout = PackageLayout::new(Path::new("D:\\Builds"), "Dash", "1.0/beta", "5.9.0");
        let version_dir = Path::new("D:\\Builds").join("Plugins").join("Dash").join("1.0_beta");
        assert_eq!(layout.package_dir, version_dir.join("UE_5.9").join("Dash"));
        assert_eq!(layout.zip_path, version_dir.join("Dash_1.0_beta_UE5.9.zip"));
    }

    #[test]
    fn the_output_never_goes_inside_the_plugin_or_the_engine() {
        let uplugin = Path::new("D:\\Game\\Plugins\\Dash").join("Dash.uplugin");
        let check = |root: &str| check_output_root(Path::new(root), &uplugin, Path::new("C:\\UE_5.9"));
        assert!(check("D:\\Builds").is_ok());
        assert!(check("D:\\Game\\Plugins\\DashBuilds").is_ok());
        assert!(check("d:\\game\\plugins\\dash\\Out").is_err());
        assert!(check("D:\\Game\\Plugins\\Dash\\").is_err());
        assert!(check("C:\\UE_5.9\\Out").is_err());
    }

    #[test]
    fn platforms_the_engine_lacks_are_reported_and_only_fail_when_nothing_is_left() {
        let config = PluginPackageConfig {
            platforms: vec!["Win64".to_string(), "Linux".to_string()],
            ..Default::default()
        };
        let choice = choose_platforms(&config, &engine("5.9.0", &["Win64"])).unwrap();
        assert_eq!(choice.included, vec!["Win64"]);
        assert_eq!(choice.missing, vec!["Linux"]);
        assert!(choose_platforms(&config, &engine("5.9.0", &["Android"])).is_err());

        let editor_only = PluginPackageConfig { platforms: Vec::new(), ..Default::default() };
        let choice = choose_platforms(&editor_only, &engine("5.9.0", &[])).unwrap();
        assert!(choice.included.is_empty() && choice.missing.is_empty());
    }

    #[test]
    fn dependencies_beside_the_plugin_need_a_recent_engine() {
        let dependencies = [
            dependency("Core", "D:\\Game\\Plugins\\Core\\Core.uplugin"),
            dependency("GameplayAbilities", ""),
            dependency("Gone", ""),
        ];
        let engine_plugins = HashSet::from(["gameplayabilities".to_string()]);
        let plan = plan_dependencies(&dependencies, &engine("5.8.4", &[]), &engine_plugins).unwrap();
        assert_eq!(plan.uplugin_paths, vec!["D:\\Game\\Plugins\\Core\\Core.uplugin"]);
        assert_eq!(plan.missing, vec!["Gone"]);

        let error = plan_dependencies(&dependencies, &engine("5.7.4", &[]), &engine_plugins).unwrap_err();
        assert!(error.contains("Core") && !error.contains("Gone"));

        let installed_in_engine = HashSet::from(["core".to_string(), "gameplayabilities".to_string()]);
        let plan = plan_dependencies(&dependencies, &engine("5.7.4", &[]), &installed_in_engine).unwrap();
        assert!(plan.uplugin_paths.is_empty());
    }

    #[test]
    fn the_command_carries_the_choices_of_the_package() {
        let command = |platforms: &[&str], config: &PluginPackageConfig| {
            let platforms: Vec<String> = platforms.iter().map(|platform| platform.to_string()).collect();
            build_plugin_command(
                &engine("5.9.0", &[]),
                Path::new("D:\\My Game\\Dash.uplugin"),
                Path::new("D:\\Builds\\.ubs\\1a2b3c4d"),
                &platforms,
                &["D:\\Core.uplugin".to_string()],
                config,
            )
        };
        let simple = command(&["Win64", "Linux"], &PluginPackageConfig::default());
        assert!(simple.contains("RunUAT.bat\" BuildPlugin -Plugin=\"D:\\My Game\\Dash.uplugin\""));
        assert!(simple.contains("-Package=\"D:\\Builds\\.ubs\\1a2b3c4d\" -TargetPlatforms=Win64+Linux"));
        assert!(simple.contains("-Dependencies=\"D:\\Core.uplugin\""));
        assert!(!simple.contains("-StrictIncludes") && !simple.contains("-Unversioned"));

        let full = command(
            &[],
            &PluginPackageConfig {
                strict_includes: true,
                unversioned: true,
                extra_args: " -NoDeleteHostProject ".to_string(),
                ..Default::default()
            },
        );
        assert!(full.contains("-NoTargetPlatforms"));
        assert!(full.ends_with("-StrictIncludes -Unversioned -noP4 -utf8output -NoDeleteHostProject"));
    }
}

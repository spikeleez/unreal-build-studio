use crate::models::VersionConfig;
use chrono::Local;
use std::fs;
use std::path::Path;

/// A project version split into its number and its pre-release stage (dev, alpha, rc.1...).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VersionParts {
    pub base: String,
    pub stage: String,
}

impl VersionParts {
    pub fn from_config(cfg: &VersionConfig) -> Self {
        let rendered = cfg
            .version_template
            .replace("{major}", &cfg.major.to_string())
            .replace("{minor}", &cfg.minor.to_string())
            .replace("{patch}", &cfg.patch.to_string())
            .replace("{build}", &cfg.build_number.to_string());
        let base = if rendered.trim().is_empty() {
            format!("{}.{}.{}", cfg.major, cfg.minor, cfg.patch)
        } else {
            rendered
        };
        let pre = cfg.pre_release.trim();
        let stage = if pre.is_empty() || base.contains(pre) {
            String::new()
        } else {
            pre.to_string()
        };
        Self { base, stage }
    }

    pub fn full(&self) -> String {
        if self.stage.is_empty() {
            self.base.clone()
        } else {
            format!("{}-{}", self.base, self.stage)
        }
    }
}

pub fn format_version(cfg: &VersionConfig) -> String {
    VersionParts::from_config(cfg).full()
}

pub fn format_steam_description(
    cfg: &VersionConfig,
    project_name: &str,
    branch: &str,
    short_commit: &str,
    config_name: &str,
) -> String {
    let version = format_version(cfg);
    let date = Local::now().format("%Y-%m-%d %H:%M").to_string();
    let tpl = if cfg.steam_desc_template.trim().is_empty() {
        "v{version} (Build #{build}) | {branch}@{shortCommit}"
    } else {
        cfg.steam_desc_template.as_str()
    };

    tpl.replace("{version}", &version)
        .replace("{build}", &cfg.build_number.to_string())
        .replace("{project}", project_name)
        .replace("{branch}", branch)
        .replace("{shortCommit}", short_commit)
        .replace("{config}", config_name)
        .replace("{date}", &date)
}

pub fn update_default_game_ini_version(project_dir: &Path, version_str: &str) -> Result<bool, String> {
    let ini_path = project_dir.join("Config").join("DefaultGame.ini");
    if !ini_path.exists() {
        return Ok(false);
    }
    let raw = fs::read_to_string(&ini_path)
        .map_err(|e| format!("Erro lendo Config/DefaultGame.ini: {e}"))?;
    let line_ending = if raw.contains("\r\n") { "\r\n" } else { "\n" };

    let mut lines: Vec<String> = raw.lines().map(|l| l.to_string()).collect();
    let mut updated = false;
    for line in &mut lines {
        if line.trim_start().starts_with("ProjectVersion=") {
            *line = format!("ProjectVersion={version_str}");
            updated = true;
            break;
        }
    }

    if !updated {
        let section_header = "[/Script/EngineSettings.GeneralProjectSettings]";
        if let Some(pos) = lines.iter().position(|l| l.trim() == section_header) {
            lines.insert(pos + 1, format!("ProjectVersion={version_str}"));
            updated = true;
        } else {
            lines.push(String::new());
            lines.push(section_header.to_string());
            lines.push(format!("ProjectVersion={version_str}"));
            updated = true;
        }
    }

    if updated {
        let out = lines.join(line_ending) + line_ending;
        fs::write(&ini_path, out)
            .map_err(|e| format!("Erro salvando ProjectVersion em DefaultGame.ini: {e}"))?;
    }
    Ok(updated)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn version_config(template: &str, pre_release: &str) -> VersionConfig {
        VersionConfig {
            major: 1,
            minor: 2,
            patch: 3,
            build_number: 45,
            pre_release: pre_release.to_string(),
            auto_increment_build: false,
            sync_to_default_game_ini: false,
            version_template: template.to_string(),
            steam_desc_template: String::new(),
            release_notes: String::new(),
        }
    }

    #[test]
    fn version_parts_keep_stage_out_of_the_number() {
        let parts = VersionParts::from_config(&version_config("{major}.{minor}.{patch}", " dev "));
        assert_eq!(parts.base, "1.2.3");
        assert_eq!(parts.stage, "dev");
        assert_eq!(parts.full(), "1.2.3-dev");
    }

    #[test]
    fn version_parts_without_stage_render_only_the_number() {
        let parts = VersionParts::from_config(&version_config("{major}.{minor}.{patch}.{build}", ""));
        assert_eq!(parts.stage, "");
        assert_eq!(parts.full(), "1.2.3.45");
    }

    #[test]
    fn stage_already_in_template_is_not_repeated() {
        let parts = VersionParts::from_config(&version_config("{major}.{minor}-beta", "beta"));
        assert_eq!(parts.base, "1.2-beta");
        assert_eq!(parts.stage, "");
        assert_eq!(format_version(&version_config("{major}.{minor}-beta", "beta")), "1.2-beta");
    }

    #[test]
    fn empty_template_falls_back_to_semver() {
        let parts = VersionParts::from_config(&version_config("  ", "rc.1"));
        assert_eq!(parts.full(), "1.2.3-rc.1");
    }
}

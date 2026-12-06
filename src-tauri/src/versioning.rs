use crate::models::VersionConfig;
use chrono::Local;
use std::fs;
use std::path::Path;

pub fn format_version(cfg: &VersionConfig) -> String {
    let mut base = cfg
        .version_template
        .replace("{major}", &cfg.major.to_string())
        .replace("{minor}", &cfg.minor.to_string())
        .replace("{patch}", &cfg.patch.to_string())
        .replace("{build}", &cfg.build_number.to_string());

    if base.trim().is_empty() {
        base = format!("{}.{}.{}", cfg.major, cfg.minor, cfg.patch);
    }

    let pre = cfg.pre_release.trim();
    if !pre.is_empty() && !base.contains(pre) {
        format!("{base}-{pre}")
    } else {
        base
    }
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

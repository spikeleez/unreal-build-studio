mod format;
mod ledger;
mod sequence;

pub use format::{VersionFormat, VersionNumber};
pub use ledger::{build_ledger_from_history, reconcile_imported_versioning, record_build_in_ledger};
pub use sequence::{consumes_version, known_from_history, VersionSequence};

use crate::models::{BuildVersionPin, SmartIncrementMode, VersionConfig};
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

impl BuildVersionPin {
    pub fn from_config(cfg: &VersionConfig) -> Self {
        Self {
            major: cfg.major,
            minor: cfg.minor,
            patch: cfg.patch,
            build_number: cfg.build_number,
            pre_release: cfg.pre_release.clone(),
            version_template: cfg.version_template.clone(),
        }
    }

    pub fn apply_to(&self, cfg: &mut VersionConfig) {
        cfg.major = self.major;
        cfg.minor = self.minor;
        cfg.patch = self.patch;
        cfg.build_number = self.build_number;
        cfg.pre_release = self.pre_release.clone();
        cfg.version_template = self.version_template.clone();
    }

    pub fn number(&self) -> VersionNumber {
        VersionNumber { major: self.major, minor: self.minor, patch: self.patch, build: self.build_number }
    }

    pub fn label(&self, cfg: &VersionConfig) -> String {
        let mut pinned = cfg.clone();
        self.apply_to(&mut pinned);
        format_version(&pinned)
    }
}

pub fn format_version(cfg: &VersionConfig) -> String {
    VersionParts::from_config(cfg).full()
}

/// How a number is written with the profile's template and stage.
pub fn version_label(cfg: &VersionConfig, number: &VersionNumber) -> String {
    format_version(&VersionConfig {
        major: number.major,
        minor: number.minor,
        patch: number.patch,
        build_number: number.build,
        ..cfg.clone()
    })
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

pub fn parse_semver_triplet(raw: &str) -> Option<(u32, u32, u32)> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    let core = trimmed
        .split(['-', '+', ' '])
        .next()
        .unwrap_or(trimmed);
    let mut nums = core.split('.').filter_map(|part| part.parse::<u32>().ok());
    let major = nums.next()?;
    let minor = nums.next().unwrap_or(0);
    let patch = nums.next().unwrap_or(0);
    Some((major, minor, patch))
}

pub fn advance_semver(major: u32, minor: u32, patch: u32, mode: SmartIncrementMode) -> (u32, u32, u32) {
    match mode {
        SmartIncrementMode::AutoPatch => (major, minor, patch.saturating_add(1)),
        SmartIncrementMode::AutoMinor => (major, minor.saturating_add(1), 0),
        SmartIncrementMode::AutoMajor => (major.saturating_add(1), 0, 0),
        SmartIncrementMode::BuildOnly | SmartIncrementMode::Manual => (major, minor, patch),
    }
}

pub fn short_sha(commit: &str) -> String {
    commit.trim().chars().take(7).collect()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::models::{BuildHistoryEntry, BuildStatus, VersionLedger};
    use crate::storage;

    pub(super) fn version_config(template: &str, pre_release: &str) -> VersionConfig {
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
            smart_increment_mode: SmartIncrementMode::BuildOnly,
            skip_failed_builds: true,
            version_ledger: None,
        }
    }

    pub(crate) fn history_entry(profile_id: &str, build_number: u32, version: &str, status: BuildStatus) -> BuildHistoryEntry {
        BuildHistoryEntry {
            id: format!("h-{build_number}"),
            profile_id: profile_id.to_string(),
            profile_name: "Kukoos".to_string(),
            project_name: "KukoosPlanet".to_string(),
            started_at: format!("2026-12-18T01:{:02}:00Z", build_number % 60),
            finished_at: format!("2026-12-18T01:{:02}:30Z", build_number % 60),
            duration_secs: 30.0,
            author: "Cauã".to_string(),
            git_branch: "main".to_string(),
            git_commit: "4f724f8abcdef".to_string(),
            git_commit_subject: "Fix boss".to_string(),
            version: version.to_string(),
            build_number,
            engine_version: "5.8".to_string(),
            platform: "Win64".to_string(),
            configuration: "Shipping".to_string(),
            output_path: String::new(),
            zip_path: None,
            output_size_bytes: 1024,
            steam_uploaded: true,
            steam_app_id: Some("2941200".to_string()),
            steam_build_id: Some("16490211".to_string()),
            steam_branch: Some("qa-internal".to_string()),
            steam_preview: false,
            stages_executed: Vec::new(),
            status,
            error_message: None,
            log_file_path: String::new(),
            pinned: false,
            maps_used: Vec::new(),
            trigger: crate::models::BuildTrigger::default(),
            config_variant: None,
            copies: Vec::new(),
            cloud_uploads: Vec::new(),
            batch: None,
            steam_target_branch: None,
            steam_live: None,
            source_entry_id: None,
            request: None,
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

    fn auto_patch_config() -> VersionConfig {
        let mut cfg = version_config("{major}.{minor}.{patch}.{build}", "dev");
        cfg.auto_increment_build = true;
        cfg.smart_increment_mode = SmartIncrementMode::AutoPatch;
        cfg
    }

    #[test]
    fn configurations_of_a_batch_share_one_version_and_advance_it_once() {
        let mut stored = auto_patch_config();
        let pin = BuildVersionPin::from_config(&stored);
        for _ in 0..2 {
            let mut run = stored.clone();
            pin.apply_to(&mut run);
            assert_eq!(format_version(&run), "1.2.3.45-dev");
            let entry = history_entry("p1", run.build_number, &format_version(&run), BuildStatus::Success);
            record_build_in_ledger(&mut stored, &entry, "Cauã");
            assert_eq!(format_version(&stored), "1.2.4.46-dev");
        }
    }

    #[test]
    fn pinned_build_never_takes_the_version_back_after_a_newer_one() {
        let mut cfg = auto_patch_config();
        for (build, version) in [(45, "1.2.3.45-dev"), (46, "1.2.4.46-dev"), (45, "1.2.3.45-dev")] {
            let entry = history_entry("p1", build, version, BuildStatus::Success);
            record_build_in_ledger(&mut cfg, &entry, "Cauã");
        }
        assert_eq!(format_version(&cfg), "1.2.5.47-dev");
        assert_eq!(cfg.version_ledger.expect("ledger recorded").last_build_number, 46);
    }

    #[test]
    fn smart_auto_patch_advances_version_and_skips_failed_builds() {
        let mut cfg = version_config("{major}.{minor}.{patch}", "");
        cfg.major = 1;
        cfg.minor = 4;
        cfg.patch = 2;
        cfg.build_number = 148;
        cfg.auto_increment_build = true;
        cfg.smart_increment_mode = SmartIncrementMode::AutoPatch;
        cfg.skip_failed_builds = true;

        let failed = history_entry("p1", 148, "1.4.2", BuildStatus::Failed);
        record_build_in_ledger(&mut cfg, &failed, "Cauã");
        assert_eq!(cfg.build_number, 148);
        assert_eq!(cfg.patch, 2);
        assert!(cfg.version_ledger.is_none());

        let ok = history_entry("p1", 148, "1.4.2", BuildStatus::Success);
        record_build_in_ledger(&mut cfg, &ok, "Cauã");
        assert_eq!(cfg.major, 1);
        assert_eq!(cfg.minor, 4);
        assert_eq!(cfg.patch, 3);
        assert_eq!(cfg.build_number, 149);
        let ledger = cfg.version_ledger.expect("ledger recorded");
        assert_eq!(ledger.last_build_number, 148);
        assert_eq!(ledger.last_version, "1.4.2");
        assert_eq!(ledger.next_suggested_build_number, 149);
        assert_eq!(ledger.next_suggested_version, "1.4.3");
        assert_eq!(ledger.last_author, "Cauã");
    }

    #[test]
    fn imported_profile_continues_from_highest_anchor_without_collision() {
        let mut local = storage::create_blank_profile("Kukoos", "C:\\Builds");
        local.version_config.major = 1;
        local.version_config.minor = 4;
        local.version_config.patch = 0;
        local.version_config.build_number = 145;
        local.version_config.smart_increment_mode = SmartIncrementMode::AutoPatch;

        let local_hist = vec![
            history_entry(&local.id, 145, "1.4.0", BuildStatus::Success),
            history_entry(&local.id, 146, "1.4.0", BuildStatus::Failed),
        ];

        // Teammate exported a profile whose ledger is already at #148 (v1.4.2)
        let mut imported = local.clone();
        imported.version_config.version_ledger = Some(VersionLedger {
            last_build_number: 148,
            last_version: "1.4.2".to_string(),
            last_major: 1,
            last_minor: 4,
            last_patch: 2,
            last_build_status: Some(BuildStatus::Success),
            last_commit_sha: "4f724f8".to_string(),
            last_author: "Lucas".to_string(),
            last_build_at_iso: "2026-12-18T01:12:00Z".to_string(),
            last_platform: "Win64".to_string(),
            last_configuration: "Shipping".to_string(),
            last_steam_build_id: Some("16490211".to_string()),
            next_suggested_build_number: 149,
            next_suggested_version: "1.4.3".to_string(),
        });

        reconcile_imported_versioning(Some(&local), &mut imported, &local_hist);
        assert_eq!(imported.version_config.build_number, 149);
        assert_eq!(imported.version_config.major, 1);
        assert_eq!(imported.version_config.minor, 4);
        assert_eq!(imported.version_config.patch, 3);

        // Reverse case: local history (#152) is ahead of an older imported JSON (#148)
        let ahead_hist = vec![history_entry(&local.id, 152, "1.4.6", BuildStatus::Success)];
        let mut stale_import = local.clone();
        stale_import.version_config.version_ledger = imported.version_config.version_ledger.clone();
        reconcile_imported_versioning(Some(&local), &mut stale_import, &ahead_hist);
        assert_eq!(stale_import.version_config.build_number, 153);
        assert_eq!(stale_import.version_config.patch, 7);
    }
}

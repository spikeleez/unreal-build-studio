use crate::models::{OutputConfig, DEFAULT_ORGANIZATION_PATTERN};
use serde::Serialize;

/// A named output layout. Applying one only touches the folder/zip patterns,
/// never the root directory, retention or zip toggle.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OutputPreset {
    pub id: &'static str,
    pub name_pt: &'static str,
    pub name_en: &'static str,
    pub description_pt: &'static str,
    pub description_en: &'static str,
    pub organize_builds: bool,
    pub organization_pattern: &'static str,
    pub folder_name_pattern: &'static str,
    pub zip_name_pattern: &'static str,
}

impl OutputPreset {
    pub fn apply_to(&self, cfg: &mut OutputConfig) {
        cfg.organize_builds = self.organize_builds;
        if self.organize_builds {
            cfg.organization_pattern = self.organization_pattern.to_string();
        }
        cfg.folder_name_pattern = self.folder_name_pattern.to_string();
        cfg.zip_name_pattern = self.zip_name_pattern.to_string();
    }

    pub fn matches(&self, cfg: &OutputConfig) -> bool {
        cfg.organize_builds == self.organize_builds
            && (!self.organize_builds || cfg.organization_pattern == self.organization_pattern)
            && cfg.folder_name_pattern == self.folder_name_pattern
            && cfg.zip_name_pattern == self.zip_name_pattern
    }
}

const PRESETS: &[OutputPreset] = &[
    OutputPreset {
        id: "organized",
        name_pt: "Padrão organizado",
        name_en: "Organized",
        description_pt: "Jogo / canal / plataforma / variant / mês. Ordena por versão e funciona bem em Dropbox e Google Drive.",
        description_en: "Game / channel / platform / variant / month. Sorts by version and works well on Dropbox and Google Drive.",
        organize_builds: true,
        organization_pattern: "{ProjectName}/{Channel}/{Platform}/{Variant}/{Year}-{Month}",
        folder_name_pattern: "v{Version}-{Stage}+b{Build}_{Config}_{ShortCommit}",
        zip_name_pattern: "{ProjectName}_{Channel}_{Platform}_{Variant}_v{Version}-{Stage}+b{Build}_{Config}.zip",
    },
    OutputPreset {
        id: "steam_branches",
        name_pt: "Por branch da Steam",
        name_en: "By Steam branch",
        description_pt: "Agrupa por branch de setlive da Steam, para acompanhar o que está em cada branch.",
        description_en: "Groups by Steam setlive branch, to track what is on each branch.",
        organize_builds: true,
        organization_pattern: "{ProjectName}/{SteamBranch}/{Platform}",
        folder_name_pattern: "v{Version}-{Stage}+b{Build}_{ShortCommit}",
        zip_name_pattern: "{ProjectName}_{SteamBranch}_{Platform}_v{Version}-{Stage}+b{Build}.zip",
    },
    OutputPreset {
        id: "by_date",
        name_pt: "Por data",
        name_en: "By date",
        description_pt: "Uma pasta por dia, plataforma e versão. É o layout organizado clássico do app.",
        description_en: "One folder per day, platform and version. The app's classic organized layout.",
        organize_builds: true,
        organization_pattern: DEFAULT_ORGANIZATION_PATTERN,
        folder_name_pattern: "{ProjectName}",
        zip_name_pattern: "{FolderName}.zip",
    },
    OutputPreset {
        id: "flat",
        name_pt: "Simples",
        name_en: "Flat",
        description_pt: "Todas as builds lado a lado na pasta raiz.",
        description_en: "Every build side by side in the root folder.",
        organize_builds: false,
        organization_pattern: "",
        folder_name_pattern: "{ProjectName}_{Config}_v{Version}-{Stage}",
        zip_name_pattern: "{FolderName}.zip",
    },
];

pub fn all() -> &'static [OutputPreset] {
    PRESETS
}

pub fn find(id: &str) -> Option<&'static OutputPreset> {
    PRESETS.iter().find(|p| p.id == id)
}

#[tauri::command]
pub fn list_output_presets() -> Vec<OutputPreset> {
    PRESETS.to_vec()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::output_mgr::{resolve_output_layout_with_now, OutputRenderContext};
    use crate::storage;
    use crate::versioning::VersionParts;
    use chrono::{Local, TimeZone};
    use std::collections::HashSet;

    #[test]
    fn ids_are_unique_and_lookup_works() {
        let ids: HashSet<&str> = all().iter().map(|p| p.id).collect();
        assert_eq!(ids.len(), all().len());
        assert!(find("organized").is_some());
        assert!(find("missing").is_none());
    }

    #[test]
    fn applying_keeps_root_and_retention_and_is_detected() {
        let mut profile = storage::create_blank_profile("Egg Smash", "D:\\Builds");
        let before = profile.output_config.clone();
        let preset = find("organized").expect("preset");
        assert!(!preset.matches(&profile.output_config));
        preset.apply_to(&mut profile.output_config);
        assert!(preset.matches(&profile.output_config));
        assert_eq!(
            profile.output_config.output_root_dir,
            before.output_root_dir
        );
        assert_eq!(
            profile.output_config.keep_last_count,
            before.keep_last_count
        );
        assert_eq!(profile.output_config.create_zip, before.create_zip);

        let flat = find("flat").expect("flat");
        flat.apply_to(&mut profile.output_config);
        assert!(!profile.output_config.organize_builds);
        assert!(flat.matches(&profile.output_config));
    }

    #[test]
    fn organized_preset_renders_every_level() {
        let mut profile = storage::create_blank_profile("Egg Smash", "D:\\Builds");
        profile.output_config.channel = "qa".to_string();
        profile.unreal_config.config_variant = "NoSteam".to_string();
        profile.version_config.build_number = 7;
        find("organized")
            .expect("preset")
            .apply_to(&mut profile.output_config);
        profile.version_config.major = 1;
        profile.version_config.minor = 2;
        profile.version_config.patch = 0;
        profile.version_config.pre_release = "beta".to_string();
        let version = VersionParts::from_config(&profile.version_config);
        let ctx =
            OutputRenderContext::for_profile(&profile, "EggSmash", &version, "main", "abc1234");
        let now = Local
            .with_ymd_and_hms(2026, 12, 9, 18, 0, 0)
            .single()
            .expect("date");
        let layout = resolve_output_layout_with_now(&profile.output_config, &ctx, now);
        let out = layout.output_dir.to_string_lossy().replace('\\', "/");
        let platform = profile.unreal_config.platform.clone();
        assert!(
            out.ends_with(&format!(
                "EggSmash/qa/{platform}/NoSteam/2026-12/v1.2.0-beta+b7_{}_abc1234",
                profile.unreal_config.configuration.as_str()
            )),
            "{out}"
        );
        let zip = layout
            .zip_path
            .file_name()
            .map(|n| n.to_string_lossy().to_string());
        assert_eq!(
            zip,
            Some(format!(
                "EggSmash_qa_{platform}_NoSteam_v1.2.0-beta+b7_{}.zip",
                profile.unreal_config.configuration.as_str()
            ))
        );
    }
}

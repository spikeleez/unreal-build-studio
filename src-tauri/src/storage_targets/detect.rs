use crate::models::SyncProvider;
use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};

const GOOGLE_DRIVE_ROOT_NAMES: [&str; 2] = ["My Drive", "Meu Drive"];

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DetectedSyncFolder {
    pub provider: SyncProvider,
    pub label: String,
    pub root_path: String,
}

fn found(provider: SyncProvider, label: &str, path: PathBuf) -> DetectedSyncFolder {
    DetectedSyncFolder {
        provider,
        label: label.to_string(),
        root_path: path.to_string_lossy().to_string(),
    }
}

/// Dropbox writes `info.json` with one entry per linked account (`personal`, `business`).
pub fn parse_dropbox_info(raw: &str) -> Vec<(String, PathBuf)> {
    let Ok(Value::Object(accounts)) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let mut folders: Vec<(String, PathBuf)> = accounts
        .iter()
        .filter_map(|(kind, info)| {
            let path = info.get("path")?.as_str()?.trim();
            (!path.is_empty()).then(|| (kind.clone(), PathBuf::from(path)))
        })
        .collect();
    folders.sort();
    folders
}

fn dropbox_label(kind: &str) -> String {
    match kind {
        "personal" => "Dropbox".to_string(),
        "business" => "Dropbox (Business)".to_string(),
        other => format!("Dropbox ({other})"),
    }
}

fn detect_dropbox(env: &impl Fn(&str) -> Option<String>) -> Vec<DetectedSyncFolder> {
    ["APPDATA", "LOCALAPPDATA"]
        .iter()
        .filter_map(|var| env(var))
        .map(|base| Path::new(&base).join("Dropbox").join("info.json"))
        .find_map(|info| std::fs::read_to_string(info).ok())
        .map(|raw| parse_dropbox_info(&raw))
        .unwrap_or_default()
        .into_iter()
        .filter(|(_, path)| path.is_dir())
        .map(|(kind, path)| found(SyncProvider::Dropbox, &dropbox_label(&kind), path))
        .collect()
}

/// OneDrive exports its folders through environment variables; the personal and
/// work variables can point to the same folder as the generic one.
pub fn onedrive_folders(env: &impl Fn(&str) -> Option<String>) -> Vec<(String, PathBuf)> {
    let mut folders: Vec<(String, PathBuf)> = Vec::new();
    for (var, label) in [
        ("OneDriveConsumer", "OneDrive"),
        ("OneDriveCommercial", "OneDrive (trabalho)"),
        ("OneDrive", "OneDrive"),
    ] {
        let Some(path) = env(var)
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty())
        else {
            continue;
        };
        let path = PathBuf::from(path);
        if !folders.iter().any(|(_, existing)| existing == &path) {
            folders.push((label.to_string(), path));
        }
    }
    folders
}

fn detect_onedrive(env: &impl Fn(&str) -> Option<String>) -> Vec<DetectedSyncFolder> {
    onedrive_folders(env)
        .into_iter()
        .filter(|(_, path)| path.is_dir())
        .map(|(label, path)| found(SyncProvider::OneDrive, &label, path))
        .collect()
}

/// Google Drive for desktop mounts a virtual drive (G: by default) whose root folder
/// name follows the account language; older clients used a folder in the user profile.
fn detect_google_drive(env: &impl Fn(&str) -> Option<String>) -> Vec<DetectedSyncFolder> {
    let mut candidates: Vec<PathBuf> = ('D'..='Z')
        .flat_map(|letter| {
            GOOGLE_DRIVE_ROOT_NAMES
                .iter()
                .map(move |name| PathBuf::from(format!("{letter}:\\")).join(name))
        })
        .collect();
    if let Some(profile) = env("USERPROFILE") {
        candidates.push(Path::new(&profile).join("Google Drive"));
    }
    candidates
        .into_iter()
        .filter(|path| path.is_dir())
        .map(|path| found(SyncProvider::GoogleDrive, "Google Drive", path))
        .collect()
}

pub fn detect_synced_folders() -> Vec<DetectedSyncFolder> {
    let env = |name: &str| std::env::var(name).ok();
    let mut folders = detect_dropbox(&env);
    folders.extend(detect_google_drive(&env));
    folders.extend(detect_onedrive(&env));
    folders
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[test]
    fn dropbox_info_lists_each_linked_account() {
        let raw = r#"{"personal":{"path":"C:\\Users\\Spike\\Dropbox","host":1},"business":{"path":"C:\\Users\\Spike\\Dropbox (Studio)"},"broken":{}}"#;
        let folders = parse_dropbox_info(raw);
        assert_eq!(
            folders,
            vec![
                (
                    "business".to_string(),
                    PathBuf::from("C:\\Users\\Spike\\Dropbox (Studio)")
                ),
                (
                    "personal".to_string(),
                    PathBuf::from("C:\\Users\\Spike\\Dropbox")
                ),
            ]
        );
        assert!(parse_dropbox_info("not json").is_empty());
        assert_eq!(dropbox_label("business"), "Dropbox (Business)");
    }

    #[test]
    fn onedrive_variables_are_deduplicated() {
        let vars: HashMap<&str, &str> = [
            ("OneDrive", "C:\\Users\\Spike\\OneDrive"),
            ("OneDriveConsumer", "C:\\Users\\Spike\\OneDrive"),
            ("OneDriveCommercial", "C:\\Users\\Spike\\OneDrive - Studio"),
        ]
        .into_iter()
        .collect();
        let env = |name: &str| vars.get(name).map(|v| v.to_string());
        let folders = onedrive_folders(&env);
        assert_eq!(folders.len(), 2);
        assert_eq!(folders[0].0, "OneDrive");
        assert_eq!(
            folders[1].1,
            PathBuf::from("C:\\Users\\Spike\\OneDrive - Studio")
        );
    }
}

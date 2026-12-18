use crate::models::{
    BuildProfile, CloudLinkInfo, CloudLinkMatchScope, CloudProviderKind, StorageTarget,
};
use std::path::{Path, PathBuf};
use std::time::Duration;

const SYNC_WAIT_ATTEMPTS: usize = 3;
const SYNC_WAIT_INTERVAL: Duration = Duration::from_millis(1500);

/// Strategy trait for cloud-synced folder detection so new providers plug in cleanly.
pub trait CloudLinkProvider: Send + Sync {
    fn resolve(&self, path: &Path) -> Option<CloudLinkInfo>;
}

pub fn default_providers() -> Vec<Box<dyn CloudLinkProvider>> {
    vec![
        Box::new(GoogleDriveProvider),
        Box::new(DropboxProvider),
        Box::new(OneDriveProvider),
    ]
}

fn normalize_path_for_compare(path: &Path) -> String {
    path.to_string_lossy()
        .trim()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_ascii_lowercase()
}

fn strip_prefix_case_insensitive(path: &Path, root: &Path) -> Option<Vec<String>> {
    let norm_path = normalize_path_for_compare(path);
    let norm_root = normalize_path_for_compare(root);
    if norm_root.is_empty() || norm_path.is_empty() {
        return None;
    }
    if norm_path == norm_root {
        return Some(Vec::new());
    }
    if norm_path.starts_with(&norm_root)
        && norm_path.as_bytes().get(norm_root.len()) == Some(&b'\\')
    {
        let raw_path = path.to_string_lossy().replace('/', "\\");
        let raw_root_trimmed = root
            .to_string_lossy()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_string();
        let tail = raw_path
            .get(raw_root_trimmed.len()..)
            .unwrap_or("")
            .trim_start_matches('\\');
        let segments = tail
            .split('\\')
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect();
        return Some(segments);
    }
    None
}

fn percent_encode_segment(segment: &str) -> String {
    let mut out = String::with_capacity(segment.len());
    for byte in segment.as_bytes() {
        match *byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*byte as char);
            }
            _ => {
                out.push_str(&format!("%{:02X}", byte));
            }
        }
    }
    out
}

fn join_encoded_path(segments: &[String]) -> String {
    segments
        .iter()
        .map(|s| percent_encode_segment(s))
        .collect::<Vec<_>>()
        .join("/")
}

fn friendly_cloud_display_label(provider_name: &str, segments: &[String]) -> String {
    let clean: Vec<&str> = segments
        .iter()
        .map(String::as_str)
        .filter(|s| !s.is_empty())
        .collect();
    if clean.is_empty() {
        return provider_name.to_string();
    }
    let tail = if clean.len() > 2 {
        clean[clean.len() - 2..].join(" / ")
    } else {
        clean.join(" / ")
    };
    format!("{provider_name} · {tail}")
}

fn infer_provider_from_url(url: &str) -> (CloudProviderKind, String) {
    let Ok(parsed) = reqwest::Url::parse(url) else {
        return (CloudProviderKind::Custom, "Nuvem".to_string());
    };
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    if host.contains("drive.google.com") || host.contains("docs.google.com") {
        (CloudProviderKind::GoogleDrive, "Google Drive".to_string())
    } else if host.contains("dropbox.com") {
        (CloudProviderKind::Dropbox, "Dropbox".to_string())
    } else if host.contains("onedrive.live.com")
        || host.contains("1drv.ms")
        || host.contains("sharepoint.com")
    {
        (CloudProviderKind::OneDrive, "OneDrive".to_string())
    } else if host.contains("mega.nz") {
        (CloudProviderKind::Custom, "MEGA".to_string())
    } else if !host.is_empty() {
        (
            CloudProviderKind::Custom,
            host.trim_start_matches("www.").to_string(),
        )
    } else {
        (CloudProviderKind::Custom, "Nuvem".to_string())
    }
}

pub fn parse_custom_cloud_url(raw: &str) -> Option<CloudLinkInfo> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let parsed = reqwest::Url::parse(trimmed).ok()?;
    if !matches!(parsed.scheme(), "https" | "http") {
        return None;
    }
    let (provider, provider_name) = infer_provider_from_url(trimmed);
    Some(CloudLinkInfo {
        provider,
        display_label: provider_name.clone(),
        provider_name,
        url: trimmed.to_string(),
        relative_path: None,
        match_scope: CloudLinkMatchScope::CustomUrl,
    })
}

// ---------------------------------------------------------------------------
// Google Drive for Desktop (DriveFS NTFS alternate data stream `user.drive.id`)
// ---------------------------------------------------------------------------

pub struct GoogleDriveProvider;

fn is_valid_google_drive_id(raw: &str) -> bool {
    let trimmed = raw.trim();
    trimmed.len() >= 10
        && !trimmed.to_ascii_lowercase().starts_with("local")
        && trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

#[cfg(windows)]
fn read_google_drive_id(path: &Path) -> Option<String> {
    let cleaned = path
        .to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_string();
    if cleaned.is_empty() || cleaned.ends_with(':') {
        return None;
    }
    let ads_path = format!("{cleaned}:user.drive.id");
    let content = std::fs::read_to_string(&ads_path).ok()?;
    let id = content.trim().to_string();
    if is_valid_google_drive_id(&id) {
        Some(id)
    } else {
        None
    }
}

#[cfg(not(windows))]
fn read_google_drive_id(_path: &Path) -> Option<String> {
    None
}

fn google_drive_display_segments(path: &Path) -> Vec<String> {
    let raw = path.to_string_lossy().replace('/', "\\");
    let parts: Vec<&str> = raw.split('\\').filter(|s| !s.is_empty()).collect();
    // Skip Windows drive prefix (e.g., "G:") and top-level "My Drive" / "Meu Drive"
    let start = parts
        .iter()
        .position(|p| !p.ends_with(':'))
        .unwrap_or(parts.len());
    let mut rest: Vec<String> = parts[start..].iter().map(|s| (*s).to_string()).collect();
    if let Some(first) = rest.first() {
        let lower = first.to_ascii_lowercase();
        if matches!(
            lower.as_str(),
            "my drive" | "meu drive" | "shared drives" | "drives compartilhados"
        ) && rest.len() > 1
        {
            rest.remove(0);
        }
    }
    rest
}

fn resolve_google_drive_with_reader<F>(
    path: &Path,
    is_file: bool,
    mut read_id: F,
) -> Option<CloudLinkInfo>
where
    F: FnMut(&Path) -> Option<String>,
{
    let mut current = Some(path.to_path_buf());
    let mut walked_segments: Vec<String> = Vec::new();

    while let Some(dir) = current {
        if let Some(drive_id) = read_id(&dir) {
            let exact = walked_segments.is_empty();
            let url = if exact && is_file {
                format!("https://drive.google.com/file/d/{drive_id}/view")
            } else {
                format!("https://drive.google.com/drive/folders/{drive_id}")
            };
            let relative_path = if exact {
                None
            } else {
                let mut rel = walked_segments;
                rel.reverse();
                Some(rel.join("/"))
            };
            let display_segments = google_drive_display_segments(path);
            return Some(CloudLinkInfo {
                provider: CloudProviderKind::GoogleDrive,
                provider_name: "Google Drive".to_string(),
                url,
                display_label: friendly_cloud_display_label("Google Drive", &display_segments),
                relative_path,
                match_scope: if exact {
                    CloudLinkMatchScope::Exact
                } else {
                    CloudLinkMatchScope::ParentFolder
                },
            });
        }
        if let Some(name) = dir.file_name().and_then(|s| s.to_str()) {
            walked_segments.push(name.to_string());
        }
        current = dir.parent().filter(|p| *p != dir).map(Path::to_path_buf);
    }
    None
}

impl CloudLinkProvider for GoogleDriveProvider {
    fn resolve(&self, path: &Path) -> Option<CloudLinkInfo> {
        let is_file = path.is_file();
        resolve_google_drive_with_reader(path, is_file, read_google_drive_id)
    }
}

// ---------------------------------------------------------------------------
// Dropbox (`%APPDATA%\Dropbox\info.json` / `%LOCALAPPDATA%\Dropbox\info.json`)
// ---------------------------------------------------------------------------

pub struct DropboxProvider;

fn load_dropbox_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    for env_key in ["APPDATA", "LOCALAPPDATA"] {
        let Ok(base) = std::env::var(env_key) else {
            continue;
        };
        let info_path = PathBuf::from(base).join("Dropbox").join("info.json");
        let Ok(raw) = std::fs::read_to_string(&info_path) else {
            continue;
        };
        let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
            continue;
        };
        for account_key in ["personal", "business"] {
            if let Some(p) = val
                .get(account_key)
                .and_then(|obj| obj.get("path"))
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                let pb = PathBuf::from(p);
                if !roots.contains(&pb) {
                    roots.push(pb);
                }
            }
        }
    }
    roots
}

fn resolve_dropbox_from_roots(
    path: &Path,
    is_file: bool,
    roots: &[PathBuf],
) -> Option<CloudLinkInfo> {
    for root in roots {
        if let Some(segments) = strip_prefix_case_insensitive(path, root) {
            let url = if segments.is_empty() {
                "https://www.dropbox.com/home".to_string()
            } else if is_file {
                let parent_segments = &segments[..segments.len() - 1];
                let file_name = &segments[segments.len() - 1];
                let base = if parent_segments.is_empty() {
                    "https://www.dropbox.com/home".to_string()
                } else {
                    format!(
                        "https://www.dropbox.com/home/{}",
                        join_encoded_path(parent_segments)
                    )
                };
                format!("{base}?preview={}", percent_encode_segment(file_name))
            } else {
                format!(
                    "https://www.dropbox.com/home/{}",
                    join_encoded_path(&segments)
                )
            };
            return Some(CloudLinkInfo {
                provider: CloudProviderKind::Dropbox,
                provider_name: "Dropbox".to_string(),
                url,
                display_label: friendly_cloud_display_label("Dropbox", &segments),
                relative_path: None,
                match_scope: CloudLinkMatchScope::Exact,
            });
        }
    }
    None
}

impl CloudLinkProvider for DropboxProvider {
    fn resolve(&self, path: &Path) -> Option<CloudLinkInfo> {
        let roots = load_dropbox_roots();
        resolve_dropbox_from_roots(path, path.is_file(), &roots)
    }
}

// ---------------------------------------------------------------------------
// OneDrive (Windows Registry `HKCU\Software\Microsoft\OneDrive\Accounts\*`)
// ---------------------------------------------------------------------------

pub struct OneDriveProvider;

#[derive(Debug, Clone)]
struct OneDriveAccount {
    user_folder: PathBuf,
    cid: Option<String>,
    web_url: Option<String>,
}

#[cfg(windows)]
fn load_onedrive_accounts() -> Vec<OneDriveAccount> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let mut accounts = Vec::new();
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let Ok(parent) = hkcu.open_subkey("Software\\Microsoft\\OneDrive\\Accounts") else {
        return accounts;
    };
    for sub_name in parent.enum_keys().flatten() {
        let Ok(sub) = parent.open_subkey(&sub_name) else {
            continue;
        };
        let Ok(user_folder) = sub.get_value::<String, _>("UserFolder") else {
            continue;
        };
        if user_folder.trim().is_empty() {
            continue;
        }
        let cid = sub
            .get_value::<String, _>("cid")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let web_url = sub
            .get_value::<String, _>("TeamSiteSPWebUrl")
            .ok()
            .or_else(|| sub.get_value::<String, _>("ServiceEndpointUri").ok())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        accounts.push(OneDriveAccount {
            user_folder: PathBuf::from(user_folder.trim()),
            cid,
            web_url,
        });
    }
    accounts
}

#[cfg(not(windows))]
fn load_onedrive_accounts() -> Vec<OneDriveAccount> {
    Vec::new()
}

fn resolve_onedrive_from_accounts(
    path: &Path,
    accounts: &[OneDriveAccount],
) -> Option<CloudLinkInfo> {
    for acc in accounts {
        if let Some(segments) = strip_prefix_case_insensitive(path, &acc.user_folder) {
            if let Some(web) = &acc.web_url {
                if let Ok(parsed) = reqwest::Url::parse(web) {
                    if parsed.host_str().unwrap_or("").contains("sharepoint.com") {
                        let base = web.trim_end_matches('/');
                        let base = base.strip_suffix("/_api").unwrap_or(base);
                        let url = if segments.is_empty() {
                            format!("{base}/Documents")
                        } else {
                            format!("{base}/Documents/{}", join_encoded_path(&segments))
                        };
                        return Some(CloudLinkInfo {
                            provider: CloudProviderKind::OneDrive,
                            provider_name: "OneDrive".to_string(),
                            url,
                            display_label: friendly_cloud_display_label("OneDrive", &segments),
                            relative_path: None,
                            match_scope: CloudLinkMatchScope::Exact,
                        });
                    }
                }
            }
            if let Some(cid) = &acc.cid {
                let rel = if segments.is_empty() {
                    None
                } else {
                    Some(segments.join("/"))
                };
                return Some(CloudLinkInfo {
                    provider: CloudProviderKind::OneDrive,
                    provider_name: "OneDrive".to_string(),
                    url: format!("https://onedrive.live.com/?cid={cid}"),
                    display_label: friendly_cloud_display_label("OneDrive", &segments),
                    relative_path: rel,
                    match_scope: if segments.is_empty() {
                        CloudLinkMatchScope::Exact
                    } else {
                        CloudLinkMatchScope::ParentFolder
                    },
                });
            }
        }
    }
    None
}

impl CloudLinkProvider for OneDriveProvider {
    fn resolve(&self, path: &Path) -> Option<CloudLinkInfo> {
        let accounts = load_onedrive_accounts();
        resolve_onedrive_from_accounts(path, &accounts)
    }
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

pub fn resolve_cloud_link_for_path(
    path: &Path,
    wait_for_sync: bool,
) -> Option<CloudLinkInfo> {
    let providers = default_providers();
    for provider in &providers {
        if let Some(mut info) = provider.resolve(path) {
            if wait_for_sync
                && info.provider == CloudProviderKind::GoogleDrive
                && info.match_scope == CloudLinkMatchScope::ParentFolder
                && path.exists()
            {
                for _ in 0..SYNC_WAIT_ATTEMPTS {
                    std::thread::sleep(SYNC_WAIT_INTERVAL);
                    if let Some(refreshed) = provider.resolve(path) {
                        info = refreshed;
                        if info.match_scope == CloudLinkMatchScope::Exact {
                            break;
                        }
                    }
                }
            }
            return Some(info);
        }
    }
    None
}

/// Resolves the cloud folder link for a completed build. When `organize_builds` places
/// both the build folder and its ZIP inside a dedicated group folder under `output_root_dir`,
/// links that group folder so the team sees both artifacts together; otherwise links the
/// build folder directly, or falls back to the ZIP location or copied cloud storage targets.
pub fn resolve_build_cloud_link(
    output_path: Option<&str>,
    zip_path: Option<&str>,
    output_root_dir: Option<&str>,
    extra_copy_paths: &[&str],
    custom_override: Option<&str>,
    wait_for_sync: bool,
) -> Option<CloudLinkInfo> {
    if let Some(custom) = custom_override.and_then(parse_custom_cloud_url) {
        return Some(custom);
    }

    let out_dir = output_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    let zip_file = zip_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    let root_norm = output_root_dir
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| normalize_path_for_compare(Path::new(s)));

    if let Some(out) = out_dir.as_deref() {
        let preferred_target = match (&zip_file, out.parent()) {
            (Some(zf), Some(out_parent))
                if zf.parent() == Some(out_parent)
                    && root_norm
                        .as_deref()
                        .map(|r| normalize_path_for_compare(out_parent) != r)
                        .unwrap_or(false) =>
            {
                out_parent
            }
            _ => out,
        };
        if let Some(info) = resolve_cloud_link_for_path(preferred_target, wait_for_sync) {
            return Some(info);
        }
    }

    if let Some(zf) = zip_file.as_deref() {
        if let Some(info) = resolve_cloud_link_for_path(zf, wait_for_sync) {
            return Some(info);
        }
        if let Some(parent) = zf.parent() {
            if let Some(info) = resolve_cloud_link_for_path(parent, wait_for_sync) {
                return Some(info);
            }
        }
    }

    for copy_raw in extra_copy_paths {
        let trimmed = copy_raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let copy_path = Path::new(trimmed);
        if let Some(info) = resolve_cloud_link_for_path(copy_path, wait_for_sync) {
            return Some(info);
        }
        if let Some(parent) = copy_path.parent() {
            if let Some(info) = resolve_cloud_link_for_path(parent, wait_for_sync) {
                return Some(info);
            }
        }
    }

    None
}

/// Inspects a profile's configured output, ZIP, and linked storage target directories
/// to detect cloud storage for real-time previews and UI status badges.
pub fn detect_profile_cloud_link(
    profile: &BuildProfile,
    storage_targets: &[StorageTarget],
    custom_override: Option<&str>,
) -> Option<CloudLinkInfo> {
    if let Some(custom) = custom_override.and_then(parse_custom_cloud_url) {
        return Some(custom);
    }
    let ct = &profile.output_config.cloud_target;
    if ct.mode == crate::models::OutputDestinationMode::GoogleDrive && !ct.account_id.trim().is_empty() {
        let folder_id = if !ct.folder_id.trim().is_empty() {
            ct.folder_id.trim()
        } else if !ct.drive_id.trim().is_empty() && ct.drive_id.trim() != "root" {
            ct.drive_id.trim()
        } else {
            ""
        };
        let url = if !folder_id.is_empty() {
            format!("https://drive.google.com/drive/folders/{folder_id}")
        } else {
            "https://drive.google.com/drive/my-drive".to_string()
        };
        let label = if !ct.folder_path_label.trim().is_empty() {
            format!("Google Drive · {}", ct.folder_path_label.trim())
        } else if !ct.drive_name.trim().is_empty() {
            format!("Google Drive · {}", ct.drive_name.trim())
        } else {
            "Google Drive".to_string()
        };
        return Some(CloudLinkInfo {
            provider: CloudProviderKind::GoogleDrive,
            provider_name: "Google Drive".to_string(),
            url,
            display_label: label,
            relative_path: None,
            match_scope: CloudLinkMatchScope::Exact,
        });
    }
    let root_dir = crate::output_mgr::resolve_root_dir(&profile.output_config.output_root_dir);
    if let Some(info) = resolve_cloud_link_for_path(&root_dir, false) {
        return Some(info);
    }
    if profile.output_config.create_zip && !profile.output_config.zip_output_dir.trim().is_empty() {
        let zip_dir = PathBuf::from(profile.output_config.zip_output_dir.trim());
        if let Some(info) = resolve_cloud_link_for_path(&zip_dir, false) {
            return Some(info);
        }
    }
    for target_id in &profile.output_config.storage_target_ids {
        if let Some(st) = storage_targets
            .iter()
            .find(|t| t.enabled && t.id == *target_id && !t.root_path.trim().is_empty())
        {
            if let Some(info) = resolve_cloud_link_for_path(Path::new(st.root_path.trim()), false) {
                return Some(info);
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn google_drive_resolves_exact_folder_and_file() {
        let folder = PathBuf::from(r"G:\My Drive\Builds\EggSmash_v0.1.0");
        let resolved = resolve_google_drive_with_reader(&folder, false, |p| {
            if p == folder {
                Some("1AbCdEfGhIjKlMnOpQrSt".to_string())
            } else {
                None
            }
        })
        .unwrap();

        assert_eq!(resolved.provider, CloudProviderKind::GoogleDrive);
        assert_eq!(resolved.match_scope, CloudLinkMatchScope::Exact);
        assert_eq!(
            resolved.url,
            "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrSt"
        );
        assert_eq!(resolved.display_label, "Google Drive · Builds / EggSmash_v0.1.0");
        assert!(resolved.relative_path.is_none());

        let zip = PathBuf::from(r"G:\My Drive\Builds\EggSmash.zip");
        let file_res = resolve_google_drive_with_reader(&zip, true, |p| {
            if p == zip {
                Some("1ZyXwVuTsRqPoNmLkJiHg".to_string())
            } else {
                None
            }
        })
        .unwrap();
        assert_eq!(
            file_res.url,
            "https://drive.google.com/file/d/1ZyXwVuTsRqPoNmLkJiHg/view"
        );
    }

    #[test]
    fn google_drive_falls_back_to_synced_parent_folder() {
        let parent = PathBuf::from(r"G:\My Drive\Builds");
        let child = parent.join("17-12-2026-PC-v0.1.0").join("EggSmashGame");

        let resolved = resolve_google_drive_with_reader(&child, false, |p| {
            if p == parent {
                Some("0AEp5kMWYO5AhUk9PVA".to_string())
            } else {
                None
            }
        })
        .unwrap();

        assert_eq!(resolved.match_scope, CloudLinkMatchScope::ParentFolder);
        assert_eq!(
            resolved.url,
            "https://drive.google.com/drive/folders/0AEp5kMWYO5AhUk9PVA"
        );
        assert_eq!(
            resolved.relative_path.as_deref(),
            Some("17-12-2026-PC-v0.1.0/EggSmashGame")
        );
    }

    #[test]
    fn google_drive_ignores_local_unsynced_ids_and_local_paths() {
        assert!(!is_valid_google_drive_id("local-1234567890"));
        assert!(!is_valid_google_drive_id("short"));
        assert!(is_valid_google_drive_id("0AEp5kMWYO5AhUk9PVA"));

        let local = PathBuf::from(r"C:\Users\Spike\Desktop\Builds");
        let resolved = resolve_google_drive_with_reader(&local, false, |_| None);
        assert!(resolved.is_none());
    }

    #[test]
    fn dropbox_resolves_folder_and_file_urls_case_insensitively() {
        let roots = vec![PathBuf::from(r"C:\Users\Spike\Dropbox")];
        let build_dir = PathBuf::from(r"c:\users\spike\dropbox\Team Builds\Egg Smash");
        let res = resolve_dropbox_from_roots(&build_dir, false, &roots).unwrap();
        assert_eq!(res.provider, CloudProviderKind::Dropbox);
        assert_eq!(
            res.url,
            "https://www.dropbox.com/home/Team%20Builds/Egg%20Smash"
        );

        let zip = PathBuf::from(r"C:\Users\Spike\Dropbox\Team Builds\Egg Smash.zip");
        let file_res = resolve_dropbox_from_roots(&zip, true, &roots).unwrap();
        assert_eq!(
            file_res.url,
            "https://www.dropbox.com/home/Team%20Builds?preview=Egg%20Smash.zip"
        );

        let outside = PathBuf::from(r"C:\Users\Spike\Desktop\Builds");
        assert!(resolve_dropbox_from_roots(&outside, false, &roots).is_none());
    }

    #[test]
    fn onedrive_resolves_sharepoint_and_personal() {
        let accounts = vec![
            OneDriveAccount {
                user_folder: PathBuf::from(r"C:\Users\Spike\OneDrive - Studio"),
                cid: None,
                web_url: Some("https://studio.sharepoint.com/sites/builds/_api".to_string()),
            },
            OneDriveAccount {
                user_folder: PathBuf::from(r"C:\Users\Spike\OneDrive"),
                cid: Some("ABC123456789".to_string()),
                web_url: None,
            },
        ];

        let biz = PathBuf::from(r"C:\Users\Spike\OneDrive - Studio\QA\Build 17");
        let res_biz = resolve_onedrive_from_accounts(&biz, &accounts).unwrap();
        assert_eq!(
            res_biz.url,
            "https://studio.sharepoint.com/sites/builds/Documents/QA/Build%2017"
        );

        let personal = PathBuf::from(r"C:\Users\Spike\OneDrive\Builds\EggSmash");
        let res_personal = resolve_onedrive_from_accounts(&personal, &accounts).unwrap();
        assert_eq!(res_personal.url, "https://onedrive.live.com/?cid=ABC123456789");
        assert_eq!(
            res_personal.relative_path.as_deref(),
            Some("Builds/EggSmash")
        );
    }

    #[test]
    fn custom_cloud_url_infers_provider() {
        let drive = parse_custom_cloud_url("https://drive.google.com/drive/folders/abc123456789")
            .unwrap();
        assert_eq!(drive.provider, CloudProviderKind::GoogleDrive);
        assert_eq!(drive.provider_name, "Google Drive");
        assert_eq!(drive.match_scope, CloudLinkMatchScope::CustomUrl);

        let invalid = parse_custom_cloud_url("not-a-url");
        assert!(invalid.is_none());
    }
}

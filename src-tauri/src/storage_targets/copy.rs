use crate::models::{BuildHistoryEntry, StorageTarget};
use crate::output_mgr::DEFAULT_CHANNEL_TOKEN_VALUE;
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CopyJob<'a> {
    pub target: &'a StorageTarget,
    pub source: PathBuf,
    pub destination: PathBuf,
}

pub fn accepts_channel(target: &StorageTarget, channel: &str) -> bool {
    let channel = match channel.trim() {
        "" => DEFAULT_CHANNEL_TOKEN_VALUE,
        other => other,
    };
    target.channels.is_empty() || target.channels.iter().any(|c| c == channel)
}

/// The enabled targets a profile selected, in the order the profile lists them.
pub fn selected_targets<'a>(
    targets: &'a [StorageTarget],
    selected_ids: &[String],
    channel: &str,
) -> Vec<&'a StorageTarget> {
    selected_ids
        .iter()
        .filter_map(|id| targets.iter().find(|t| &t.id == id))
        .filter(|t| t.enabled && !t.root_path.trim().is_empty() && accepts_channel(t, channel))
        .collect()
}

fn relative_to_root(path: &Path, output_root: &Path) -> PathBuf {
    path.strip_prefix(output_root)
        .ok()
        .filter(|rel| !rel.as_os_str().is_empty())
        .map(Path::to_path_buf)
        .or_else(|| path.file_name().map(PathBuf::from))
        .unwrap_or_else(|| PathBuf::from("Build"))
}

/// Mirrors the build's place under the output root inside each target, so every
/// destination keeps the same organized layout.
pub fn plan_copies<'a>(
    targets: &[&'a StorageTarget],
    output_root: &Path,
    output_dir: &Path,
    zip_path: Option<&Path>,
) -> Vec<CopyJob<'a>> {
    targets
        .iter()
        .map(|target| {
            let source = match zip_path {
                Some(zip) if target.zip_only => zip.to_path_buf(),
                _ => output_dir.to_path_buf(),
            };
            let destination =
                PathBuf::from(target.root_path.trim()).join(relative_to_root(&source, output_root));
            CopyJob {
                target,
                source,
                destination,
            }
        })
        .collect()
}

pub fn execute(job: &CopyJob<'_>) -> Result<u64, String> {
    if job.destination.starts_with(&job.source) || job.source.starts_with(&job.destination) {
        return Err(format!(
            "O destino {} se sobrepõe à pasta da build.",
            job.destination.display()
        ));
    }
    if job.source.is_file() {
        if let Some(parent) = job.destination.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Erro criando {}: {e}", parent.display()))?;
        }
        return fs::copy(&job.source, &job.destination)
            .map_err(|e| format!("Erro copiando {}: {e}", job.source.display()));
    }
    if job.destination.exists() {
        fs::remove_dir_all(&job.destination)
            .map_err(|e| format!("Erro limpando {}: {e}", job.destination.display()))?;
    }
    let mut copied = 0u64;
    for entry in WalkDir::new(&job.source) {
        let entry = entry.map_err(|e| format!("Erro lendo a build: {e}"))?;
        let rel = entry
            .path()
            .strip_prefix(&job.source)
            .map_err(|e| format!("Erro interno: {e}"))?;
        let dest = job.destination.join(rel);
        if entry.file_type().is_dir() {
            fs::create_dir_all(&dest)
                .map_err(|e| format!("Erro criando {}: {e}", dest.display()))?;
        } else {
            copied += fs::copy(entry.path(), &dest)
                .map_err(|e| format!("Erro copiando {}: {e}", entry.path().display()))?;
        }
    }
    Ok(copied)
}

/// Older copies of a profile in a target beyond `keep_last_count`, counting the copy
/// being made now. Only paths inside the target root are returned.
pub fn retention_victims(
    history: &[BuildHistoryEntry],
    profile_id: &str,
    target: &StorageTarget,
    exists: impl Fn(&Path) -> bool,
) -> Vec<PathBuf> {
    if target.keep_last_count == 0 {
        return Vec::new();
    }
    let root = PathBuf::from(target.root_path.trim());
    let mut entries: Vec<&BuildHistoryEntry> = history
        .iter()
        .filter(|e| e.profile_id == profile_id)
        .collect();
    entries.sort_by(|a, b| b.finished_at.cmp(&a.finished_at));
    entries
        .into_iter()
        .flat_map(|e| e.copies.iter().filter(|c| c.target_id == target.id))
        .map(|c| PathBuf::from(&c.path))
        .filter(|p| p.starts_with(&root) && p != &root && exists(p))
        .skip(target.keep_last_count.saturating_sub(1))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{StorageTargetKind, StoredBuildCopy};
    use serde_json::json;

    fn target(id: &str, root: &str) -> StorageTarget {
        StorageTarget {
            id: id.to_string(),
            label: id.to_string(),
            kind: StorageTargetKind::LocalDisk,
            provider: None,
            root_path: root.to_string(),
            enabled: true,
            keep_last_count: 0,
            channels: Vec::new(),
            zip_only: false,
        }
    }

    fn history_entry(
        id: &str,
        profile: &str,
        finished: &str,
        copies: Vec<StoredBuildCopy>,
    ) -> BuildHistoryEntry {
        let raw = json!({
            "id": id, "profileId": profile, "profileName": profile, "projectName": "P",
            "startedAt": finished, "finishedAt": finished, "durationSecs": 1.0, "author": "a",
            "gitBranch": "main", "gitCommit": "c", "gitCommitSubject": "s", "version": "1.0",
            "buildNumber": 1, "engineVersion": "5.4", "platform": "Win64", "configuration": "Shipping",
            "outputPath": "", "zipPath": null, "outputSizeBytes": 0,
            "steamUploaded": false, "steamAppId": null, "steamBuildId": null, "steamBranch": null,
            "steamPreview": false, "stagesExecuted": [], "status": "success", "errorMessage": null,
            "logFilePath": "", "copies": copies
        });
        serde_json::from_value(raw).expect("history entry")
    }

    #[test]
    fn targets_follow_profile_order_enabled_state_and_channel() {
        let mut qa_only = target("qa", "E:/QA");
        qa_only.channels = vec!["qa".to_string()];
        let mut disabled = target("off", "F:/Off");
        disabled.enabled = false;
        let ssd = target("ssd", "D:/Fast");
        let all = vec![qa_only, disabled, ssd];
        let ids = vec![
            "ssd".to_string(),
            "qa".to_string(),
            "off".to_string(),
            "missing".to_string(),
        ];

        let picked: Vec<&str> = selected_targets(&all, &ids, "qa")
            .iter()
            .map(|t| t.id.as_str())
            .collect();
        assert_eq!(picked, vec!["ssd", "qa"]);
        let picked: Vec<&str> = selected_targets(&all, &ids, "")
            .iter()
            .map(|t| t.id.as_str())
            .collect();
        assert_eq!(picked, vec!["ssd"]);
    }

    #[test]
    fn copies_mirror_the_layout_under_the_output_root() {
        let ssd = target("ssd", "D:/Fast");
        let mut cloud = target("cloud", "C:/Dropbox/Builds");
        cloud.zip_only = true;
        let jobs = plan_copies(
            &[&ssd, &cloud],
            Path::new("C:/Builds"),
            Path::new("C:/Builds/Game/qa/Win64/v1+b2"),
            Some(Path::new("C:/Builds/Game/qa/Win64/Game_v1.zip")),
        );
        assert_eq!(
            jobs[0].destination,
            PathBuf::from("D:/Fast/Game/qa/Win64/v1+b2")
        );
        assert_eq!(
            jobs[1].source,
            PathBuf::from("C:/Builds/Game/qa/Win64/Game_v1.zip")
        );
        assert_eq!(
            jobs[1].destination,
            PathBuf::from("C:/Dropbox/Builds/Game/qa/Win64/Game_v1.zip")
        );

        let outside = plan_copies(
            &[&ssd],
            Path::new("C:/Builds"),
            Path::new("X:/Custom/MyBuild"),
            None,
        );
        assert_eq!(outside[0].destination, PathBuf::from("D:/Fast/MyBuild"));
    }

    #[test]
    fn retention_keeps_newest_copies_and_never_leaves_the_target_root() {
        let mut ssd = target("ssd", "D:/Fast");
        ssd.keep_last_count = 2;
        let copy = |path: &str| StoredBuildCopy {
            target_id: "ssd".to_string(),
            path: path.to_string(),
        };
        let history = vec![
            history_entry("1", "p", "2026-01-01", vec![copy("D:/Fast/a")]),
            history_entry("2", "p", "2026-01-02", vec![copy("D:/Fast/b")]),
            history_entry("3", "p", "2026-01-03", vec![copy("D:/Fast/c")]),
            history_entry("4", "p", "2026-01-04", vec![copy("C:/Elsewhere/d")]),
            history_entry("5", "other", "2026-01-05", vec![copy("D:/Fast/x")]),
        ];
        let victims = retention_victims(&history, "p", &ssd, |_| true);
        assert_eq!(
            victims,
            vec![PathBuf::from("D:/Fast/b"), PathBuf::from("D:/Fast/a")]
        );

        ssd.keep_last_count = 0;
        assert!(retention_victims(&history, "p", &ssd, |_| true).is_empty());
    }
}

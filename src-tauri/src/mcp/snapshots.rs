use crate::models::BuildProfile;
use crate::storage::write_atomic;
use std::fs;
use std::path::{Path, PathBuf};

const SNAPSHOT_DIR_NAME: &str = "mcp-snapshots";
const MAX_SNAPSHOTS_PER_PROFILE: usize = 20;

/// Previous versions of profiles changed through MCP, newest last, so that an agent
/// edit (or delete) can always be rolled back.
#[derive(Debug, Clone)]
pub(crate) struct ProfileSnapshotStore {
    root: PathBuf,
}

impl ProfileSnapshotStore {
    pub(crate) fn new(data_dir: &Path) -> Self {
        Self {
            root: data_dir.join(SNAPSHOT_DIR_NAME),
        }
    }

    fn profile_dir(&self, profile_id: &str) -> Result<PathBuf, String> {
        let valid = !profile_id.is_empty()
            && profile_id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
        if valid {
            Ok(self.root.join(profile_id))
        } else {
            Err(format!("Id de perfil inválido: {profile_id}"))
        }
    }

    fn sorted_files(&self, profile_id: &str) -> Result<Vec<PathBuf>, String> {
        let dir = self.profile_dir(profile_id)?;
        let mut files: Vec<PathBuf> = match fs::read_dir(&dir) {
            Ok(entries) => entries
                .filter_map(Result::ok)
                .map(|e| e.path())
                .filter(|p| p.extension().is_some_and(|ext| ext == "json"))
                .collect(),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Vec::new(),
            Err(e) => return Err(format!("Erro lendo histórico de alterações: {e}")),
        };
        files.sort();
        Ok(files)
    }

    pub(crate) fn push(&self, profile: &BuildProfile) -> Result<(), String> {
        let dir = self.profile_dir(&profile.id)?;
        fs::create_dir_all(&dir).map_err(|e| format!("Erro criando pasta de snapshots: {e}"))?;
        let files = self.sorted_files(&profile.id)?;
        let next_index = files
            .last()
            .and_then(|p| p.file_stem())
            .and_then(|s| s.to_str())
            .and_then(|s| s.parse::<u64>().ok())
            .map_or(0, |n| n + 1);
        let json = serde_json::to_string_pretty(profile)
            .map_err(|e| format!("Erro serializando snapshot: {e}"))?;
        write_atomic(&dir.join(format!("{next_index:012}.json")), json.as_bytes())
            .map_err(|e| format!("Erro salvando snapshot: {e}"))?;

        let files = self.sorted_files(&profile.id)?;
        let excess = files.len().saturating_sub(MAX_SNAPSHOTS_PER_PROFILE);
        for old in files.iter().take(excess) {
            let _ = fs::remove_file(old);
        }
        Ok(())
    }

    pub(crate) fn latest(&self, profile_id: &str) -> Result<Option<BuildProfile>, String> {
        match self.sorted_files(profile_id)?.last() {
            Some(path) => read_snapshot(path).map(Some),
            None => Ok(None),
        }
    }

    pub(crate) fn pop(&self, profile_id: &str) -> Result<Option<BuildProfile>, String> {
        let Some(path) = self.sorted_files(profile_id)?.pop() else {
            return Ok(None);
        };
        let profile = read_snapshot(&path)?;
        fs::remove_file(&path).map_err(|e| format!("Erro removendo snapshot: {e}"))?;
        Ok(Some(profile))
    }
}

fn read_snapshot(path: &Path) -> Result<BuildProfile, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("Erro lendo snapshot: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Snapshot inválido: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage;

    #[test]
    fn push_pop_is_lifo_and_capped() {
        let dir = std::env::temp_dir().join(format!("ubs_snapshots_{}", uuid::Uuid::new_v4()));
        let store = ProfileSnapshotStore::new(&dir);
        let mut profile = storage::create_blank_profile("Snap", "D:\\Builds");
        profile.id = "profile-1".to_string();

        for i in 0..(MAX_SNAPSHOTS_PER_PROFILE + 3) {
            profile.name = format!("v{i}");
            store.push(&profile).unwrap();
        }
        assert_eq!(
            store.sorted_files("profile-1").unwrap().len(),
            MAX_SNAPSHOTS_PER_PROFILE
        );
        assert_eq!(
            store.latest("profile-1").unwrap().unwrap().name,
            format!("v{}", MAX_SNAPSHOTS_PER_PROFILE + 2)
        );
        assert_eq!(
            store.pop("profile-1").unwrap().unwrap().name,
            format!("v{}", MAX_SNAPSHOTS_PER_PROFILE + 2)
        );
        assert_eq!(
            store.pop("profile-1").unwrap().unwrap().name,
            format!("v{}", MAX_SNAPSHOTS_PER_PROFILE + 1)
        );
        assert!(store.pop("missing").unwrap().is_none());
        assert!(store
            .push(&BuildProfile {
                id: "../x".to_string(),
                ..profile
            })
            .is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}

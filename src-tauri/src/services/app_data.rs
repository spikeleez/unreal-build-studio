use crate::config_variants;
use crate::services::BuildCopyService;
use crate::storage;
use std::fs;
use std::path::{Path, PathBuf};

const RESET_MARKER: &str = "reset-pending";

/// Everything the app saved on this PC, erased as a whole.
#[derive(Debug, Clone)]
pub(crate) struct AppDataService {
    data_dir: PathBuf,
}

impl AppDataService {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    /// The files are erased on the next launch, before anything reads them: a running app would
    /// write some of them again. The build copies need the profiles, so they go now.
    pub(crate) fn request_reset(&self) -> Result<(), String> {
        let build_copies = BuildCopyService::new(self.data_dir.clone());
        for profile in storage::list_profiles(&self.data_dir).unwrap_or_default() {
            let _ = build_copies.discard(&profile);
        }
        fs::create_dir_all(&self.data_dir)
            .and_then(|_| storage::write_atomic(&self.data_dir.join(RESET_MARKER), b"1"))
            .map_err(|e| format!("Erro preparando para apagar os dados: {e}"))
    }

    /// Returns whether a requested reset was carried out.
    pub(crate) fn finish_pending_reset(&self) -> bool {
        let marker = self.data_dir.join(RESET_MARKER);
        if !marker.exists() {
            return false;
        }
        // These backups are project files that a stopped build did not put back.
        let backups = config_variants::backup_root(&self.data_dir);
        config_variants::recover_interrupted_sessions(&backups, &|_, _| {});

        for entry in fs::read_dir(&self.data_dir).into_iter().flatten().flatten() {
            let path = entry.path();
            // The marker goes last, so a reset that was cut short continues on the next launch.
            if path == marker || (path == backups && !is_empty_dir(&backups)) {
                continue;
            }
            let _ = if path.is_dir() {
                fs::remove_dir_all(&path)
            } else {
                fs::remove_file(&path)
            };
        }
        let _ = fs::remove_file(&marker);
        true
    }
}

fn is_empty_dir(path: &Path) -> bool {
    fs::read_dir(path).is_ok_and(|mut entries| entries.next().is_none())
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    fn temp_data_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ubs_reset_{name}_{}", Uuid::new_v4()));
        fs::create_dir_all(dir.join("profiles")).unwrap();
        fs::write(dir.join("profiles").join("a.json"), b"{}").unwrap();
        fs::write(dir.join("secrets.vault"), b"secret").unwrap();
        dir
    }

    #[test]
    fn nothing_is_erased_without_a_request() {
        let dir = temp_data_dir("untouched");
        assert!(!AppDataService::new(dir.clone()).finish_pending_reset());
        assert!(dir.join("secrets.vault").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_requested_reset_erases_everything_once() {
        let dir = temp_data_dir("requested");
        let service = AppDataService::new(dir.clone());
        service.request_reset().unwrap();
        assert!(dir.join("secrets.vault").exists());

        assert!(service.finish_pending_reset());
        assert!(is_empty_dir(&dir));

        fs::write(dir.join("app_settings.json"), b"{}").unwrap();
        assert!(!service.finish_pending_reset());
        assert!(dir.join("app_settings.json").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}

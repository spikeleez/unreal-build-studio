use crate::models::BuildProfile;
use crate::path_keys::normalize_path_key;
use crate::services::BuildCopyService;
use crate::storage;
use crate::vault;
use serde::Serialize;
use std::path::PathBuf;
use uuid::Uuid;

pub(crate) const DEFAULT_PROFILE_NAME: &str = "Perfil Padrão";

/// What the Hub lists after a removal, and why any project stayed.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProfilesRemoval {
    pub(crate) profiles: Vec<BuildProfile>,
    pub(crate) errors: Vec<String>,
}

/// Profile persistence plus the side effects that must follow it (vault cleanup, signing).
#[derive(Debug, Clone)]
pub(crate) struct ProfileService {
    data_dir: PathBuf,
}

impl ProfileService {
    pub(crate) fn new(data_dir: PathBuf) -> Self {
        Self { data_dir }
    }

    pub(crate) fn list_or_seed(&self) -> Result<Vec<BuildProfile>, String> {
        let mut profiles = storage::list_profiles(&self.data_dir)?;
        if profiles.is_empty() {
            profiles.push(self.create(DEFAULT_PROFILE_NAME)?);
        }
        Ok(profiles)
    }

    pub(crate) fn get(&self, profile_id: &str) -> Result<BuildProfile, String> {
        storage::get_profile(&self.data_dir, profile_id)
    }

    pub(crate) fn create(&self, name: &str) -> Result<BuildProfile, String> {
        let settings = storage::load_settings(&self.data_dir)?;
        let profile = storage::create_blank_profile(name, &settings.default_builds_root);
        storage::save_profile(&self.data_dir, profile)
    }

    pub(crate) fn save(&self, profile: BuildProfile) -> Result<BuildProfile, String> {
        self.ensure_project_not_in_hub(&profile)?;
        let saved = storage::save_profile(&self.data_dir, profile)?;
        let target_ids: Vec<String> = saved
            .notification_config
            .targets
            .iter()
            .map(|t| t.id.clone())
            .collect();
        let _ = vault::prune_webhook_urls(&self.data_dir, &saved.id, &target_ids);
        Ok(saved)
    }

    pub(crate) fn duplicate(
        &self,
        profile_id: &str,
        new_name: String,
    ) -> Result<BuildProfile, String> {
        let original = self.get(profile_id)?;
        storage::save_profile(&self.data_dir, duplicated_profile(original, new_name))
    }

    pub(crate) fn delete(&self, profile_id: &str) -> Result<(), String> {
        match self.erase(&[profile_id.to_string()]).pop() {
            Some(error) => Err(error),
            None => Ok(()),
        }
    }

    /// Removes several projects at once. One that fails does not stop the others.
    pub(crate) fn delete_many(&self, profile_ids: &[String]) -> Result<ProfilesRemoval, String> {
        let errors = self.erase(profile_ids);
        Ok(ProfilesRemoval {
            profiles: self.list_or_seed()?,
            errors,
        })
    }

    /// Returns the errors of the profiles that could not be deleted.
    fn erase(&self, profile_ids: &[String]) -> Vec<String> {
        let mut erased_ids = Vec::new();
        let mut erased_profiles = Vec::new();
        let mut errors = Vec::new();
        for profile_id in profile_ids {
            let profile = self.get(profile_id).ok();
            match storage::delete_profile(&self.data_dir, profile_id) {
                Ok(()) => {
                    erased_ids.push(profile_id.clone());
                    erased_profiles.extend(profile);
                }
                Err(e) => errors.push(e),
            }
        }
        if !erased_ids.is_empty() {
            let _ = vault::delete_profile_secrets(&self.data_dir, &erased_ids);
        }
        if !erased_profiles.is_empty() {
            // Tens of gigabytes may take a while to erase, and nobody has to wait for it.
            let build_copies = BuildCopyService::new(self.data_dir.clone());
            std::thread::spawn(move || {
                for profile in &erased_profiles {
                    let _ = build_copies.discard(profile);
                }
            });
        }
        errors
    }

    pub(crate) fn export_json(&self, profile_id: &str) -> Result<String, String> {
        let mut profile = self.get(profile_id)?;
        let history = storage::load_history(&self.data_dir).unwrap_or_default();
        if let Some(ledger) = crate::versioning::build_ledger_from_history(&profile, &history) {
            profile.version_config.version_ledger = Some(ledger);
        }
        let settings = storage::load_settings(&self.data_dir).ok();
        let envelope = storage::build_export_envelope_signed(&profile, settings.as_ref());
        serde_json::to_string_pretty(&envelope).map_err(|e| format!("Erro exportando JSON: {e}"))
    }

    pub(crate) fn import_json(&self, raw_json: &str) -> Result<BuildProfile, String> {
        let mut imported = storage::parse_imported_profile(raw_json)?;
        let history = storage::load_history(&self.data_dir).unwrap_or_default();
        crate::versioning::reconcile_imported_versioning(None, &mut imported, &history);
        self.ensure_project_not_in_hub(&imported)?;
        storage::save_profile(&self.data_dir, imported)
    }

    fn ensure_project_not_in_hub(&self, candidate: &BuildProfile) -> Result<(), String> {
        let existing = storage::list_profiles(&self.data_dir)?;
        match find_profile_for_same_project(&existing, candidate) {
            Some(other) => Err(format!(
                "Este projeto já está no Hub como \"{}\". Abra esse projeto em vez de adicioná-lo de novo.",
                other.name
            )),
            None => Ok(()),
        }
    }
}

/// One profile per `.uproject`: another profile already pointing at the same file is a duplicate.
fn find_profile_for_same_project<'a>(
    existing: &'a [BuildProfile],
    candidate: &BuildProfile,
) -> Option<&'a BuildProfile> {
    let key = normalize_path_key(&candidate.uproject_path);
    if key.is_empty() {
        return None;
    }
    existing
        .iter()
        .find(|p| p.id != candidate.id && normalize_path_key(&p.uproject_path) == key)
}

fn duplicated_profile(mut profile: BuildProfile, new_name: String) -> BuildProfile {
    profile.id = Uuid::new_v4().to_string();
    profile.name = new_name;
    profile.created_at = chrono::Utc::now().to_rfc3339();
    profile.updated_at = profile.created_at.clone();
    profile
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_service(name: &str) -> (ProfileService, PathBuf) {
        let dir = std::env::temp_dir().join(format!("ubs_profiles_{}_{}", name, Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        (ProfileService::new(dir.clone()), dir)
    }

    #[test]
    fn list_seeds_a_default_profile_once() {
        let (service, dir) = temp_service("seed");
        let first = service.list_or_seed().unwrap();
        assert_eq!(first.len(), 1);
        assert_eq!(first[0].name, DEFAULT_PROFILE_NAME);

        let second = service.list_or_seed().unwrap();
        assert_eq!(second.len(), 1);
        assert_eq!(second[0].id, first[0].id);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn duplicate_creates_independent_copy() {
        let (service, dir) = temp_service("duplicate");
        let original = service.create("Original").unwrap();
        let copy = service.duplicate(&original.id, "Copy".to_string()).unwrap();

        assert_ne!(copy.id, original.id);
        assert_eq!(copy.name, "Copy");
        assert_eq!(copy.uproject_path, original.uproject_path);
        assert_eq!(service.list_or_seed().unwrap().len(), 2);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_then_import_yields_new_profile() {
        let (service, dir) = temp_service("roundtrip");
        let original = service.create("Shipping").unwrap();
        let json = service.export_json(&original.id).unwrap();
        let imported = service.import_json(&json).unwrap();

        assert_ne!(imported.id, original.id);
        assert!(imported.name.starts_with(&original.name));
        assert!(service.get(&imported.id).is_ok());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_rejects_a_second_profile_for_the_same_project() {
        let (service, dir) = temp_service("same_project");
        let mut first = service.create("Game").unwrap();
        first.uproject_path = "D:\\Projects\\Game\\Game.uproject".to_string();
        let first = service.save(first).unwrap();

        let mut second = service.create("Game copy").unwrap();
        second.uproject_path = "d:/projects/game/GAME.uproject".to_string();
        assert!(service.save(second.clone()).is_err());

        second.uproject_path = "D:\\Projects\\Other\\Other.uproject".to_string();
        assert!(service.save(second).is_ok());
        assert!(service.save(first).is_ok());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn delete_removes_profile() {
        let (service, dir) = temp_service("delete");
        let profile = service.create("Temp").unwrap();
        service.delete(&profile.id).unwrap();
        assert!(service.get(&profile.id).is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn delete_many_keeps_the_other_profiles() {
        let (service, dir) = temp_service("delete_many");
        let first = service.create("First").unwrap();
        let second = service.create("Second").unwrap();
        let kept = service.create("Kept").unwrap();

        let result = service.delete_many(&[first.id, second.id]).unwrap();
        assert!(result.errors.is_empty());
        assert_eq!(result.profiles.len(), 1);
        assert_eq!(result.profiles[0].id, kept.id);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn deleting_every_profile_leaves_a_blank_one() {
        let (service, dir) = temp_service("delete_all");
        let mut only = service.create("Only").unwrap();
        only.uproject_path = "D:\\Projects\\Only\\Only.uproject".to_string();
        let only = service.save(only).unwrap();

        let result = service.delete_many(std::slice::from_ref(&only.id)).unwrap();
        assert_eq!(result.profiles.len(), 1);
        assert_ne!(result.profiles[0].id, only.id);
        assert!(result.profiles[0].uproject_path.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }
}

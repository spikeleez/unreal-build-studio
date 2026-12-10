use super::json_patch::{diff, merge_patch, touched_protected_keys, FieldChange};
use super::snapshots::ProfileSnapshotStore;
use crate::models::BuildProfile;
use crate::services::ProfileService;
use serde_json::Value;
use std::path::Path;

/// Fields owned by the app; an agent must never rewrite them.
pub(crate) const PROTECTED_PROFILE_FIELDS: &[&str] = &[
    "id",
    "createdAt",
    "updatedAt",
    "profileRevision",
    "signedBy",
    "signedAt",
];

/// Bookkeeping fields that change on every save and would only add noise to a diff.
pub(crate) const DIFF_IGNORED_FIELDS: &[&str] = &["updatedAt", "profileRevision"];

#[derive(Debug)]
pub(crate) struct ProfileEdit {
    pub(crate) profile: BuildProfile,
    pub(crate) changes: Vec<FieldChange>,
}

/// Applies a merge patch to a profile and validates the result against the model.
pub(crate) fn apply_profile_patch(
    profile: &BuildProfile,
    patch: &Value,
) -> Result<ProfileEdit, String> {
    if !patch.is_object() {
        return Err("O patch precisa ser um objeto JSON.".to_string());
    }
    let protected = touched_protected_keys(patch, PROTECTED_PROFILE_FIELDS);
    if !protected.is_empty() {
        return Err(format!(
            "Estes campos são controlados pelo app e não podem ser alterados: {}",
            protected.join(", ")
        ));
    }
    let before = to_json(profile)?;
    let mut after = before.clone();
    merge_patch(&mut after, patch);
    let patched: BuildProfile = serde_json::from_value(after.clone())
        .map_err(|e| format!("O perfil resultante é inválido: {e}"))?;
    Ok(ProfileEdit {
        profile: patched,
        changes: diff(&before, &after, DIFF_IGNORED_FIELDS),
    })
}

pub(crate) fn profile_changes(
    before: &BuildProfile,
    after: &BuildProfile,
) -> Result<Vec<FieldChange>, String> {
    Ok(diff(
        &to_json(before)?,
        &to_json(after)?,
        DIFF_IGNORED_FIELDS,
    ))
}

fn to_json(profile: &BuildProfile) -> Result<Value, String> {
    serde_json::to_value(profile).map_err(|e| format!("Erro serializando perfil: {e}"))
}

/// Profile writes performed on behalf of an MCP client. Every mutation of an existing
/// profile stores the previous version first so it can be undone.
#[derive(Clone)]
pub(crate) struct ProfileEditor {
    profiles: ProfileService,
    snapshots: ProfileSnapshotStore,
}

impl ProfileEditor {
    pub(crate) fn new(profiles: ProfileService, data_dir: &Path) -> Self {
        Self {
            profiles,
            snapshots: ProfileSnapshotStore::new(data_dir),
        }
    }

    pub(crate) fn preview_patch(
        &self,
        profile_id: &str,
        patch: &Value,
    ) -> Result<ProfileEdit, String> {
        apply_profile_patch(&self.profiles.get(profile_id)?, patch)
    }

    pub(crate) fn patch(
        &self,
        profile_id: &str,
        patch: &Value,
        expected_updated_at: &str,
    ) -> Result<ProfileEdit, String> {
        let current = self.profiles.get(profile_id)?;
        if current.updated_at != expected_updated_at {
            return Err(format!(
                "O perfil mudou desde a última leitura (updatedAt atual: {}). Leia de novo com profiles_get e refaça o patch.",
                current.updated_at
            ));
        }
        let edit = apply_profile_patch(&current, patch)?;
        if edit.changes.is_empty() {
            return Ok(ProfileEdit {
                profile: current,
                changes: Vec::new(),
            });
        }
        self.snapshots.push(&current)?;
        let saved = self.profiles.save(edit.profile)?;
        Ok(ProfileEdit {
            profile: saved,
            changes: edit.changes,
        })
    }

    pub(crate) fn create(&self, name: &str, patch: Option<&Value>) -> Result<ProfileEdit, String> {
        let blank = self.profiles.create(name)?;
        let Some(patch) = patch else {
            return Ok(ProfileEdit {
                profile: blank,
                changes: Vec::new(),
            });
        };
        match apply_profile_patch(&blank, patch) {
            Ok(edit) => {
                let saved = self.profiles.save(edit.profile)?;
                Ok(ProfileEdit {
                    profile: saved,
                    changes: edit.changes,
                })
            }
            Err(e) => {
                let _ = self.profiles.delete(&blank.id);
                Err(e)
            }
        }
    }

    pub(crate) fn delete(&self, profile_id: &str) -> Result<BuildProfile, String> {
        let current = self.profiles.get(profile_id)?;
        self.snapshots.push(&current)?;
        self.profiles.delete(profile_id)?;
        Ok(current)
    }

    /// Restores the version stored before the last MCP change (or recreates a deleted profile).
    pub(crate) fn undo(&self, profile_id: &str) -> Result<ProfileEdit, String> {
        let previous = self.snapshots.pop(profile_id)?.ok_or_else(|| {
            format!("Não há alterações feitas via MCP para desfazer no perfil {profile_id}.")
        })?;
        let changes = match self.profiles.get(profile_id) {
            Ok(current) => profile_changes(&current, &previous)?,
            Err(_) => Vec::new(),
        };
        let saved = self.profiles.save(previous)?;
        Ok(ProfileEdit {
            profile: saved,
            changes,
        })
    }

    pub(crate) fn diff_since_last_change(
        &self,
        profile_id: &str,
    ) -> Result<Vec<FieldChange>, String> {
        let current = self.profiles.get(profile_id)?;
        match self.snapshots.latest(profile_id)? {
            Some(previous) => profile_changes(&previous, &current),
            None => Ok(Vec::new()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage;
    use serde_json::json;
    use std::fs;

    fn editor(name: &str) -> (ProfileEditor, ProfileService, std::path::PathBuf) {
        let dir =
            std::env::temp_dir().join(format!("ubs_editor_{}_{}", name, uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let service = ProfileService::new(dir.clone());
        (ProfileEditor::new(service.clone(), &dir), service, dir)
    }

    #[test]
    fn patch_rejects_protected_fields_and_invalid_shapes() {
        let profile = storage::create_blank_profile("P", "D:\\Builds");
        assert!(apply_profile_patch(&profile, &json!({ "id": "x" }))
            .unwrap_err()
            .contains("id"));
        assert!(
            apply_profile_patch(&profile, &json!({ "unrealConfig": { "stepCook": "yes" } }))
                .is_err()
        );
        assert!(apply_profile_patch(&profile, &json!(["x"])).is_err());
    }

    #[test]
    fn patch_reports_changes() {
        let profile = storage::create_blank_profile("P", "D:\\Builds");
        let edit = apply_profile_patch(
            &profile,
            &json!({ "name": "Shipping", "unrealConfig": { "platform": "Linux" } }),
        )
        .unwrap();
        assert_eq!(edit.profile.name, "Shipping");
        assert_eq!(edit.profile.unreal_config.platform, "Linux");
        let paths: Vec<&str> = edit.changes.iter().map(|c| c.path.as_str()).collect();
        assert!(paths.contains(&"name"));
        assert!(paths.contains(&"unrealConfig.platform"));
    }

    #[test]
    fn patch_checks_expected_version_and_undo_restores() {
        let (editor, service, dir) = editor("undo");
        let original = service.create("Original").unwrap();

        let stale = editor.patch(&original.id, &json!({ "name": "X" }), "stale");
        assert!(stale.unwrap_err().contains("mudou"));

        let edited = editor
            .patch(
                &original.id,
                &json!({ "name": "Renamed" }),
                &original.updated_at,
            )
            .unwrap();
        assert_eq!(edited.profile.name, "Renamed");
        assert_eq!(
            editor.diff_since_last_change(&original.id).unwrap().len(),
            1
        );

        let undone = editor.undo(&original.id).unwrap();
        assert_eq!(undone.profile.name, "Original");
        assert!(editor.undo(&original.id).is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn deleted_profile_can_be_restored() {
        let (editor, service, dir) = editor("delete");
        let profile = service.create("Temp").unwrap();
        editor.delete(&profile.id).unwrap();
        assert!(service.get(&profile.id).is_err());
        assert_eq!(editor.undo(&profile.id).unwrap().profile.name, "Temp");
        assert!(service.get(&profile.id).is_ok());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn create_with_invalid_patch_leaves_nothing_behind() {
        let (editor, service, dir) = editor("create");
        assert!(editor
            .create("Bad", Some(&json!({ "id": "nope" })))
            .is_err());
        let created = editor
            .create("Good", Some(&json!({ "description": "from agent" })))
            .unwrap();
        assert_eq!(created.profile.description, "from agent");
        let names: Vec<String> = storage::list_profiles(&dir)
            .unwrap()
            .into_iter()
            .map(|p| p.name)
            .collect();
        assert_eq!(names, vec!["Good".to_string()]);
        let _ = service;
        let _ = fs::remove_dir_all(&dir);
    }
}

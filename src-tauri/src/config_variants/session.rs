use super::overlay::OverlayRegistry;
use super::text_codec::{decode_text, encode_text, TextEncoding};
use super::types::{ConfigVariant, ConfigVariantFilePreview};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const BACKUP_MANIFEST_FILE: &str = "manifest.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackedUpFile {
    target_path: String,
    backup_file: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupManifest {
    variant_name: String,
    project_dir: String,
    created_at: String,
    files: Vec<BackedUpFile>,
}

struct PlannedWrite {
    target_path: PathBuf,
    target_exists: bool,
    bytes: Vec<u8>,
}

/// Restores the project's original config files when the build is done, or when dropped.
pub struct ConfigVariantSession {
    backup_dir: PathBuf,
    manifest: BackupManifest,
    restored: bool,
}

impl ConfigVariantSession {
    pub fn variant_name(&self) -> &str {
        &self.manifest.variant_name
    }

    pub fn restore(&mut self, log: &dyn Fn(&str, &str)) -> Result<(), String> {
        if self.restored {
            return Ok(());
        }
        restore_manifest(&self.backup_dir, &self.manifest)?;
        self.restored = true;
        log(
            "info",
            &format!(
                "Configs originais restauradas após a Variant '{}'.",
                self.manifest.variant_name
            ),
        );
        Ok(())
    }
}

impl Drop for ConfigVariantSession {
    fn drop(&mut self) {
        let _ = self.restore(&|_, _| {});
    }
}

pub struct ConfigVariantApplier<'a> {
    registry: &'a OverlayRegistry,
}

impl<'a> ConfigVariantApplier<'a> {
    pub fn new(registry: &'a OverlayRegistry) -> Self {
        Self { registry }
    }

    pub fn preview(
        &self,
        project_dir: &Path,
        variant: &ConfigVariant,
    ) -> Result<Vec<ConfigVariantFilePreview>, String> {
        Ok(self
            .plan(project_dir, variant)?
            .into_iter()
            .map(|(preview, _)| preview)
            .collect())
    }

    pub fn apply(
        &self,
        project_dir: &Path,
        variant: &ConfigVariant,
        backup_dir: &Path,
        log: &dyn Fn(&str, &str),
    ) -> Result<ConfigVariantSession, String> {
        let planned = self.plan(project_dir, variant)?;
        let manifest = write_backups(backup_dir, project_dir, variant, &planned)?;
        let session = ConfigVariantSession {
            backup_dir: backup_dir.to_path_buf(),
            manifest,
            restored: false,
        };

        for (preview, write) in &planned {
            if let Some(parent) = write.target_path.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Erro criando pasta {}: {e}", parent.display()))?;
            }
            fs::write(&write.target_path, &write.bytes).map_err(|e| {
                format!(
                    "Erro aplicando Variant em {}: {e}",
                    write.target_path.display()
                )
            })?;
            let applied = preview.changes.iter().filter(|c| c.applied).count();
            log(
                "info",
                &format!(
                    "{}: {applied} chave(s) sobrescrita(s){}.",
                    preview.target_relative_path,
                    if write.target_exists {
                        ""
                    } else {
                        " (arquivo novo)"
                    }
                ),
            );
            for warning in &preview.warnings {
                log(
                    "warn",
                    &format!("{}: {warning}", preview.target_relative_path),
                );
            }
        }

        Ok(session)
    }

    fn plan(
        &self,
        project_dir: &Path,
        variant: &ConfigVariant,
    ) -> Result<Vec<(ConfigVariantFilePreview, PlannedWrite)>, String> {
        let variant_root = Path::new(&variant.root_dir);
        variant
            .files
            .iter()
            .map(|file| {
                let overlay = self.registry.find_kind(&file.overlay_kind).ok_or_else(|| {
                    format!(
                        "Tipo de arquivo não suportado: {}",
                        file.source_relative_path
                    )
                })?;
                let source_path = variant_root.join(&file.source_relative_path);
                let overlay_text = read_text(&source_path)?.text;
                let target_path = project_dir.join(&file.target_relative_path);
                let target_exists = target_path.is_file();
                let (base_text, encoding) = if target_exists {
                    let decoded = read_text(&target_path)?;
                    (decoded.text, decoded.encoding)
                } else {
                    (String::new(), TextEncoding::Utf8)
                };
                let merged = overlay.merge(&base_text, &overlay_text);
                let bytes = encode_text(&merged.content, encoding);
                Ok((
                    ConfigVariantFilePreview {
                        target_relative_path: file.target_relative_path.clone(),
                        target_exists,
                        merged_content: merged.content,
                        changes: merged.changes,
                        warnings: merged.warnings,
                    },
                    PlannedWrite {
                        target_path,
                        target_exists,
                        bytes,
                    },
                ))
            })
            .collect()
    }
}

fn read_text(path: &Path) -> Result<super::text_codec::DecodedText, String> {
    let bytes = fs::read(path).map_err(|e| format!("Erro lendo {}: {e}", path.display()))?;
    decode_text(&bytes).map_err(|e| format!("{}: {e}", path.display()))
}

fn write_backups(
    backup_dir: &Path,
    project_dir: &Path,
    variant: &ConfigVariant,
    planned: &[(ConfigVariantFilePreview, PlannedWrite)],
) -> Result<BackupManifest, String> {
    if backup_dir.exists() {
        let _ = fs::remove_dir_all(backup_dir);
    }
    fs::create_dir_all(backup_dir).map_err(|e| {
        format!(
            "Erro criando backup das configs em {}: {e}",
            backup_dir.display()
        )
    })?;

    let mut files = Vec::with_capacity(planned.len());
    for (index, (_, write)) in planned.iter().enumerate() {
        let backup_file = if write.target_exists {
            let name = format!("{index}.bak");
            fs::copy(&write.target_path, backup_dir.join(&name)).map_err(|e| {
                format!(
                    "Erro salvando backup de {}: {e}",
                    write.target_path.display()
                )
            })?;
            Some(name)
        } else {
            None
        };
        files.push(BackedUpFile {
            target_path: write.target_path.to_string_lossy().to_string(),
            backup_file,
        });
    }

    let manifest = BackupManifest {
        variant_name: variant.name.clone(),
        project_dir: project_dir.to_string_lossy().to_string(),
        created_at: chrono::Utc::now().to_rfc3339(),
        files,
    };
    let json = serde_json::to_string_pretty(&manifest)
        .map_err(|e| format!("Erro serializando backup das configs: {e}"))?;
    fs::write(backup_dir.join(BACKUP_MANIFEST_FILE), json)
        .map_err(|e| format!("Erro gravando backup das configs: {e}"))?;
    Ok(manifest)
}

fn restore_manifest(backup_dir: &Path, manifest: &BackupManifest) -> Result<(), String> {
    let mut failures = Vec::new();
    for file in &manifest.files {
        let target = Path::new(&file.target_path);
        let outcome = match &file.backup_file {
            Some(name) => fs::copy(backup_dir.join(name), target).map(|_| ()),
            None if target.exists() => fs::remove_file(target),
            None => Ok(()),
        };
        if let Err(e) = outcome {
            failures.push(format!("{}: {e}", target.display()));
        }
    }
    if failures.is_empty() {
        let _ = fs::remove_dir_all(backup_dir);
        Ok(())
    } else {
        Err(format!(
            "Não foi possível restaurar algumas configs (backup mantido em {}): {}",
            backup_dir.display(),
            failures.join("; ")
        ))
    }
}

/// Restores configs left modified by a run that never reached its restore step (crash, forced exit).
pub fn recover_interrupted_sessions(backup_root: &Path, log: &dyn Fn(&str, &str)) {
    let Ok(entries) = fs::read_dir(backup_root) else {
        return;
    };
    for entry in entries.flatten() {
        let backup_dir = entry.path();
        let manifest_path = backup_dir.join(BACKUP_MANIFEST_FILE);
        let manifest: Option<BackupManifest> = fs::read_to_string(&manifest_path)
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok());
        let Some(manifest) = manifest else {
            let _ = fs::remove_dir_all(&backup_dir);
            continue;
        };
        if !Path::new(&manifest.project_dir).is_dir() {
            let _ = fs::remove_dir_all(&backup_dir);
            continue;
        }
        match restore_manifest(&backup_dir, &manifest) {
            Ok(()) => log(
                "warn",
                &format!(
                    "Configs de {} restauradas de uma execução anterior interrompida (Variant '{}').",
                    manifest.project_dir, manifest.variant_name
                ),
            ),
            Err(err) => log("error", &err),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config_variants::catalog::find_config_variant;

    struct Fixture {
        root: PathBuf,
        project: PathBuf,
        backups: PathBuf,
    }

    impl Fixture {
        fn new(name: &str) -> Self {
            let root =
                std::env::temp_dir().join(format!("ubs_session_{name}_{}", uuid::Uuid::new_v4()));
            let project = root.join("Project");
            let variant_config = crate::config_variants::catalog::variants_root(&project)
                .join("Spacewar")
                .join("Config");
            fs::create_dir_all(project.join("Config")).unwrap();
            fs::create_dir_all(&variant_config).unwrap();
            fs::write(
                project.join("Config").join("DefaultEngine.ini"),
                "[OnlineSubsystemSteam]\r\nbEnabled=false\r\nSteamDevAppId=2468100\r\n",
            )
            .unwrap();
            fs::write(
                variant_config.join("DefaultEngine.ini"),
                "[OnlineSubsystemSteam]\nbEnabled=true\nSteamDevAppId=480\n",
            )
            .unwrap();
            fs::write(
                variant_config.join("DefaultInput.ini"),
                "[/Script/Engine.InputSettings]\nbEnableMouseSmoothing=False\n",
            )
            .unwrap();
            Self {
                backups: root.join("backups"),
                root,
                project,
            }
        }

        fn engine_ini(&self) -> String {
            fs::read_to_string(self.project.join("Config").join("DefaultEngine.ini")).unwrap()
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn apply_merges_and_restore_brings_back_originals() {
        let fixture = Fixture::new("apply");
        let original = fixture.engine_ini();
        let registry = OverlayRegistry::default();
        let variant = find_config_variant(&fixture.project, "Spacewar", &registry).unwrap();
        let applier = ConfigVariantApplier::new(&registry);

        let mut session = applier
            .apply(
                &fixture.project,
                &variant,
                &fixture.backups.join("run-1"),
                &|_, _| {},
            )
            .unwrap();
        assert_eq!(
            fixture.engine_ini(),
            "[OnlineSubsystemSteam]\r\nbEnabled=true\r\nSteamDevAppId=480\r\n"
        );
        assert!(fixture
            .project
            .join("Config")
            .join("DefaultInput.ini")
            .is_file());

        session.restore(&|_, _| {}).unwrap();
        assert_eq!(fixture.engine_ini(), original);
        assert!(!fixture
            .project
            .join("Config")
            .join("DefaultInput.ini")
            .exists());
        assert!(!fixture.backups.join("run-1").exists());
    }

    #[test]
    fn dropping_a_session_restores_configs() {
        let fixture = Fixture::new("drop");
        let original = fixture.engine_ini();
        let registry = OverlayRegistry::default();
        let variant = find_config_variant(&fixture.project, "Spacewar", &registry).unwrap();
        let applier = ConfigVariantApplier::new(&registry);
        {
            let _session = applier
                .apply(
                    &fixture.project,
                    &variant,
                    &fixture.backups.join("run-2"),
                    &|_, _| {},
                )
                .unwrap();
        }
        assert_eq!(fixture.engine_ini(), original);
    }

    #[test]
    fn recovery_restores_sessions_that_were_never_restored() {
        let fixture = Fixture::new("recover");
        let original = fixture.engine_ini();
        let registry = OverlayRegistry::default();
        let variant = find_config_variant(&fixture.project, "Spacewar", &registry).unwrap();
        let applier = ConfigVariantApplier::new(&registry);
        let session = applier
            .apply(
                &fixture.project,
                &variant,
                &fixture.backups.join("run-3"),
                &|_, _| {},
            )
            .unwrap();
        std::mem::forget(session);
        assert_ne!(fixture.engine_ini(), original);

        recover_interrupted_sessions(&fixture.backups, &|_, _| {});
        assert_eq!(fixture.engine_ini(), original);
        assert!(!fixture.backups.join("run-3").exists());
    }
}

use super::catalog::{
    discover_config_variants, find_config_variant, is_hidden, load_variant, map_to_project_path,
    to_forward_slashes, variants_root, VariantManifest, PROJECT_CONFIG_DIR, VARIANT_MANIFEST_FILE,
};
use super::ini::IniDocument;
use super::overlay::OverlayRegistry;
use super::text_codec::{decode_text, encode_text, TextEncoding};
use super::types::{ConfigOverrideOperation, ConfigVariant};
use crate::storage::write_atomic;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};

const MAX_VARIANT_NAME_LEN: usize = 64;
const EDITABLE_OVERLAY_KIND: &str = "ini";
const RESERVED_WINDOWS_NAMES: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewConfigVariant {
    pub name: String,
    pub display_name: Option<String>,
    pub description: Option<String>,
    pub copy_from: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VariantEntryChange {
    Upsert {
        section: String,
        operation: ConfigOverrideOperation,
        key: String,
        value: String,
    },
    Remove {
        section: String,
        key: String,
        operation: Option<ConfigOverrideOperation>,
        value: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VariantFileEdit {
    pub variant_name: String,
    pub source_relative_path: String,
    pub target_relative_path: String,
    pub created_file: bool,
    pub changed: bool,
    pub removed_entries: usize,
    pub content: String,
}

/// Variant names become folder names and the `{Variant}` output token, so they stay path-safe.
pub fn validate_variant_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("O nome da Variant não pode ser vazio.".to_string());
    }
    if trimmed.chars().count() > MAX_VARIANT_NAME_LEN {
        return Err(format!(
            "O nome da Variant pode ter no máximo {MAX_VARIANT_NAME_LEN} caracteres."
        ));
    }
    let valid_chars = trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    if !valid_chars || !trimmed.starts_with(|c: char| c.is_ascii_alphanumeric()) {
        return Err(format!(
            "Nome de Variant inválido: '{trimmed}'. Use letras, números, '_' e '-', começando por letra ou número."
        ));
    }
    if RESERVED_WINDOWS_NAMES
        .iter()
        .any(|reserved| reserved.eq_ignore_ascii_case(trimmed))
    {
        return Err(format!("'{trimmed}' é um nome reservado do Windows."));
    }
    Ok(trimmed.to_string())
}

pub fn create_variant(
    project_dir: &Path,
    request: &NewConfigVariant,
    registry: &OverlayRegistry,
) -> Result<ConfigVariant, String> {
    let name = validate_variant_name(&request.name)?;
    let existing = discover_config_variants(project_dir, registry);
    if existing.iter().any(|v| v.name.eq_ignore_ascii_case(&name)) {
        return Err(format!("Já existe uma Variant chamada '{name}'."));
    }
    let source = match request.copy_from.as_deref().map(str::trim) {
        Some(source_name) if !source_name.is_empty() => existing
            .into_iter()
            .find(|v| v.name.eq_ignore_ascii_case(source_name))
            .map(Some)
            .ok_or_else(|| format!("Variant de origem '{source_name}' não encontrada."))?,
        _ => None,
    };

    let dir = variants_root(project_dir).join(&name);
    let config_dir = dir.join(PROJECT_CONFIG_DIR);
    fs::create_dir_all(&config_dir)
        .map_err(|e| format!("Erro criando pasta da Variant {}: {e}", dir.display()))?;
    if let Some(source) = &source {
        copy_variant_files(source, &dir)?;
    }
    write_manifest(&dir, request)?;
    Ok(load_variant(&dir, &name, registry))
}

fn copy_variant_files(source: &ConfigVariant, destination: &Path) -> Result<(), String> {
    let source_dir = Path::new(&source.root_dir);
    for file in &source.files {
        let from = source_dir.join(&file.source_relative_path);
        let to = destination.join(&file.source_relative_path);
        if let Some(parent) = to.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Erro criando pasta {}: {e}", parent.display()))?;
        }
        fs::copy(&from, &to)
            .map_err(|e| format!("Erro copiando {}: {e}", file.source_relative_path))?;
    }
    Ok(())
}

fn write_manifest(dir: &Path, request: &NewConfigVariant) -> Result<(), String> {
    let manifest = VariantManifest {
        display_name: non_blank(request.display_name.as_deref()),
        description: non_blank(request.description.as_deref()),
    };
    if manifest.display_name.is_none() && manifest.description.is_none() {
        return Ok(());
    }
    let json = serde_json::to_string_pretty(&manifest)
        .map_err(|e| format!("Erro serializando {VARIANT_MANIFEST_FILE}: {e}"))?;
    write_atomic(
        &dir.join(VARIANT_MANIFEST_FILE),
        format!("{json}\n").as_bytes(),
    )
    .map_err(|e| format!("Erro salvando {VARIANT_MANIFEST_FILE}: {e}"))
}

fn non_blank(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
}

/// Accepts `DefaultGame.ini`, `Config/DefaultGame.ini` or `Config/Windows/WindowsGame.ini`,
/// always relative and never leaving the variant folder.
fn parse_relative_file(file: &str) -> Result<PathBuf, String> {
    let normalized = file.trim().replace('\\', "/");
    let mut path = PathBuf::new();
    for part in normalized.split('/').filter(|p| !p.is_empty()) {
        let invalid = part == "."
            || part == ".."
            || part.contains(':')
            || is_hidden(part)
            || !matches!(
                Path::new(part).components().next(),
                Some(Component::Normal(_))
            );
        if invalid {
            return Err(format!(
                "Caminho de arquivo inválido para a Variant: '{file}'."
            ));
        }
        path.push(part);
    }
    if path.as_os_str().is_empty() {
        return Err("Informe o arquivo .ini da Variant.".to_string());
    }
    if path == Path::new(VARIANT_MANIFEST_FILE) {
        return Err(format!(
            "{VARIANT_MANIFEST_FILE} não é um arquivo de configuração."
        ));
    }
    Ok(path)
}

/// Reuses the variant file that already targets the same project file, otherwise places it under `Config/`.
fn resolve_variant_file(
    variant: &ConfigVariant,
    file: &str,
    registry: &OverlayRegistry,
) -> Result<(PathBuf, bool), String> {
    let relative = parse_relative_file(file)?;
    let supported = registry
        .find(&relative)
        .map(|overlay| overlay.kind() == EDITABLE_OVERLAY_KIND)
        .unwrap_or(false);
    if !supported {
        return Err(format!(
            "Só arquivos .ini podem ser editados em uma Variant: '{file}'."
        ));
    }
    let target = to_forward_slashes(&map_to_project_path(&relative));
    if let Some(existing) = variant
        .files
        .iter()
        .find(|f| f.target_relative_path.eq_ignore_ascii_case(&target))
    {
        return Ok((PathBuf::from(&existing.source_relative_path), false));
    }
    let under_config = map_to_project_path(&relative);
    Ok((under_config, true))
}

/// Applies one change to the text of an overlay file. Pure, so the write path stays thin.
pub fn apply_entry_change(text: &str, change: &VariantEntryChange) -> (String, bool, usize) {
    let mut document = IniDocument::parse(text);
    match change {
        VariantEntryChange::Upsert {
            section,
            operation,
            key,
            value,
        } => {
            let changed = document.upsert_entry(section, *operation, key, value);
            (document.render(), changed, 0)
        }
        VariantEntryChange::Remove {
            section,
            key,
            operation,
            value,
        } => {
            let removed = document.remove_entries(section, key, *operation, value.as_deref());
            (document.render(), removed > 0, removed)
        }
    }
}

pub fn validate_entry_change(change: &VariantEntryChange) -> Result<(), String> {
    let (section, key, value) = match change {
        VariantEntryChange::Upsert {
            section,
            key,
            value,
            ..
        } => (section, key, Some(value)),
        VariantEntryChange::Remove {
            section,
            key,
            value,
            ..
        } => (section, key, value.as_ref()),
    };
    let section = section.trim();
    if section.is_empty() || section.contains(['[', ']']) || has_line_break(section) {
        return Err(format!(
            "Seção inválida: '{section}'. Informe o nome sem colchetes."
        ));
    }
    let key = key.trim();
    let bad_key = key.is_empty()
        || key.contains('=')
        || has_line_break(key)
        || key.starts_with(['+', '.', '-', '!', ';', '#']);
    if bad_key {
        return Err(format!(
            "Chave inválida: '{key}'. Informe a chave sem prefixo; a operação define o prefixo."
        ));
    }
    if value.map(|v| has_line_break(v)).unwrap_or(false) {
        return Err("O valor não pode ter quebras de linha.".to_string());
    }
    Ok(())
}

fn has_line_break(text: &str) -> bool {
    text.contains(['\n', '\r'])
}

pub fn edit_variant_file(
    project_dir: &Path,
    variant_name: &str,
    file: &str,
    change: &VariantEntryChange,
    registry: &OverlayRegistry,
) -> Result<VariantFileEdit, String> {
    validate_entry_change(change)?;
    let variant = find_config_variant(project_dir, variant_name, registry)?;
    let (relative, is_new) = resolve_variant_file(&variant, file, registry)?;
    let path = Path::new(&variant.root_dir).join(&relative);

    let (text, encoding) = if is_new {
        (String::new(), TextEncoding::Utf8)
    } else {
        let bytes = fs::read(&path).map_err(|e| format!("Erro lendo {}: {e}", path.display()))?;
        let decoded =
            decode_text(&bytes).map_err(|e| format!("Erro lendo {}: {e}", path.display()))?;
        (decoded.text, decoded.encoding)
    };

    let (content, changed, removed_entries) = apply_entry_change(&text, change);
    let created_file = is_new && changed;
    if changed {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Erro criando pasta {}: {e}", parent.display()))?;
        }
        write_atomic(&path, &encode_text(&content, encoding))
            .map_err(|e| format!("Erro salvando {}: {e}", path.display()))?;
    }

    Ok(VariantFileEdit {
        variant_name: variant.name,
        source_relative_path: to_forward_slashes(&relative),
        target_relative_path: to_forward_slashes(&map_to_project_path(&relative)),
        created_file,
        changed,
        removed_entries,
        content,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_project(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "ubs_variant_editor_{name}_{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn upsert(section: &str, key: &str, value: &str) -> VariantEntryChange {
        VariantEntryChange::Upsert {
            section: section.to_string(),
            operation: ConfigOverrideOperation::Set,
            key: key.to_string(),
            value: value.to_string(),
        }
    }

    #[test]
    fn variant_names_must_be_path_safe() {
        assert_eq!(
            validate_variant_name(" Demo_Build-2 ").unwrap(),
            "Demo_Build-2"
        );
        for bad in [
            "",
            "../x",
            "a b",
            "-x",
            "nul",
            "Com1",
            "a/b",
            &"x".repeat(65),
        ] {
            assert!(validate_variant_name(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn relative_files_cannot_escape_the_variant() {
        assert_eq!(
            parse_relative_file("Config\\Windows\\WindowsGame.ini").unwrap(),
            Path::new("Config").join("Windows").join("WindowsGame.ini")
        );
        for bad in [
            "",
            "../DefaultGame.ini",
            "C:/x.ini",
            ".hidden/x.ini",
            "Variant.json",
        ] {
            assert!(parse_relative_file(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn entry_changes_are_validated() {
        assert!(validate_entry_change(&upsert("S", "Key", "Value")).is_ok());
        assert!(validate_entry_change(&upsert("[S]", "Key", "1")).is_err());
        assert!(validate_entry_change(&upsert("S", "+Key", "1")).is_err());
        assert!(validate_entry_change(&upsert("S", "K=1", "1")).is_err());
        assert!(validate_entry_change(&upsert("S", "Key", "a\nb")).is_err());
    }

    #[test]
    fn creates_copies_and_edits_variants_inside_the_variants_folder() {
        let project = temp_project("flow");
        let registry = OverlayRegistry::default();
        let created = create_variant(
            &project,
            &NewConfigVariant {
                name: "Demo".to_string(),
                display_name: Some("Demo pública".to_string()),
                ..NewConfigVariant::default()
            },
            &registry,
        )
        .unwrap();
        assert_eq!(created.display_name, "Demo pública");
        assert!(created.files.is_empty());

        let edit = edit_variant_file(
            &project,
            "demo",
            "DefaultGame.ini",
            &upsert(
                "/Script/EngineSettings.GeneralProjectSettings",
                "ProjectName",
                "Demo",
            ),
            &registry,
        )
        .unwrap();
        assert!(edit.created_file && edit.changed);
        assert_eq!(edit.source_relative_path, "Config/DefaultGame.ini");
        assert_eq!(
            edit.content,
            "[/Script/EngineSettings.GeneralProjectSettings]\nProjectName=Demo\n"
        );

        let unchanged = edit_variant_file(
            &project,
            "Demo",
            "Config/DefaultGame.ini",
            &upsert(
                "/Script/EngineSettings.GeneralProjectSettings",
                "ProjectName",
                "Demo",
            ),
            &registry,
        )
        .unwrap();
        assert!(!unchanged.changed && !unchanged.created_file);

        assert!(create_variant(
            &project,
            &NewConfigVariant {
                name: "demo".to_string(),
                ..NewConfigVariant::default()
            },
            &registry,
        )
        .is_err());

        let copy = create_variant(
            &project,
            &NewConfigVariant {
                name: "DemoCopy".to_string(),
                copy_from: Some("Demo".to_string()),
                ..NewConfigVariant::default()
            },
            &registry,
        )
        .unwrap();
        assert_eq!(copy.files.len(), 1);
        assert_eq!(copy.display_name, "DemoCopy");

        let removed = edit_variant_file(
            &project,
            "DemoCopy",
            "DefaultGame.ini",
            &VariantEntryChange::Remove {
                section: "/Script/EngineSettings.GeneralProjectSettings".to_string(),
                key: "projectname".to_string(),
                operation: None,
                value: None,
            },
            &registry,
        )
        .unwrap();
        assert_eq!(removed.removed_entries, 1);
        assert_eq!(removed.content, "");

        assert!(edit_variant_file(
            &project,
            "Demo",
            "Readme.md",
            &upsert("S", "A", "1"),
            &registry
        )
        .is_err());

        let _ = fs::remove_dir_all(&project);
    }

    #[test]
    fn edits_keep_the_file_encoding() {
        let project = temp_project("encoding");
        let registry = OverlayRegistry::default();
        let config = variants_root(&project).join("Utf16").join("Config");
        fs::create_dir_all(&config).unwrap();
        fs::write(
            config.join("DefaultEngine.ini"),
            encode_text("[S]\r\nA=1\r\n", TextEncoding::Utf16Le),
        )
        .unwrap();

        edit_variant_file(
            &project,
            "Utf16",
            "DefaultEngine.ini",
            &upsert("S", "B", "2"),
            &registry,
        )
        .unwrap();
        let decoded = decode_text(&fs::read(config.join("DefaultEngine.ini")).unwrap()).unwrap();
        assert_eq!(decoded.encoding, TextEncoding::Utf16Le);
        assert_eq!(decoded.text, "[S]\r\nA=1\r\nB=2\r\n");

        let _ = fs::remove_dir_all(&project);
    }
}

use super::catalog::{discover_config_variants, find_config_variant};
use super::overlay::OverlayRegistry;
use super::session::ConfigVariantApplier;
use super::types::{ConfigVariant, ConfigVariantFilePreview};
use std::path::{Path, PathBuf};

fn project_dir_of(uproject_path: &str) -> Result<PathBuf, String> {
    let path = Path::new(uproject_path.trim());
    if !path.is_file() {
        return Err(format!("Arquivo .uproject não encontrado: {uproject_path}"));
    }
    path.parent()
        .map(Path::to_path_buf)
        .ok_or_else(|| "Diretório do projeto inválido".to_string())
}

#[tauri::command]
pub async fn list_config_variants(uproject_path: String) -> Result<Vec<ConfigVariant>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let project_dir = project_dir_of(&uproject_path)?;
        Ok(discover_config_variants(
            &project_dir,
            &OverlayRegistry::default(),
        ))
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

#[tauri::command]
pub async fn preview_config_variant(
    uproject_path: String,
    variant_name: String,
) -> Result<Vec<ConfigVariantFilePreview>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let project_dir = project_dir_of(&uproject_path)?;
        let registry = OverlayRegistry::default();
        let variant = find_config_variant(&project_dir, &variant_name, &registry)?;
        ConfigVariantApplier::new(&registry).preview(&project_dir, &variant)
    })
    .await
    .map_err(|e| format!("Erro interno: {e}"))?
}

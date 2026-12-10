use super::catalog::{discover_config_variants, find_config_variant};
use super::editor::{
    create_variant, edit_variant_file, NewConfigVariant, VariantEntryChange, VariantFileEdit,
};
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

pub fn list_for_project(uproject_path: &str) -> Result<Vec<ConfigVariant>, String> {
    let project_dir = project_dir_of(uproject_path)?;
    Ok(discover_config_variants(
        &project_dir,
        &OverlayRegistry::default(),
    ))
}

pub fn preview_for_project(
    uproject_path: &str,
    variant_name: &str,
) -> Result<Vec<ConfigVariantFilePreview>, String> {
    let project_dir = project_dir_of(uproject_path)?;
    let registry = OverlayRegistry::default();
    let variant = find_config_variant(&project_dir, variant_name, &registry)?;
    ConfigVariantApplier::new(&registry).preview(&project_dir, &variant)
}

pub fn create_for_project(
    uproject_path: &str,
    request: &NewConfigVariant,
) -> Result<ConfigVariant, String> {
    let project_dir = project_dir_of(uproject_path)?;
    create_variant(&project_dir, request, &OverlayRegistry::default())
}

pub fn edit_for_project(
    uproject_path: &str,
    variant_name: &str,
    file: &str,
    change: &VariantEntryChange,
) -> Result<VariantFileEdit, String> {
    let project_dir = project_dir_of(uproject_path)?;
    edit_variant_file(
        &project_dir,
        variant_name,
        file,
        change,
        &OverlayRegistry::default(),
    )
}

#[tauri::command]
pub async fn list_config_variants(uproject_path: String) -> Result<Vec<ConfigVariant>, String> {
    crate::services::run_blocking(move || list_for_project(&uproject_path)).await
}

#[tauri::command]
pub async fn preview_config_variant(
    uproject_path: String,
    variant_name: String,
) -> Result<Vec<ConfigVariantFilePreview>, String> {
    crate::services::run_blocking(move || preview_for_project(&uproject_path, &variant_name)).await
}

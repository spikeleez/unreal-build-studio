use crate::models::{
    ArtifactCleanupResult, BuildHistoryEntry, DiskVolumeInfo, OutputConfig, OutputRetentionPolicy,
    StoredBuildFolderInfo,
};
use chrono::Local;
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

fn sanitize_folder_name(name: &str) -> String {
    name.chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .collect::<String>()
        .trim()
        .to_string()
}

pub fn resolve_output_dir(
    cfg: &OutputConfig,
    project_name: &str,
    config_name: &str,
    platform: &str,
    version: &str,
    build_number: u32,
    branch: &str,
    short_commit: &str,
) -> PathBuf {
    let root = if cfg.output_root_dir.trim().is_empty() {
        std::env::var("USERPROFILE")
            .map(|p| PathBuf::from(p).join("UnrealSteamBuilds"))
            .unwrap_or_else(|_| PathBuf::from("C:\\UnrealSteamBuilds"))
    } else {
        PathBuf::from(cfg.output_root_dir.trim())
    };

    let date_str = Local::now().format("%Y-%m-%d").to_string();
    let safe_branch = branch.replace('/', "-").replace('\\', "-");
    let tpl = if cfg.folder_name_pattern.trim().is_empty() {
        "{ProjectName}_{Config}_v{Version}"
    } else {
        cfg.folder_name_pattern.as_str()
    };

    let folder = tpl
        .replace("{ProjectName}", project_name)
        .replace("{Config}", config_name)
        .replace("{Platform}", platform)
        .replace("{Version}", version)
        .replace("{Build}", &build_number.to_string())
        .replace("{Branch}", &safe_branch)
        .replace("{ShortCommit}", short_commit)
        .replace("{Date}", &date_str);

    root.join(sanitize_folder_name(&folder))
}

pub fn resolve_zip_path(cfg: &OutputConfig, output_dir: &Path, version: &str) -> PathBuf {
    let folder_name = output_dir
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("UnrealBuild");
    let zip_dir = if cfg.zip_output_dir.trim().is_empty() {
        output_dir
            .parent()
            .unwrap_or(output_dir)
            .to_path_buf()
    } else {
        PathBuf::from(cfg.zip_output_dir.trim())
    };
    let tpl = if cfg.zip_name_pattern.trim().is_empty() {
        "{FolderName}.zip"
    } else {
        cfg.zip_name_pattern.as_str()
    };
    let mut name = tpl
        .replace("{FolderName}", folder_name)
        .replace("{Version}", version);
    if !name.to_lowercase().ends_with(".zip") {
        name.push_str(".zip");
    }
    zip_dir.join(sanitize_folder_name(&name))
}

pub fn dir_size_bytes(dir: &Path) -> u64 {
    if !dir.exists() {
        return 0;
    }
    WalkDir::new(dir)
        .into_iter()
        .flatten()
        .filter_map(|e| e.metadata().ok())
        .filter(|m| m.is_file())
        .map(|m| m.len())
        .sum()
}

fn normalize_path_key(path: &str) -> String {
    path.trim()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

struct RetainedArtifact {
    output_dir: PathBuf,
    zip_path: Option<PathBuf>,
}

fn remove_retained_artifact<F>(artifact: &RetainedArtifact, reason: &str, log: &mut F)
where
    F: FnMut(&str, &str),
{
    if artifact.output_dir.is_dir() {
        log(
            "info",
            &format!("Política de disco ({reason}): removendo {}", artifact.output_dir.display()),
        );
        if let Err(e) = fs::remove_dir_all(&artifact.output_dir) {
            log(
                "warn",
                &format!("Não foi possível remover pasta antiga {}: {e}", artifact.output_dir.display()),
            );
        }
    }
    if let Some(zip) = artifact.zip_path.as_ref().filter(|z| z.is_file()) {
        log("info", &format!("Política de disco ({reason}): removendo {}", zip.display()));
        if let Err(e) = fs::remove_file(zip) {
            log("warn", &format!("Não foi possível remover ZIP antigo {}: {e}", zip.display()));
        }
    }
}

pub fn enforce_retention_policy<F>(
    cfg: &OutputConfig,
    current_output: &Path,
    profile_id: &str,
    history: &[BuildHistoryEntry],
    mut log: F,
) where
    F: FnMut(&str, &str),
{
    let cur_norm = normalize_path_key(&current_output.to_string_lossy());

    let mut past_artifacts: Vec<RetainedArtifact> = Vec::new();
    let mut seen_keys = HashSet::new();
    for entry in history {
        if entry.pinned || entry.profile_id != profile_id || entry.output_path.trim().is_empty() {
            continue;
        }
        let norm = normalize_path_key(&entry.output_path);
        if norm == cur_norm || !seen_keys.insert(norm) {
            continue;
        }
        let output_dir = PathBuf::from(entry.output_path.trim());
        let zip_path = entry
            .zip_path
            .as_deref()
            .map(str::trim)
            .filter(|z| !z.is_empty())
            .map(PathBuf::from);
        let has_zip = zip_path.as_ref().map(|z| z.is_file()).unwrap_or(false);
        if output_dir.is_dir() || has_zip {
            past_artifacts.push(RetainedArtifact { output_dir, zip_path });
        }
    }

    match cfg.retention_policy {
        OutputRetentionPolicy::KeepAll => {}
        OutputRetentionPolicy::ReplacePrevious => {
            for old in &past_artifacts {
                remove_retained_artifact(old, "Substituir anterior", &mut log);
            }
        }
        OutputRetentionPolicy::KeepLastN => {
            let keep_previous = cfg.keep_last_count.saturating_sub(1);
            let reason = format!("Manter últimas {}", cfg.keep_last_count);
            for old in past_artifacts.iter().skip(keep_previous) {
                remove_retained_artifact(old, &reason, &mut log);
            }
        }
    }
}

pub fn compress_folder_to_zip<F>(
    source_dir: &Path,
    zip_path: &Path,
    mut log: F,
) -> Result<u64, String>
where
    F: FnMut(&str, &str),
{
    if !source_dir.exists() {
        return Err(format!(
            "Pasta da build não encontrada para compactar: {}",
            source_dir.display()
        ));
    }
    if let Some(parent) = zip_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Erro criando diretório do .zip: {e}"))?;
    }

    let root_name = source_dir
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Build");

    log(
        "info",
        &format!(
            "Compactando {} -> {} (preservando pasta original)...",
            source_dir.display(),
            zip_path.display()
        ),
    );

    let file = File::create(zip_path)
        .map_err(|e| format!("Erro criando arquivo {}: {e}", zip_path.display()))?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .compression_level(Some(5))
        .large_file(true);

    let mut buf = vec![0u8; 256 * 1024];
    let mut file_count = 0usize;

    for entry in WalkDir::new(source_dir).into_iter().flatten() {
        let path = entry.path();
        let rel = match path.strip_prefix(source_dir) {
            Ok(r) => r,
            Err(_) => continue,
        };
        if rel.as_os_str().is_empty() {
            continue;
        }
        let zip_entry_name = format!(
            "{}/{}",
            root_name,
            rel.to_string_lossy().replace('\\', "/")
        );

        if path.is_dir() {
            zip.add_directory(format!("{zip_entry_name}/"), options)
                .map_err(|e| format!("Erro adicionando pasta no zip: {e}"))?;
        } else if path.is_file() {
            zip.start_file(&zip_entry_name, options)
                .map_err(|e| format!("Erro iniciando arquivo no zip: {e}"))?;
            let mut f = File::open(path)
                .map_err(|e| format!("Erro lendo {} para zip: {e}", path.display()))?;
            loop {
                let n = f
                    .read(&mut buf)
                    .map_err(|e| format!("Erro lendo bytes para zip: {e}"))?;
                if n == 0 {
                    break;
                }
                zip.write_all(&buf[..n])
                    .map_err(|e| format!("Erro escrevendo zip: {e}"))?;
            }
            file_count += 1;
        }
    }

    zip.finish()
        .map_err(|e| format!("Erro finalizando arquivo zip: {e}"))?;

    let size = fs::metadata(zip_path).map(|m| m.len()).unwrap_or(0);
    let mb = size as f64 / (1024.0 * 1024.0);
    log(
        "success",
        &format!(
            "Compactação concluída: {file_count} arquivos em {} ({mb:.1} MB). Pasta original mantida.",
            zip_path.display()
        ),
    );
    Ok(size)
}

#[cfg(windows)]
pub fn get_volume_space(root_path: &Path) -> (u64, u64) {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    let mut check = root_path.to_path_buf();
    while !check.exists() {
        if let Some(parent) = check.parent() {
            if parent == check {
                break;
            }
            check = parent.to_path_buf();
        } else {
            break;
        }
    }
    let wide: Vec<u16> = check
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let mut free_avail: u64 = 0;
    let mut total_bytes: u64 = 0;
    let mut total_free: u64 = 0;
    let ok = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free_avail as *mut u64,
            &mut total_bytes as *mut u64,
            &mut total_free as *mut u64,
        )
    };
    if ok != 0 {
        (free_avail, total_bytes)
    } else {
        (0, 0)
    }
}

#[cfg(not(windows))]
pub fn get_volume_space(_root_path: &Path) -> (u64, u64) {
    (0, 0)
}

pub fn collect_disk_volume_info(root_path: &str, history: &[BuildHistoryEntry]) -> DiskVolumeInfo {
    let root = if root_path.trim().is_empty() {
        std::env::var("USERPROFILE")
            .map(|p| PathBuf::from(p).join("UnrealSteamBuilds"))
            .unwrap_or_else(|_| PathBuf::from("C:\\UnrealSteamBuilds"))
    } else {
        PathBuf::from(root_path.trim())
    };
    let (free_bytes, total_bytes) = get_volume_space(&root);
    let mut seen_paths = HashSet::new();
    let mut items = Vec::new();
    let mut tracked_builds_bytes = 0u64;

    for entry in history {
        let out_trimmed = entry.output_path.trim();
        if out_trimmed.is_empty() {
            continue;
        }
        let norm = out_trimmed
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_lowercase();
        if !seen_paths.insert(norm) {
            continue;
        }
        let p = Path::new(out_trimmed);
        let dir_exists = p.exists();
        let zip_exists = entry
            .zip_path
            .as_deref()
            .map(|z| !z.trim().is_empty() && Path::new(z).exists())
            .unwrap_or(false);
        if !dir_exists && !zip_exists {
            continue;
        }
        let mut size = if dir_exists {
            if entry.output_size_bytes > 0 {
                entry.output_size_bytes
            } else {
                dir_size_bytes(p)
            }
        } else {
            0
        };
        if let Some(zp) = entry.zip_path.as_deref() {
            if let Ok(meta) = fs::metadata(zp) {
                size = size.saturating_add(meta.len());
            }
        }
        tracked_builds_bytes = tracked_builds_bytes.saturating_add(size);
        let folder_label = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&entry.version)
            .to_string();
        items.push(StoredBuildFolderInfo {
            history_id: entry.id.clone(),
            project_name: entry.project_name.clone(),
            version: entry.version.clone(),
            build_number: entry.build_number,
            label: folder_label,
            output_path: entry.output_path.clone(),
            zip_path: entry.zip_path.clone(),
            size_bytes: size,
            pinned: entry.pinned,
            status: entry.status.clone(),
            finished_at: entry.finished_at.clone(),
        });
    }

    DiskVolumeInfo {
        root_path: root.to_string_lossy().to_string(),
        free_bytes,
        total_bytes,
        tracked_builds_bytes,
        items,
    }
}

pub fn delete_artifacts_for_entries(
    history: &mut Vec<BuildHistoryEntry>,
    ids: &[String],
) -> ArtifactCleanupResult {
    let target_ids: HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
    let mut deleted_count = 0usize;
    let mut freed_bytes = 0u64;
    let mut errors = Vec::new();

    for entry in history.iter_mut() {
        if !target_ids.contains(entry.id.as_str()) {
            continue;
        }
        if entry.pinned {
            errors.push(format!(
                "Build #{} está fixada e foi ignorada.",
                entry.build_number
            ));
            continue;
        }
        let mut removed_any = false;
        let out = entry.output_path.trim();
        if !out.is_empty() {
            let p = Path::new(out);
            if p.exists() {
                let sz = if entry.output_size_bytes > 0 {
                    entry.output_size_bytes
                } else {
                    dir_size_bytes(p)
                };
                match fs::remove_dir_all(p) {
                    Ok(_) => {
                        freed_bytes = freed_bytes.saturating_add(sz);
                        entry.output_size_bytes = 0;
                        removed_any = true;
                    }
                    Err(e) => errors.push(format!("Erro removendo {}: {e}", p.display())),
                }
            }
        }
        if let Some(zp) = entry.zip_path.clone() {
            let zp_path = Path::new(zp.trim());
            if !zp.trim().is_empty() && zp_path.exists() {
                let sz = fs::metadata(zp_path).map(|m| m.len()).unwrap_or(0);
                match fs::remove_file(zp_path) {
                    Ok(_) => {
                        freed_bytes = freed_bytes.saturating_add(sz);
                        entry.zip_path = None;
                        removed_any = true;
                    }
                    Err(e) => {
                        errors.push(format!("Erro removendo ZIP {}: {e}", zp_path.display()))
                    }
                }
            }
        }
        if removed_any {
            deleted_count += 1;
        }
    }

    ArtifactCleanupResult {
        deleted_count,
        freed_bytes,
        errors,
    }
}

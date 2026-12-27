use super::process::run_observed;
use super::SyncObserver;
use crate::git_ops::{
    get_git_repo_root, git_cmd_for_submodules, list_configured_submodules, resolve_git_dir,
    run_git_capture, run_git_cmd_capture, run_git_readonly_capture, IGNORE_SUBMODULES_ARG,
};
use crate::models::{BuildProfile, GlobalSettings};
use crate::output_mgr::{dir_size_bytes, get_volume_space};
use crate::storage::default_worktree_root;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const PROFILE_ID_LEN: usize = 8;
const BYTES_PER_GB: f64 = 1024.0 * 1024.0 * 1024.0;
/// Room for the build itself on top of the files of the branch.
const FREE_SPACE_MARGIN_BYTES: u64 = 5 * 1024 * 1024 * 1024;
/// File inside the Git folder of the worktrees created by the app.
const OWNER_MARKER: &str = "unreal-build-studio";

/// Folder of the profile's build copy: one Git worktree, reused by every build of a branch that is
/// not open in the working copy. `Intermediate`, `Saved` and other ignored folders survive between
/// builds, so only the first one starts cold.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BuildCopyLocation {
    pub path: PathBuf,
    /// Folders chosen by the user are never deleted to recover from a broken state.
    is_managed: bool,
}

impl BuildCopyLocation {
    pub fn for_profile(profile: &BuildProfile, settings: &GlobalSettings) -> Self {
        let project_name = Path::new(profile.uproject_path.trim())
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("Project");
        let resolve = |root: &str| Self::resolve(&profile.git_config.worktree_path, root, project_name, &profile.id);

        let location = resolve(&settings.default_worktree_root);
        if location.path.exists() {
            return location;
        }
        match root_on_project_drive(&settings.default_worktree_root, &default_worktree_root(), &profile.uproject_path) {
            Some(root) => resolve(&root),
            None => location,
        }
    }

    pub fn resolve(custom_path: &str, root: &str, project_name: &str, profile_id: &str) -> Self {
        let custom = custom_path.trim();
        if !custom.is_empty() {
            return Self { path: PathBuf::from(custom), is_managed: false };
        }
        let root = PathBuf::from(root.trim());
        // Copies made before v3 were named after the full profile id.
        let legacy = root.join(profile_id);
        let path = if legacy.is_dir() {
            legacy
        } else {
            // Unreal still hits the 260-character path limit, so the name stays short.
            let short_id: String = profile_id.chars().take(PROFILE_ID_LEN).collect();
            root.join(format!("{project_name}-{short_id}"))
        };
        Self { path, is_managed: true }
    }

    pub fn is_managed(&self) -> bool {
        self.is_managed
    }
}

/// The untouched default root is on the system drive, often too small for a second copy of a game
/// kept somewhere else.
pub(super) fn root_on_project_drive(root: &str, default_root: &str, uproject_path: &str) -> Option<String> {
    let root = root.trim();
    let project_drive = drive_letter(uproject_path)?;
    if root != default_root || drive_letter(root) == Some(project_drive) {
        return None;
    }
    let folder = root.rsplit(['\\', '/']).next()?;
    Some(format!("{project_drive}:\\{folder}"))
}

fn drive_letter(path: &str) -> Option<char> {
    let mut chars = path.trim().chars();
    let letter = chars.next().filter(char::is_ascii_alphabetic)?;
    (chars.next() == Some(':')).then_some(letter.to_ascii_uppercase())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildCopyStatus {
    pub path: String,
    pub exists: bool,
    /// Size on disk when it exists, otherwise what creating it is expected to take.
    pub size_bytes: u64,
    pub free_bytes: u64,
    pub has_room: bool,
}

pub fn inspect_build_copy(project_dir: &Path, location: &BuildCopyLocation) -> BuildCopyStatus {
    let exists = location.path.join(".git").exists();
    let size_bytes = if exists {
        dir_size_bytes(&location.path)
    } else {
        get_git_repo_root(project_dir).map(|root| tracked_size_bytes(&root)).unwrap_or(0)
    };
    let (free_bytes, total_bytes) = get_volume_space(&location.path);
    BuildCopyStatus {
        path: location.path.to_string_lossy().to_string(),
        exists,
        size_bytes,
        free_bytes,
        has_room: exists || fits_new_copy(size_bytes, free_bytes, total_bytes),
    }
}

pub fn remove_build_copy(project_dir: &Path, location: &BuildCopyLocation) -> Result<(), String> {
    let repo_root = get_git_repo_root(project_dir)
        .ok_or_else(|| "Nenhum repositório Git encontrado neste projeto.".to_string())?;
    if !location.path.exists() {
        return Ok(());
    }
    if !is_worktree_of(&repo_root, &location.path) {
        return Err(format!("{} não é uma pasta de build deste projeto.", location.path.display()));
    }
    ensure_not_used_by_hand(location)?;
    let path = location.path.to_string_lossy().to_string();
    run_git_capture(&repo_root, &["worktree", "remove", "--force", &path])
        .map(|_| ())
        .map_err(|e| format!("Não foi possível apagar a pasta de build: {e}"))
}

pub(super) fn checkout(
    location: &BuildCopyLocation,
    repo_root: &Path,
    commit: &str,
    git: impl Fn(&Path) -> Command,
    observer: &mut dyn SyncObserver,
) -> Result<(), String> {
    let copy_dir = &location.path;
    if is_reusable(location, repo_root)? {
        observer.log("info", &format!("Usando a pasta de build em {}", copy_dir.display()));
        remove_orphan_lock(copy_dir);
    } else {
        create(copy_dir, repo_root, commit, observer)?;
    }
    run_observed(
        git(copy_dir),
        &["-c", "submodule.recurse=false", "checkout", "--force", "--detach", "--progress", commit],
        observer,
    )?;
    run_git_capture(copy_dir, &["clean", "-ffd"]).map(|_| ())
}

fn create(
    copy_dir: &Path,
    repo_root: &Path,
    commit: &str,
    observer: &mut dyn SyncObserver,
) -> Result<(), String> {
    let needed = tracked_size_bytes(repo_root);
    ensure_free_space(copy_dir, needed)?;
    observer.log(
        "info",
        &format!(
            "Primeira build de outra branch: criando a pasta de build em {} (cerca de {:.1} GB). As próximas reaproveitam essa pasta.",
            copy_dir.display(),
            needed as f64 / BYTES_PER_GB
        ),
    );
    if let Some(parent) = copy_dir.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Erro criando {}: {e}", parent.display()))?;
    }
    // `--force` reuses the registration left behind when the folder was deleted by hand.
    run_git_capture(
        repo_root,
        &["worktree", "add", "--force", "--no-checkout", "--detach", &copy_dir.to_string_lossy(), commit],
    )
    .and_then(|_| match owner_marker(copy_dir) {
        Some(marker) => fs::write(marker, "").map_err(|e| e.to_string()),
        None => Ok(()),
    })
    .map_err(|e| format!("Não foi possível criar a pasta de build: {e}"))
}

fn is_reusable(location: &BuildCopyLocation, repo_root: &Path) -> Result<bool, String> {
    let copy_dir = &location.path;
    if !copy_dir.exists() || is_empty_dir(copy_dir) {
        return Ok(false);
    }
    if !is_worktree_of(repo_root, copy_dir) && copy_dir.join(".git").is_file() {
        // The repository was moved: its worktrees keep pointing at the old path until repaired.
        let _ = run_git_capture(repo_root, &["worktree", "repair", &copy_dir.to_string_lossy()]);
    }
    if is_worktree_of(repo_root, copy_dir) {
        return ensure_not_used_by_hand(location).map(|_| true);
    }
    if !location.is_managed {
        return Err(format!(
            "{} já tem arquivos e não é uma pasta de build deste projeto. Escolha uma pasta vazia nas opções de Git.",
            copy_dir.display()
        ));
    }
    fs::remove_dir_all(copy_dir)
        .map_err(|e| format!("Não foi possível refazer a pasta de build em {}: {e}", copy_dir.display()))?;
    Ok(false)
}

/// A folder chosen by the user can be a worktree where someone works, and a build overwrites it.
fn ensure_not_used_by_hand(location: &BuildCopyLocation) -> Result<(), String> {
    if location.is_managed {
        return Ok(());
    }
    let copy_dir = &location.path;
    // The app always leaves its copy detached.
    let is_on_branch = run_git_readonly_capture(copy_dir, &["symbolic-ref", "--quiet", "HEAD"]).is_ok();
    let was_made_by_app = owner_marker(copy_dir).is_some_and(|marker| marker.exists());
    let is_clean = || {
        run_git_readonly_capture(copy_dir, &["status", "--porcelain", IGNORE_SUBMODULES_ARG])
            .is_ok_and(|out| out.trim().is_empty())
    };
    if !is_on_branch && (was_made_by_app || is_clean()) {
        return Ok(());
    }
    Err(format!(
        "{} é usada fora do app e pode ter trabalho que ainda não foi commitado. Escolha uma pasta vazia nas opções de Git.",
        copy_dir.display()
    ))
}

fn owner_marker(copy_dir: &Path) -> Option<PathBuf> {
    resolve_git_dir(copy_dir).map(|git_dir| git_dir.join(OWNER_MARKER))
}

fn is_empty_dir(dir: &Path) -> bool {
    fs::read_dir(dir).map(|mut entries| entries.next().is_none()).unwrap_or(false)
}

fn is_worktree_of(repo_root: &Path, candidate: &Path) -> bool {
    // A folder without `.git` would answer for whatever repository contains it.
    if !candidate.join(".git").is_file() {
        return false;
    }
    match (common_git_dir(repo_root), common_git_dir(candidate)) {
        (Some(repo), Some(copy)) => repo == copy,
        _ => false,
    }
}

fn common_git_dir(repo_dir: &Path) -> Option<PathBuf> {
    let raw = run_git_readonly_capture(repo_dir, &["rev-parse", "--git-common-dir"]).ok()?;
    fs::canonicalize(repo_dir.join(raw.trim())).ok()
}

/// Only the app writes to the build copy, so a lock found before starting belongs to a run that died.
fn remove_orphan_lock(copy_dir: &Path) {
    if let Some(git_dir) = resolve_git_dir(copy_dir) {
        let _ = fs::remove_file(git_dir.join("index.lock"));
    }
}

/// A volume that reports no size is a network folder that cannot be measured.
fn fits_new_copy(needed: u64, free: u64, total: u64) -> bool {
    total == 0 || free >= needed.saturating_add(FREE_SPACE_MARGIN_BYTES)
}

fn ensure_free_space(copy_dir: &Path, needed: u64) -> Result<(), String> {
    let (free, total) = get_volume_space(copy_dir);
    if fits_new_copy(needed, free, total) {
        return Ok(());
    }
    Err(format!(
        "Gerar uma branch que não está aberta usa uma segunda pasta do projeto, com cerca de {:.1} GB, e {} tem {:.1} GB livres. Libere espaço, escolha outro local nas opções de Git ou abra a branch na sua pasta.",
        needed as f64 / BYTES_PER_GB,
        copy_dir.display(),
        free as f64 / BYTES_PER_GB
    ))
}

/// Tracked files as they are on disk, which counts Git LFS content instead of its pointers.
fn tracked_size_bytes(repo_root: &Path) -> u64 {
    run_git_readonly_capture(repo_root, &["ls-files", "-z"])
        .unwrap_or_default()
        .split('\0')
        .filter(|path| !path.is_empty())
        .filter_map(|path| fs::symlink_metadata(repo_root.join(path)).ok())
        .filter(|meta| meta.is_file())
        .map(|meta| meta.len())
        .sum()
}

/// Clones the submodules of a new build copy from the ones already on this machine, so only the
/// objects missing here come from the network.
pub(super) fn seed_submodules(
    repo_root: &Path,
    copy_dir: &Path,
    pat: Option<&str>,
    observer: &mut dyn SyncObserver,
) {
    let Some(modules_dir) = common_git_dir(repo_root).map(|dir| dir.join("modules")) else {
        return;
    };
    for submodule in list_configured_submodules(copy_dir) {
        let local_clone = modules_dir.join(&submodule.name);
        if copy_dir.join(&submodule.path).join(".git").exists() || !local_clone.is_dir() {
            continue;
        }
        if observer.is_cancelled() {
            return;
        }
        observer.log("info", &format!("Copiando o submódulo '{}' deste PC...", submodule.path));
        // The regular submodule update that follows handles whatever fails here.
        let _ = run_git_cmd_capture(
            git_cmd_for_submodules(copy_dir, pat, false),
            &[
                "submodule",
                "update",
                "--init",
                "--reference",
                &local_clone.to_string_lossy(),
                "--dissociate",
                "--",
                &submodule.path,
            ],
        );
    }
}

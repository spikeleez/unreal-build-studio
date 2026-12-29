//! The separate folder where a branch that is not open is built.

use super::checkout::{common_git_dir, is_worktree_of, worktrees_inside, RegisteredWorktree, WorktreeFiller};
use super::hard_links::own_size_bytes;
use super::lfs::CommitFiles;
use super::unsaved_work::may_hold_work;
use super::SyncObserver;
use crate::git_ops::{get_git_repo_root, resolve_git_dir, run_git_capture, run_git_readonly_capture, IGNORE_SUBMODULES_ARG};
use crate::models::{BuildProfile, GlobalSettings};
use crate::output_mgr::get_volume_space;
use crate::storage::default_worktree_root;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use uuid::Uuid;

const PROFILE_ID_LEN: usize = 8;
const BYTES_PER_GB: f64 = 1024.0 * 1024.0 * 1024.0;
/// Room for the build itself on top of the files of the branch.
const FREE_SPACE_MARGIN_BYTES: u64 = 5 * 1024 * 1024 * 1024;
/// File inside the Git folder of the worktrees created by the app.
const OWNER_MARKER: &str = "unreal-build-studio";
/// Content of the marker in the copies that end with the build, and in the ones that stay on request.
/// Older versions left it empty.
const TEMPORARY: &str = "temporary";
const KEPT: &str = "kept";
/// Copies on their way out are renamed first, so the next build never waits for the disk.
pub(super) const DISCARDED_PREFIX: &str = ".apagando-";
/// Unreal tools may still hold files for a moment after a build.
pub const PATIENT_ATTEMPTS: usize = 6;
const DISCARD_RETRY_DELAY: Duration = Duration::from_millis(500);

/// Folder of the profile's build copy: one Git worktree that exists while its builds run. It stays
/// between builds only for the profiles that ask for it, to compile just the code that changed.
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

    /// Folders where the app puts the copies of a profile by itself.
    pub fn managed_roots(profile: &BuildProfile, settings: &GlobalSettings) -> Vec<PathBuf> {
        let root = settings.default_worktree_root.trim();
        let on_drive = root_on_project_drive(root, &default_worktree_root(), &profile.uproject_path);
        [Some(root.to_string()), on_drive].into_iter().flatten().map(PathBuf::from).collect()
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
    /// Disk space that deleting it gives back.
    pub size_bytes: u64,
}

pub fn inspect_build_copy(location: &BuildCopyLocation) -> BuildCopyStatus {
    let exists = location.path.join(".git").exists();
    BuildCopyStatus {
        path: location.path.to_string_lossy().to_string(),
        exists,
        size_bytes: if exists { own_size_bytes(&location.path) } else { 0 },
    }
}

pub fn remove_build_copy(project_dir: &Path, location: &BuildCopyLocation) -> Result<(), String> {
    remove_with_attempts(project_dir, location, PATIENT_ATTEMPTS)
}

fn remove_with_attempts(project_dir: &Path, location: &BuildCopyLocation, attempts: usize) -> Result<(), String> {
    if !location.path.exists() {
        return Ok(());
    }
    let repo_root = get_git_repo_root(project_dir)
        .ok_or_else(|| "Nenhum repositório Git encontrado neste projeto.".to_string())?;
    if !is_worktree_of(&repo_root, &location.path) {
        return Err(format!("{} não é uma pasta de build deste projeto.", location.path.display()));
    }
    ensure_not_used_by_hand(location)?;
    discard(&location.path, attempts)
}

/// Ends the copy of the builds that just finished, unless it stays between builds.
pub fn release_build_copy(project_dir: &Path, location: &BuildCopyLocation, attempts: usize) -> Result<(), String> {
    if is_temporary(&location.path) {
        remove_with_attempts(project_dir, location, attempts)
    } else {
        Ok(())
    }
}

/// Deletes a worktree. The space comes back in the background, and the folder is gone at once.
pub(super) fn discard(copy_dir: &Path, attempts: usize) -> Result<(), String> {
    let worktrees = common_git_dir(copy_dir).map(|git_dir| worktrees_inside(&git_dir, copy_dir)).unwrap_or_default();
    let default_root = PathBuf::from(default_worktree_root());
    let app_root = copy_dir
        .parent()
        .filter(|root| root.file_name() == default_root.file_name())
        .map(Path::to_path_buf);
    let discarded = copy_dir.with_file_name(format!("{DISCARDED_PREFIX}{}", Uuid::new_v4().simple()));
    rename_when_free(copy_dir, &discarded, attempts)
        .map_err(|e| format!("Não foi possível apagar a pasta de build em {}: {e}", copy_dir.display()))?;
    worktrees.iter().for_each(RegisteredWorktree::forget);
    std::thread::spawn(move || {
        let _ = fs::remove_dir_all(&discarded);
        // Fails, as it should, while the folder has anything else.
        let _ = app_root.map(fs::remove_dir);
    });
    Ok(())
}

fn rename_when_free(from: &Path, to: &Path, attempts: usize) -> std::io::Result<()> {
    let mut attempt = 1;
    loop {
        match fs::rename(from, to) {
            Err(_) if attempt < attempts => {
                attempt += 1;
                std::thread::sleep(DISCARD_RETRY_DELAY);
            }
            result => return result,
        }
    }
}

pub(super) fn checkout(
    location: &BuildCopyLocation,
    repo_root: &Path,
    commit: &str,
    keeps_copy: bool,
    filler: &WorktreeFiller,
    observer: &mut dyn SyncObserver,
) -> Result<(), String> {
    let copy_dir = &location.path;
    let mut reuses = is_reusable(location, repo_root)?;
    let is_ours = reuses && (location.is_managed || was_made_by_app(copy_dir));
    let only_builds_wrote = is_temporary(copy_dir) || (keeps_copy && marker_of(copy_dir).as_deref() == Some(KEPT));
    if is_ours && !only_builds_wrote && may_hold_work(copy_dir) {
        let saved_dir = set_aside(copy_dir, repo_root)?;
        observer.log(
            "warn",
            &format!(
                "A pasta de build anterior pode ter alterações suas e foi guardada em {}. Apague quando não precisar dela.",
                saved_dir.display()
            ),
        );
        reuses = false;
    }
    if !reuses {
        create(copy_dir, repo_root, commit, keeps_copy, observer)?;
    } else {
        observer.log("info", &format!("Usando a pasta de build em {}", copy_dir.display()));
        if is_ours {
            mark(copy_dir, keeps_copy).map_err(|e| e.to_string())?;
        }
    }
    filler.fill(copy_dir, commit, observer)
}

/// Takes a copy someone may have worked in out of the way of the build, with everything it has.
fn set_aside(copy_dir: &Path, repo_root: &Path) -> Result<PathBuf, String> {
    let name = copy_dir.file_name().unwrap_or_default().to_string_lossy();
    let saved_dir = std::iter::once(String::new())
        .chain((2u32..).map(|copy| format!("-{copy}")))
        .map(|suffix| copy_dir.with_file_name(format!("{name}-guardada{suffix}")))
        .find(|candidate| !candidate.exists())
        .ok_or_else(|| format!("Sem lugar para guardar {}.", copy_dir.display()))?;
    rename_when_free(copy_dir, &saved_dir, PATIENT_ATTEMPTS).map_err(|e| {
        format!(
            "A pasta de build em {} pode ter alterações suas e está aberta em outro programa. Feche o programa e tente de novo. Detalhe: {e}",
            copy_dir.display()
        )
    })?;
    run_git_capture(repo_root, &["worktree", "repair", &saved_dir.to_string_lossy()])?;
    Ok(saved_dir)
}

fn create(
    copy_dir: &Path,
    repo_root: &Path,
    commit: &str,
    keeps_copy: bool,
    observer: &mut dyn SyncObserver,
) -> Result<(), String> {
    ensure_free_space(copy_dir, space_needed(repo_root, commit, copy_dir)?)?;
    let lifetime = if keeps_copy {
        "As próximas builds reaproveitam essa pasta."
    } else {
        "Ela é apagada quando a build termina."
    };
    observer.log("info", &format!("Criando a pasta de build em {}. {lifetime}", copy_dir.display()));
    if let Some(parent) = copy_dir.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Erro criando {}: {e}", parent.display()))?;
    }
    // `--force` reuses the registration left behind when the folder was deleted by hand.
    run_git_capture(
        repo_root,
        &["worktree", "add", "--force", "--no-checkout", "--detach", &copy_dir.to_string_lossy(), commit],
    )
    .and_then(|_| mark(copy_dir, keeps_copy).map_err(|e| e.to_string()))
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
    let is_clean = || {
        run_git_readonly_capture(copy_dir, &["status", "--porcelain", IGNORE_SUBMODULES_ARG])
            .is_ok_and(|out| out.trim().is_empty())
    };
    if !is_on_branch && (was_made_by_app(copy_dir) || is_clean()) {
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

fn mark(copy_dir: &Path, keeps_copy: bool) -> std::io::Result<()> {
    owner_marker(copy_dir).map_or(Ok(()), |marker| fs::write(marker, if keeps_copy { KEPT } else { TEMPORARY }))
}

fn marker_of(copy_dir: &Path) -> Option<String> {
    owner_marker(copy_dir).and_then(|marker| fs::read_to_string(marker).ok())
}

pub(super) fn was_made_by_app(copy_dir: &Path) -> bool {
    owner_marker(copy_dir).is_some_and(|marker| marker.is_file())
}

/// Nobody works in a copy that only exists while a build runs, whatever a stopped build left in it.
pub(super) fn is_temporary(copy_dir: &Path) -> bool {
    marker_of(copy_dir).as_deref() == Some(TEMPORARY)
}

/// `EggSmash-7f9c1b52`, or the whole profile id in the copies made before v3.
pub(super) fn looks_like_copy_name(name: &str) -> bool {
    let is_short_id = |id: &str| id.len() == PROFILE_ID_LEN && id.bytes().all(|byte| byte.is_ascii_hexdigit());
    Uuid::parse_str(name).is_ok() || name.rsplit_once('-').is_some_and(|(_, id)| is_short_id(id))
}

fn is_empty_dir(dir: &Path) -> bool {
    fs::read_dir(dir).map(|mut entries| entries.next().is_none()).unwrap_or(false)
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
        "Gerar uma branch que não está aberta usa cerca de {:.1} GB durante a build, além do espaço da própria build, e {} tem {:.1} GB livres. Libere espaço, escolha outro local nas opções de Git ou abra a branch na sua pasta.",
        needed as f64 / BYTES_PER_GB,
        copy_dir.display(),
        free as f64 / BYTES_PER_GB
    ))
}

/// LFS files cost nothing on the drive of the repository, where the copy links to them.
fn space_needed(repo_root: &Path, commit: &str, copy_dir: &Path) -> Result<u64, String> {
    // Measuring a partial clone downloads its files one by one.
    if run_git_readonly_capture(repo_root, &["config", "--get", "extensions.partialclone"]).is_ok() {
        return Ok(0);
    }
    let files = CommitFiles::read(repo_root, commit)?;
    let drive = |path: &Path| drive_letter(&path.to_string_lossy());
    Ok(files.regular_bytes + files.copied_lfs_bytes(drive(repo_root) == drive(copy_dir)))
}

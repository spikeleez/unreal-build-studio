//! Finds the build copies nobody needs anymore: the ones older versions kept, and the ones of builds
//! that were cut short.

use super::build_copy::{
    discard, is_temporary, looks_like_copy_name, own_size_bytes, was_made_by_app, DISCARDED_PREFIX,
};
use super::checkout::common_git_dir;
use crate::git_ops::{list_configured_submodules, resolve_git_dir, run_git_readonly_capture};
use crate::path_keys::normalize_path_key;
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

/// Unreal writes here on every build, and not every project ignores these folders.
const BUILD_OUTPUT_FOLDERS: &[&str] = &["Binaries", "DerivedDataCache", "Intermediate", "Saved"];

/// How this and older versions moved the `HEAD` of a copy and of its submodules.
const HEAD_MOVES_OF_THE_APP: &[&str] = &["checkout:", "clone:", "reset: moving to HEAD"];

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClearedCopies {
    pub removed: usize,
    pub freed_bytes: u64,
    /// Copies left alone because someone may have worked in them.
    pub kept_paths: Vec<String>,
}

/// Deletes what is left in the folders where the app makes its copies. `in_use` are the copies some
/// profile keeps between builds, and `is_idle` tells whether no build is running at that moment.
pub fn clear_leftovers(roots: &[PathBuf], in_use: &[PathBuf], is_idle: &dyn Fn() -> bool) -> ClearedCopies {
    let in_use: HashSet<String> = in_use.iter().map(|path| normalize_path_key(&path.to_string_lossy())).collect();
    let mut cleared = ClearedCopies::default();
    for dir in roots.iter().flat_map(|root| subfolders(root)) {
        let name = dir.file_name().unwrap_or_default().to_string_lossy().to_string();
        if name.starts_with(DISCARDED_PREFIX) {
            let _ = fs::remove_dir_all(&dir);
            continue;
        }
        let is_copy = dir.join(".git").is_file() && (was_made_by_app(&dir) || looks_like_copy_name(&name));
        if !is_copy || in_use.contains(&normalize_path_key(&dir.to_string_lossy())) {
            continue;
        }
        if !is_temporary(&dir) && may_hold_work(&dir) {
            cleared.kept_paths.push(dir.to_string_lossy().to_string());
            continue;
        }
        let size = own_size_bytes(&dir);
        if is_idle() && discard(&dir).is_ok() {
            cleared.removed += 1;
            cleared.freed_bytes += size;
        }
    }
    cleared
}

fn subfolders(root: &Path) -> Vec<PathBuf> {
    fs::read_dir(root)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.is_dir())
        .collect()
}

/// Anything the app and its builds would not leave behind by themselves counts as someone's work.
fn may_hold_work(copy_dir: &Path) -> bool {
    has_autosaves(copy_dir) || repository_was_touched(copy_dir)
}

fn repository_was_touched(dir: &Path) -> bool {
    // Without its repository there is no way to know.
    if common_git_dir(dir).is_none() {
        return true;
    }
    run_git_readonly_capture(dir, &["symbolic-ref", "--quiet", "HEAD"]).is_ok()
        || has_own_commits(dir)
        || has_changes(dir)
        || list_configured_submodules(dir)
            .iter()
            .map(|submodule| dir.join(&submodule.path))
            .any(|submodule_dir| submodule_dir.join(".git").exists() && repository_was_touched(&submodule_dir))
}

fn has_changes(dir: &Path) -> bool {
    let status = ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--ignore-submodules=all"];
    run_git_readonly_capture(dir, &status).map_or(true, |out| {
        out.split('\0').filter_map(|entry| entry.get(3..)).any(|path| !is_build_output(path))
    })
}

fn is_build_output(path: &str) -> bool {
    path.split('/').any(|folder| BUILD_OUTPUT_FOLDERS.contains(&folder))
}

/// A commit made by hand in a copy may exist nowhere else, and it always leaves a move of `HEAD`.
fn has_own_commits(dir: &Path) -> bool {
    let Some(git_dir) = resolve_git_dir(dir) else {
        return true;
    };
    let reflog = fs::read_to_string(git_dir.join("logs").join("HEAD")).unwrap_or_default();
    reflog
        .lines()
        .filter_map(|line| line.split_once('\t'))
        .any(|(_, action)| !action.is_empty() && !HEAD_MOVES_OF_THE_APP.iter().any(|known| action.starts_with(known)))
}

/// The editor writes here what was not saved yet.
fn has_autosaves(copy_dir: &Path) -> bool {
    WalkDir::new(copy_dir)
        .max_depth(3)
        .into_iter()
        .filter_entry(|entry| entry.file_name() != ".git" && entry.file_name() != "Content")
        .flatten()
        .filter(|entry| entry.path().ends_with("Saved/Autosaves"))
        .any(|autosaves| {
            WalkDir::new(autosaves.path()).into_iter().flatten().any(|entry| {
                entry.path().extension().is_some_and(|extension| extension == "uasset" || extension == "umap")
            })
        })
}

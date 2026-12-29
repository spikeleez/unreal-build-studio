//! Tells whether a build copy has something that exists nowhere else.

use super::checkout::common_git_dir;
use super::hard_links::has_other_links;
use super::lfs::blobs_of;
use super::process::run_with_input;
use crate::git_ops::{git_cmd, list_configured_submodules, resolve_git_dir, run_git_readonly_capture};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

/// How this and older versions moved the `HEAD` of a copy and of its submodules.
const HEAD_MOVES_OF_THE_APP: &[&str] = &["checkout:", "clone:", "reset: moving to HEAD"];

/// Unreal writes here on every build, and not every project ignores these folders.
const BUILD_OUTPUT_FOLDERS: &[&str] = &["Binaries", "DerivedDataCache", "Intermediate", "Saved"];

/// Anything the app and its builds would not leave behind by themselves counts as someone's work.
pub(super) fn may_hold_work(copy_dir: &Path) -> bool {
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
    let Ok(listing) = run_git_readonly_capture(dir, &status) else {
        return true;
    };
    // Git only compares sizes when they differ, so the content of an LFS file looks like a change to its pointer.
    let changed: Vec<&str> = listing
        .split('\0')
        .filter_map(|entry| entry.get(3..))
        .filter(|path| !is_build_output(path) && !has_other_links(&dir.join(path)))
        .collect();
    !changed.is_empty() && !match_the_commit(dir, &changed).unwrap_or(false)
}

fn match_the_commit(dir: &Path, paths: &[&str]) -> Result<bool, String> {
    let mut hash_object = git_cmd(dir);
    hash_object.args(["hash-object", "--stdin-paths"]);
    let ids = String::from_utf8_lossy(&run_with_input(hash_object, paths.join("\n").into_bytes())?).to_string();
    let committed: HashMap<String, String> =
        blobs_of(dir, "HEAD")?.into_iter().map(|blob| (blob.path, blob.id)).collect();
    Ok(ids.lines().count() == paths.len()
        && paths.iter().zip(ids.lines()).all(|(path, id)| committed.get(*path).is_some_and(|known| known == id)))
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

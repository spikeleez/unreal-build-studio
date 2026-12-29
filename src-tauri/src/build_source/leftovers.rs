//! Finds the build copies nobody needs anymore: the ones older versions kept, and the ones of builds
//! that were cut short.

use super::build_copy::{discard, is_temporary, looks_like_copy_name, was_made_by_app, DISCARDED_PREFIX};
use super::hard_links::own_size_bytes;
use super::unsaved_work::may_hold_work;
use crate::path_keys::normalize_path_key;
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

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
        if is_idle() && discard(&dir, 1).is_ok() {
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

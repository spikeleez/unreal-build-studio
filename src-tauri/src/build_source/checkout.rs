//! Puts the files of a commit in a worktree, with its submodules, out of what is already on this disk.

use super::lfs::{fill_pointers, CommitFiles, LfsStore};
use super::process::run_observed;
use super::SyncObserver;
use crate::git_ops::{
    get_primary_remote, git_cmd_for_submodules, is_ssh_auth_error, list_configured_submodules, resolve_git_dir,
    run_git_capture, run_git_cmd_capture, run_git_readonly_capture,
};
use crate::path_keys::normalize_path_key;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

pub(super) struct WorktreeFiller<'a> {
    pub(super) pat: Option<&'a str>,
}

impl WorktreeFiller<'_> {
    fn git(&self, dir: &Path) -> Command {
        git_cmd_for_submodules(dir, self.pat, false)
    }

    /// Leaves `dir` exactly like the commit. Ignored files stay.
    pub(super) fn fill(&self, dir: &Path, commit: &str, observer: &mut dyn SyncObserver) -> Result<(), String> {
        remove_orphan_lock(dir);
        let mut checkout = self.git(dir);
        checkout.env("GIT_LFS_SKIP_SMUDGE", "1");
        run_observed(
            checkout,
            &[
                "-c",
                "submodule.recurse=false",
                "-c",
                "checkout.workers=0",
                "checkout",
                "--force",
                "--detach",
                "--progress",
                commit,
            ],
            observer,
        )?;
        run_git_capture(dir, &["clean", "-ffd"])?;

        let shared_git_dir =
            common_git_dir(dir).ok_or_else(|| format!("{} não é mais um repositório Git.", dir.display()))?;
        let files = CommitFiles::read(dir, commit)?;
        let remote = get_primary_remote(dir).unwrap_or_else(|| "origin".to_string());
        fill_pointers(
            dir,
            commit,
            &remote,
            &LfsStore::of(dir, &shared_git_dir),
            &files.lfs,
            &|dir| self.git(dir),
            observer,
        )?;
        self.fill_submodules(dir, commit, &shared_git_dir, observer)
    }

    fn fill_submodules(
        &self,
        dir: &Path,
        commit: &str,
        shared_git_dir: &Path,
        observer: &mut dyn SyncObserver,
    ) -> Result<(), String> {
        let mut not_here: Vec<String> = Vec::new();
        for submodule in list_configured_submodules(dir) {
            let Some(wanted) = submodule_commit(dir, commit, &submodule.path) else {
                continue;
            };
            let repository = shared_git_dir.join("modules").join(&submodule.name);
            let submodule_dir = dir.join(&submodule.path);
            if !self.has_commit(&repository, &wanted) || !add_worktree(&repository, &submodule_dir, &wanted) {
                not_here.push(submodule.path);
                continue;
            }
            observer.log("info", &format!("Submódulo '{}' pronto.", submodule.path));
            self.fill(&submodule_dir, &wanted, observer)?;
        }
        if !not_here.is_empty() {
            self.download_submodules(dir, &not_here, observer);
        }
        Ok(())
    }

    /// Whether the clone on this PC has the commit, once it had the chance to fetch it.
    fn has_commit(&self, repository: &Path, commit: &str) -> bool {
        if !repository.join("HEAD").is_file() {
            return false;
        }
        let object = format!("{commit}^{{commit}}");
        let is_here = || run_git_readonly_capture(repository, &["cat-file", "-e", &object]).is_ok();
        if is_here() {
            return true;
        }
        let remote = get_primary_remote(repository).unwrap_or_else(|| "origin".to_string());
        // Servers may refuse to send a commit asked by its id.
        for arguments in [["fetch", "--no-tags", &remote, commit].as_slice(), ["fetch", &remote].as_slice()] {
            if run_git_cmd_capture(self.git(repository), arguments).is_ok() && is_here() {
                return true;
            }
        }
        false
    }

    /// A submodule only this branch has. The build goes on without it when the download fails.
    fn download_submodules(&self, dir: &Path, paths: &[String], observer: &mut dyn SyncObserver) {
        observer.log("info", &format!("Baixando submódulo(s) que não estão neste PC: {}...", paths.join(", ")));
        let update = |rewrite_ssh_to_https: bool| {
            let mut command = git_cmd_for_submodules(dir, self.pat, rewrite_ssh_to_https);
            command.args(["submodule", "update", "--init", "--recursive", "--force", "--"]);
            run_git_cmd_capture(command, &paths.iter().map(String::as_str).collect::<Vec<&str>>())
        };
        let result = match update(false) {
            Err(e) if self.pat.is_some() && is_ssh_auth_error(&e) => update(true),
            result => result,
        };
        if let Err(e) = result {
            observer.log(
                "warn",
                &format!("Falha baixando submódulos, a build segue com o conteúdo atual deles: {e}"),
            );
        }
    }
}

fn submodule_commit(dir: &Path, commit: &str, path: &str) -> Option<String> {
    let entry = run_git_readonly_capture(dir, &["ls-tree", commit, "--", path]).ok()?;
    let mut fields = entry.split_whitespace();
    let (mode, _kind, id) = (fields.next()?, fields.next()?, fields.next()?);
    (mode == "160000").then(|| id.to_string())
}

/// Links `dir` to a repository of this PC, unless it already is one of its worktrees.
fn add_worktree(repository: &Path, dir: &Path, commit: &str) -> bool {
    if is_worktree_of(repository, dir) {
        return true;
    }
    run_git_capture(
        repository,
        &["worktree", "add", "--force", "--no-checkout", "--detach", &dir.to_string_lossy(), commit],
    )
    .is_ok()
}

pub(super) fn is_worktree_of(repo_dir: &Path, candidate: &Path) -> bool {
    // A folder without `.git` would answer for whatever repository contains it.
    if !candidate.join(".git").is_file() {
        return false;
    }
    match (common_git_dir(repo_dir), common_git_dir(candidate)) {
        (Some(repo), Some(copy)) => repo == copy,
        _ => false,
    }
}

pub(super) fn common_git_dir(repo_dir: &Path) -> Option<PathBuf> {
    let raw = run_git_readonly_capture(repo_dir, &["rev-parse", "--git-common-dir"]).ok()?;
    fs::canonicalize(repo_dir.join(raw.trim())).ok()
}

/// Only the app writes to the build copy, so a lock found before starting belongs to a run that died.
fn remove_orphan_lock(dir: &Path) {
    if let Some(git_dir) = resolve_git_dir(dir) {
        let _ = fs::remove_file(git_dir.join("index.lock"));
    }
}

/// Makes a repository and its submodules forget the worktrees in a folder that no longer exists.
pub(super) fn forget_worktrees(shared_git_dir: &Path, removed_dir: &Path) {
    let removed_key = normalize_path_key(&removed_dir.to_string_lossy());
    for repository in repositories_in(shared_git_dir) {
        let listing = run_git_readonly_capture(&repository, &["worktree", "list", "--porcelain"]).unwrap_or_default();
        for path in listing.lines().filter_map(|line| line.strip_prefix("worktree ")) {
            let key = normalize_path_key(path);
            if key == removed_key || key.starts_with(&format!("{removed_key}\\")) {
                let _ = run_git_capture(&repository, &["worktree", "remove", "--force", "--force", path]);
            }
        }
    }
}

/// The repository itself and the clones of its submodules, whose names may have slashes.
fn repositories_in(shared_git_dir: &Path) -> Vec<PathBuf> {
    let mut repositories = vec![shared_git_dir.to_path_buf()];
    let mut pending = vec![shared_git_dir.join("modules")];
    while let Some(dir) = pending.pop() {
        for entry in fs::read_dir(&dir).into_iter().flatten().flatten() {
            let path = entry.path();
            if path.join("HEAD").is_file() {
                pending.push(path.join("modules"));
                repositories.push(path);
            } else if path.is_dir() {
                pending.push(path);
            }
        }
    }
    repositories
}

//! Decides which commit a run builds and in which folder.
//!
//! The branch open in the working copy builds in place, with whatever is not committed yet. Any
//! other target builds in the profile's build copy, so the working copy is never switched, stashed
//! or reset.

mod build_copy;
mod process;
#[cfg(test)]
mod tests;

pub use build_copy::{inspect_build_copy, remove_build_copy, BuildCopyLocation, BuildCopyStatus};

use crate::git_ops::{
    branch_fetch_command, fetch_remote, get_git_repo_root, get_primary_remote, git_cmd_for_submodules,
    git_cmd_no_submodule_recurse, git_cmd_with_pat, inspect_git_repo, is_commit_ancestor,
    is_missing_remote_branch_error, log_local_drift, normalize_branch_input, ref_exists,
    run_git_cmd_capture, run_git_readonly_capture, sync_and_update_submodules, sync_remote_head_only,
    IGNORE_SUBMODULES_ARG,
};
use crate::models::{GitProfileConfig, GitRepoStatus, GitSyncMode, GitTargetMode};
use process::run_observed;
use std::path::{Path, PathBuf};

const SHORT_COMMIT_LEN: usize = 8;
const OVERWRITTEN_FILES_SHOWN: usize = 3;

pub struct BuildSourceRequest<'a> {
    pub uproject_path: &'a Path,
    pub config: &'a GitProfileConfig,
    pub build_copy: BuildCopyLocation,
    pub pat: Option<&'a str>,
    /// Builds exactly this commit, already known locally, without fetching. Used by the builds that
    /// follow the first one of a batch.
    pub pinned_commit: Option<&'a str>,
}

pub struct SyncedWorkspace {
    pub active_project_dir: PathBuf,
    pub active_uproject_path: PathBuf,
    pub branch_label: String,
    pub commit_hash: String,
    pub short_commit: String,
    pub commit_subject: String,
}

/// Reports progress and tells when the run was cancelled.
pub trait SyncObserver {
    fn log(&mut self, level: &str, message: &str);
    fn is_cancelled(&self) -> bool {
        false
    }
}

struct Repository {
    root: PathBuf,
    remote: String,
    remote_url: Option<String>,
    head: String,
    checked_out: Option<String>,
}

impl Repository {
    fn open(project_dir: &Path) -> Result<Self, String> {
        let root = get_git_repo_root(project_dir)
            .ok_or_else(|| "Este projeto não está dentro de um repositório Git.".to_string())?;
        let remote = get_primary_remote(&root).unwrap_or_else(|| "origin".to_string());
        let remote_url = read_line(&root, &["remote", "get-url", &remote]);
        Ok(Self {
            head: read_line(&root, &["rev-parse", "HEAD"]).unwrap_or_default(),
            checked_out: read_line(&root, &["symbolic-ref", "--short", "HEAD"]),
            remote,
            remote_url,
            root,
        })
    }

    fn local_ref(&self, branch: &str) -> String {
        format!("refs/heads/{branch}")
    }

    fn remote_ref(&self, branch: &str) -> String {
        format!("refs/remotes/{}/{branch}", self.remote)
    }

    fn commit_of(&self, reference: &str) -> Option<String> {
        read_line(&self.root, &["rev-parse", "--verify", "--quiet", &format!("{reference}^{{commit}}")])
    }

    fn has_remote(&self) -> bool {
        self.remote_url.is_some()
    }

    fn uncommitted_files(&self) -> usize {
        run_git_readonly_capture(&self.root, &["status", "--porcelain", IGNORE_SUBMODULES_ARG])
            .map(|out| out.lines().filter(|line| !line.trim().is_empty()).count())
            .unwrap_or(0)
    }
}

enum Target {
    Branch(String),
    Commit(String),
}

impl Target {
    fn label(&self) -> &str {
        match self {
            Target::Branch(name) | Target::Commit(name) => name,
        }
    }
}

fn read_line(repo_dir: &Path, args: &[&str]) -> Option<String> {
    run_git_readonly_capture(repo_dir, args)
        .ok()
        .map(|out| out.trim().to_string())
        .filter(|out| !out.is_empty())
}

fn short(commit: &str) -> String {
    commit.chars().take(SHORT_COMMIT_LEN).collect()
}

pub fn resolve_target_ref(config: &GitProfileConfig, default_branch: &str) -> String {
    match config.target_mode {
        GitTargetMode::DefaultBranch => default_branch.trim().to_string(),
        GitTargetMode::Branch => {
            let b = config.target_branch.trim();
            if b.is_empty() {
                default_branch.trim().to_string()
            } else {
                b.to_string()
            }
        }
        GitTargetMode::Commit => config
            .target_commit
            .as_deref()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "HEAD".to_string()),
    }
}

/// Projects outside a repository build as they are, unless a specific branch or commit was asked for.
pub fn builds_without_repository(config: &GitProfileConfig, project_dir: &Path) -> bool {
    let asks_for_revision = !config.follow_checkout && !resolve_target_ref(config, "").is_empty();
    !asks_for_revision && get_git_repo_root(project_dir).is_none()
}

/// Whether the files a run builds are the ones in the working copy, uncommitted changes included.
pub fn builds_open_branch(config: &GitProfileConfig, status: &GitRepoStatus) -> bool {
    config.sync_mode == GitSyncMode::Automatic
        && (config.follow_checkout
            || (config.target_mode != GitTargetMode::Commit
                && status.current_branch.as_deref()
                    == Some(resolve_target_ref(config, &status.default_branch).as_str())))
}

/// Leaves the chosen source ready to build and says where it is.
pub fn sync_repository_for_build(
    request: &BuildSourceRequest<'_>,
    observer: &mut dyn SyncObserver,
) -> Result<SyncedWorkspace, String> {
    sync_inner(request, observer).inspect_err(|err| {
        if err.contains("index.lock") && err.contains("File exists") {
            observer.log(
                "warn",
                "Dica: o arquivo '.git/index.lock' já existe (outro cliente Git ativo ou trava órfã). Feche clientes Git/IDEs e, se nenhum processo git estiver rodando, remova '.git/index.lock' antes de tentar novamente.",
            );
        }
    })
}

fn sync_inner(
    request: &BuildSourceRequest<'_>,
    observer: &mut dyn SyncObserver,
) -> Result<SyncedWorkspace, String> {
    let project_dir = request
        .uproject_path
        .parent()
        .ok_or_else(|| "Pasta do projeto inválida".to_string())?;
    let repo = Repository::open(project_dir)?;
    observer.log("info", &format!("Repositório Git: {}", repo.root.display()));

    let update = request.config.auto_pull && request.pinned_commit.is_none();
    let target = resolve_target(&repo, request, update)?;
    let in_place = builds_in_working_copy(&repo, request, &target);

    if in_place {
        return sync_working_copy(&repo, request, &target, update, project_dir, observer);
    }

    let commit = match (request.pinned_commit, &target) {
        (Some(pinned), _) => repo.commit_of(pinned).ok_or_else(|| {
            format!("O commit {} não está mais disponível no repositório.", short(pinned))
        })?,
        (None, Target::Commit(reference)) => resolve_commit(&repo, reference, request.pat, observer)?,
        (None, Target::Branch(branch)) => {
            if update {
                update_remote_branch(&repo, branch, request.pat, observer)?;
            }
            resolve_branch_commit(&repo, branch, update, observer)?
        }
    };
    sync_build_copy(&repo, request, &target, &commit, observer)
}

fn resolve_target(
    repo: &Repository,
    request: &BuildSourceRequest<'_>,
    update: bool,
) -> Result<Target, String> {
    let config = request.config;
    if config.follow_checkout {
        return Ok(match &repo.checked_out {
            Some(branch) => Target::Branch(branch.clone()),
            None => Target::Commit(short(&repo.head)),
        });
    }
    if config.target_mode == GitTargetMode::Commit {
        return Ok(Target::Commit(resolve_target_ref(config, "")));
    }
    let mut reference = resolve_target_ref(config, "");
    if reference.is_empty() {
        let remote_default = if update && repo.has_remote() {
            sync_remote_head_only(&repo.root, request.pat).map_err(|e| offline_hint(&e))?
        } else {
            None
        };
        reference = match remote_default {
            Some(branch) => branch,
            None => inspect_git_repo(&repo.root)?.default_branch,
        };
    }
    if reference.trim().is_empty() {
        return Err("Nenhuma branch padrão ou branch de destino foi encontrada no repositório Git.".to_string());
    }
    normalize_branch_input(&reference, &repo.remote).map(Target::Branch)
}

fn builds_in_working_copy(repo: &Repository, request: &BuildSourceRequest<'_>, target: &Target) -> bool {
    if request.config.sync_mode == GitSyncMode::IsolatedWorktree {
        return false;
    }
    if request.pinned_commit.is_some_and(|pinned| pinned != repo.head) {
        return false;
    }
    match target {
        Target::Branch(branch) => repo.checked_out.as_deref() == Some(branch),
        Target::Commit(_) if request.config.follow_checkout => true,
        Target::Commit(reference) => {
            repo.commit_of(reference).as_deref() == Some(repo.head.as_str()) && repo.uncommitted_files() == 0
        }
    }
}

fn sync_working_copy(
    repo: &Repository,
    request: &BuildSourceRequest<'_>,
    target: &Target,
    update: bool,
    project_dir: &Path,
    observer: &mut dyn SyncObserver,
) -> Result<SyncedWorkspace, String> {
    let mut updated = false;
    if let (true, Target::Branch(branch)) = (update, target) {
        update_remote_branch(repo, branch, request.pat, observer)?;
        updated = fast_forward_working_copy(repo, branch, observer)?;
    }
    if updated {
        update_submodules_keeping_changes(&repo.root, request.pat, observer);
        pull_lfs(&repo.root, repo, request, observer)?;
    }

    let uncommitted = repo.uncommitted_files();
    if uncommitted > 0 {
        observer.log(
            "warn",
            &format!("{uncommitted} arquivo(s) ainda não commitado(s) entram nesta build."),
        );
    }
    let commit = repo.commit_of("HEAD").unwrap_or_default();
    let workspace = describe_workspace(
        &repo.root,
        target,
        commit,
        project_dir.to_path_buf(),
        request.uproject_path.to_path_buf(),
    );
    observer.log(
        "success",
        &format!(
            "Gerando a branch aberta: {} @ {} ({})",
            workspace.branch_label, workspace.short_commit, workspace.commit_subject
        ),
    );
    Ok(workspace)
}

fn sync_build_copy(
    repo: &Repository,
    request: &BuildSourceRequest<'_>,
    target: &Target,
    commit: &str,
    observer: &mut dyn SyncObserver,
) -> Result<SyncedWorkspace, String> {
    let relative_uproject = request
        .uproject_path
        .strip_prefix(&repo.root)
        .ok()
        .or_else(|| request.uproject_path.file_name().map(Path::new))
        .unwrap_or(request.uproject_path);

    build_copy::checkout(
        &request.build_copy,
        &repo.root,
        commit,
        |dir| git_cmd_with_pat(dir, request.pat, repo.remote_url.as_deref()),
        observer,
    )?;
    let copy_dir = request.build_copy.path.clone();
    build_copy::seed_submodules(&repo.root, &copy_dir, request.pat, observer);
    update_build_copy_submodules(&copy_dir, request.pat, observer);
    pull_lfs(&copy_dir, repo, request, observer)?;

    let uproject = copy_dir.join(relative_uproject);
    if !uproject.is_file() {
        return Err(format!(
            "O arquivo .uproject não existe em '{}' (procurado em {}).",
            target.label(),
            uproject.display()
        ));
    }
    let project_dir = uproject.parent().unwrap_or(&copy_dir).to_path_buf();
    let workspace = describe_workspace(&copy_dir, target, commit.to_string(), project_dir, uproject);
    observer.log(
        "success",
        &format!(
            "Pasta de build pronta: {} @ {} ({}). Sua pasta de trabalho não foi alterada.",
            workspace.branch_label, workspace.short_commit, workspace.commit_subject
        ),
    );
    Ok(workspace)
}

fn describe_workspace(
    repo_dir: &Path,
    target: &Target,
    commit_hash: String,
    active_project_dir: PathBuf,
    active_uproject_path: PathBuf,
) -> SyncedWorkspace {
    SyncedWorkspace {
        active_project_dir,
        active_uproject_path,
        branch_label: target.label().to_string(),
        short_commit: short(&commit_hash),
        commit_subject: read_line(repo_dir, &["log", "-1", "--pretty=format:%s"]).unwrap_or_default(),
        commit_hash,
    }
}

fn update_remote_branch(
    repo: &Repository,
    branch: &str,
    pat: Option<&str>,
    observer: &mut dyn SyncObserver,
) -> Result<(), String> {
    if !repo.has_remote() {
        return Ok(());
    }
    observer.log("info", &format!("Buscando a versão mais recente de '{branch}' em {}...", repo.remote));
    let fetch = branch_fetch_command(&repo.root, &repo.remote, branch, pat);
    let Err(err) = run_observed(fetch, &[], observer) else {
        return Ok(());
    };
    if observer.is_cancelled() {
        return Err(err);
    }
    if !is_missing_remote_branch_error(&err) {
        return Err(offline_hint(&err));
    }
    if !ref_exists(&repo.root, &repo.local_ref(branch)) {
        return Err(format!("A branch '{branch}' não existe mais em {}.", repo.remote));
    }
    observer.log("info", &format!("'{branch}' ainda não existe em {}; usando a deste PC.", repo.remote));
    Ok(())
}

fn offline_hint(err: &str) -> String {
    format!("Não foi possível atualizar a branch antes da build. Para gerar com o que já está neste PC, escolha 'Não' em atualizar, no seletor de branch. Detalhe: {err}")
}

fn diverged_error(repo: &Repository, branch: &str) -> String {
    format!(
        "A branch '{branch}' tem commits deste PC que não estão em {remote}, e {remote} tem commits que não estão aqui. Junte as duas no seu cliente Git ou escolha 'Não' em atualizar para gerar a deste PC.",
        remote = repo.remote
    )
}

fn resolve_branch_commit(
    repo: &Repository,
    branch: &str,
    update: bool,
    observer: &mut dyn SyncObserver,
) -> Result<String, String> {
    let local = repo.commit_of(&repo.local_ref(branch));
    let remote = repo.commit_of(&repo.remote_ref(branch));
    let (local, remote) = match (local, remote) {
        (None, None) => {
            return Err(format!("Branch '{branch}' não encontrada neste PC nem em {}.", repo.remote));
        }
        (Some(commit), None) | (None, Some(commit)) => return Ok(commit),
        (Some(local), Some(remote)) => (local, remote),
    };
    if local == remote {
        return Ok(local);
    }
    if !update {
        log_local_drift(&repo.root, branch, &format!("{}/{branch}", repo.remote), &mut |level, message| {
            observer.log(level, message)
        });
        return Ok(local);
    }
    if is_commit_ancestor(&repo.root, &local, &remote) {
        return Ok(remote);
    }
    if is_commit_ancestor(&repo.root, &remote, &local) {
        observer.log("warn", &format!("'{branch}' tem commits deste PC ainda não enviados; eles entram na build."));
        return Ok(local);
    }
    Err(diverged_error(repo, branch))
}

fn resolve_commit(
    repo: &Repository,
    reference: &str,
    pat: Option<&str>,
    observer: &mut dyn SyncObserver,
) -> Result<String, String> {
    if let Some(commit) = repo.commit_of(reference) {
        return Ok(commit);
    }
    observer.log("info", &format!("O commit {reference} não está neste PC; buscando em {}...", repo.remote));
    fetch_remote(&repo.root, pat)?;
    repo.commit_of(reference)
        .ok_or_else(|| format!("Commit '{reference}' não encontrado no repositório."))
}

/// Returns whether the working copy moved to a newer commit.
fn fast_forward_working_copy(
    repo: &Repository,
    branch: &str,
    observer: &mut dyn SyncObserver,
) -> Result<bool, String> {
    let Some(remote) = repo.commit_of(&repo.remote_ref(branch)) else {
        return Ok(false);
    };
    if remote == repo.head || is_commit_ancestor(&repo.root, &remote, &repo.head) {
        observer.log("info", &format!("'{branch}' já está atualizada."));
        return Ok(false);
    }
    if !is_commit_ancestor(&repo.root, &repo.head, &remote) {
        return Err(diverged_error(repo, branch));
    }
    let mut merge = git_cmd_no_submodule_recurse(&repo.root);
    merge.env("LC_ALL", "C");
    run_git_cmd_capture(merge, &["merge", "--ff-only", &remote]).map_err(|err| {
        match files_overwritten_by_merge(&err) {
            Some(files) => format!(
                "Não foi possível atualizar '{branch}': os commits novos mexem em arquivos que você alterou e ainda não commitou ({files}). Faça o commit deles ou escolha 'Não' em atualizar."
            ),
            None => format!("Falha ao atualizar '{branch}': {err}"),
        }
    })?;
    observer.log("success", &format!("'{branch}' atualizada para {}.", short(&remote)));
    Ok(true)
}

fn files_overwritten_by_merge(stderr: &str) -> Option<String> {
    if !stderr.contains("would be overwritten by merge") {
        return None;
    }
    let files: Vec<&str> = stderr
        .lines()
        .filter_map(|line| line.strip_prefix('\t'))
        .map(str::trim)
        .collect();
    let shown = files.iter().take(OVERWRITTEN_FILES_SHOWN).copied().collect::<Vec<&str>>().join(", ");
    Some(match files.len().saturating_sub(OVERWRITTEN_FILES_SHOWN) {
        0 => shown,
        hidden => format!("{shown} e mais {hidden}"),
    })
}

/// The working copy may hold work in progress inside submodules, so nothing is forced here.
fn update_submodules_keeping_changes(repo_root: &Path, pat: Option<&str>, observer: &mut dyn SyncObserver) {
    if !repo_root.join(".gitmodules").is_file() {
        return;
    }
    observer.log("info", "Atualizando submódulos...");
    if let Err(err) = run_git_cmd_capture(
        git_cmd_for_submodules(repo_root, pat, false),
        &["submodule", "update", "--init", "--recursive"],
    ) {
        observer.log(
            "warn",
            &format!("Alguns submódulos não foram atualizados; a build segue com o conteúdo atual deles: {err}"),
        );
    }
}

fn update_build_copy_submodules(copy_dir: &Path, pat: Option<&str>, observer: &mut dyn SyncObserver) {
    if !copy_dir.join(".gitmodules").is_file() {
        return;
    }
    observer.log("info", "Atualizando submódulos da pasta de build...");
    match sync_and_update_submodules(copy_dir, pat, &mut |level, message| observer.log(level, message)) {
        Ok(outcome) => observer.log(
            "success",
            &format!("Submódulos prontos ({} no total).", outcome.total_submodules),
        ),
        Err(err) => observer.log(
            "warn",
            &format!("Falha atualizando submódulos, a build segue com o conteúdo atual deles: {err}"),
        ),
    }
}

fn pull_lfs(
    checkout_dir: &Path,
    repo: &Repository,
    request: &BuildSourceRequest<'_>,
    observer: &mut dyn SyncObserver,
) -> Result<(), String> {
    if !request.config.lfs_pull {
        return Ok(());
    }
    observer.log("info", "Baixando arquivos Git LFS (git lfs pull)...");
    run_observed(
        git_cmd_with_pat(checkout_dir, request.pat, repo.remote_url.as_deref()),
        &["lfs", "pull"],
        observer,
    )
    .map_err(|e| format!("Falha no git lfs pull (o Git LFS está instalado?): {e}"))
}

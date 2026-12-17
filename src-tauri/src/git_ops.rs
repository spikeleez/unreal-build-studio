use crate::models::{
    GitBranchInfo, GitBranchPullResult, GitBranchesSnapshot, GitCommitInfo, GitDirtyPolicy,
    GitHubPrInfo, GitHubRepoSummary, GitProfileConfig, GitRepoStatus, GitSyncMode, GitTargetMode,
    GitWorktreeInfo,
};
use crate::http_client::build_http_client;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const AUTO_STASH_MESSAGE: &str = "UnrealSteamStudio-AutoStash";
/// Submodules are realigned by the post-sync step, so their pointers never count as local changes.
const IGNORE_SUBMODULES_ARG: &str = "--ignore-submodules=all";

fn git_cmd(repo_dir: &Path) -> Command {
    let mut cmd = Command::new("git");
    cmd.arg("-C").arg(repo_dir);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

fn git_cmd_readonly(repo_dir: &Path) -> Command {
    let mut cmd = git_cmd(repo_dir);
    // Avoid creating/contending on optional locks (e.g. .git/index.lock during `git status`)
    cmd.env("GIT_OPTIONAL_LOCKS", "0");
    cmd
}

fn run_command_with_timeout(mut cmd: Command, timeout: Duration) -> Result<Output, String> {
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Falha ao executar git: {e}"))?;

    let stdout_handle = child.stdout.take().map(|mut pipe| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = pipe.read_to_end(&mut buf);
            buf
        })
    });
    let stderr_handle = child.stderr.take().map(|mut pipe| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = pipe.read_to_end(&mut buf);
            buf
        })
    });

    let deadline = Instant::now() + timeout;
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break st,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    if let Some(h) = stdout_handle {
                        let _ = h.join();
                    }
                    if let Some(h) = stderr_handle {
                        let _ = h.join();
                    }
                    return Err("Timeout executando operação remota Git".to_string());
                }
                std::thread::sleep(Duration::from_millis(35));
            }
            Err(e) => {
                let _ = child.kill();
                return Err(format!("Erro aguardando processo Git: {e}"));
            }
        }
    };

    let stdout = stdout_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();
    let stderr = stderr_handle
        .and_then(|h| h.join().ok())
        .unwrap_or_default();

    Ok(Output {
        status,
        stdout,
        stderr,
    })
}

fn get_primary_remote(repo_dir: &Path) -> Option<String> {
    let raw = run_git_readonly_capture(repo_dir, &["remote"]).ok()?;
    let remotes: Vec<String> = raw
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();
    if remotes.iter().any(|r| r == "origin") {
        Some("origin".to_string())
    } else {
        remotes.into_iter().next()
    }
}

fn parse_symref_head_branch(ls_remote_stdout: &str) -> Option<String> {
    for line in ls_remote_stdout.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("ref: refs/heads/") {
            if let Some(branch) = rest.split_whitespace().next() {
                let b = branch.trim();
                if !b.is_empty() {
                    return Some(b.to_string());
                }
            }
        }
    }
    None
}

fn ref_exists(repo_dir: &Path, full_ref: &str) -> bool {
    run_git_readonly_capture(repo_dir, &["show-ref", "--verify", full_ref]).is_ok()
}

pub fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3F) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3F) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn git_cmd_with_pat(repo_dir: &Path, pat: Option<&str>, remote_url: Option<&str>) -> Command {
    let mut cmd = git_cmd(repo_dir);
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    if let (Some(token), Some(url)) = (pat, remote_url) {
        let trimmed = token.trim();
        if !trimmed.is_empty() && url.to_lowercase().contains("github.com") && url.starts_with("http")
        {
            let creds = format!("x-access-token:{trimmed}");
            let b64 = base64_encode(creds.as_bytes());
            cmd.arg("-c")
                .arg(format!("http.extraHeader=Authorization: Basic {b64}"));
        }
    }
    cmd
}

fn run_git_cmd_capture(mut cmd: Command, args: &[&str]) -> Result<String, String> {
    let out = cmd
        .args(args)
        .output()
        .map_err(|e| format!("Falha ao executar git: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return Err(if err.is_empty() { stdout } else { err });
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

fn run_git_capture(repo_dir: &Path, args: &[&str]) -> Result<String, String> {
    run_git_cmd_capture(git_cmd(repo_dir), args)
}

fn run_git_readonly_capture(repo_dir: &Path, args: &[&str]) -> Result<String, String> {
    run_git_cmd_capture(git_cmd_readonly(repo_dir), args)
}

fn run_git_readonly_capture_c_locale(repo_dir: &Path, args: &[&str]) -> Result<String, String> {
    let mut cmd = git_cmd_readonly(repo_dir);
    cmd.env("LC_ALL", "C");
    run_git_cmd_capture(cmd, args)
}

fn parse_upstream_track(track: &str) -> Option<(u32, u32)> {
    let inner = track.trim().strip_prefix('[')?.strip_suffix(']')?;
    if inner.eq_ignore_ascii_case("gone") {
        return None;
    }
    let mut ahead = 0u32;
    let mut behind = 0u32;
    let mut matched = false;
    for part in inner.split(',') {
        let p = part.trim();
        if let Some(rest) = p.strip_prefix("ahead ") {
            ahead = rest.trim().parse().ok()?;
            matched = true;
        } else if let Some(rest) = p.strip_prefix("behind ") {
            behind = rest.trim().parse().ok()?;
            matched = true;
        }
    }
    matched.then_some((ahead, behind))
}

fn normalize_branch_input(raw: &str, remote: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.starts_with('-') || trimmed.contains("..") {
        return Err("Nome de branch inválido.".to_string());
    }
    let remote_full_prefix = format!("refs/remotes/{remote}/");
    let remote_short_prefix = format!("{remote}/");
    let stripped = trimmed
        .strip_prefix("refs/heads/")
        .or_else(|| trimmed.strip_prefix(&remote_full_prefix))
        .or_else(|| trimmed.strip_prefix("refs/remotes/origin/"))
        .or_else(|| trimmed.strip_prefix(&remote_short_prefix))
        .or_else(|| trimmed.strip_prefix("origin/"))
        .unwrap_or(trimmed)
        .trim();
    if stripped.is_empty() || stripped.starts_with('-') || stripped.contains("..") {
        return Err("Nome de branch inválido.".to_string());
    }
    Ok(stripped.to_string())
}

fn populate_branch_sync_metrics(
    repo_root: &Path,
    branches: &mut [GitBranchInfo],
    primary_remote: Option<&str>,
    track_by_full_name: &HashMap<String, String>,
) {
    let remote_name = primary_remote.unwrap_or("origin");
    let remote_prefix = format!("{remote_name}/");
    let mut remote_hashes: HashMap<String, String> = HashMap::new();
    for b in branches.iter() {
        if !b.is_remote {
            continue;
        }
        let clean = b
            .name
            .strip_prefix(&remote_prefix)
            .or_else(|| b.name.strip_prefix("origin/"))
            .unwrap_or(&b.name)
            .to_string();
        if !b.last_commit_hash.is_empty() {
            remote_hashes.entry(clean).or_insert_with(|| b.last_commit_hash.clone());
        }
    }

    for b in branches.iter_mut() {
        if b.is_remote {
            b.has_remote = true;
            b.ahead = 0;
            b.behind = 0;
            continue;
        }
        let track = track_by_full_name
            .get(&b.full_name)
            .map(String::as_str)
            .unwrap_or("");
        if let Some(remote_hash) = remote_hashes.get(&b.name) {
            b.has_remote = true;
            if !b.last_commit_hash.is_empty() && b.last_commit_hash == *remote_hash {
                b.ahead = 0;
                b.behind = 0;
            } else if let Some((ahead, behind)) = parse_upstream_track(track) {
                b.ahead = ahead;
                b.behind = behind;
            } else {
                let range = format!(
                    "refs/heads/{}...refs/remotes/{remote_name}/{}",
                    b.name, b.name
                );
                if let Some((ahead, behind)) =
                    run_git_readonly_capture(repo_root, &["rev-list", "--left-right", "--count", &range])
                        .ok()
                        .and_then(|out| parse_ahead_behind(&out))
                {
                    b.ahead = ahead;
                    b.behind = behind;
                }
            }
        } else if let Some((ahead, behind)) = parse_upstream_track(track) {
            b.has_remote = true;
            b.ahead = ahead;
            b.behind = behind;
        }
    }
}

pub fn parse_github_owner_repo(remote_url: &str) -> Option<String> {
    let trimmed = remote_url.trim().trim_end_matches(".git");
    if let Some(rest) = trimmed.strip_prefix("git@github.com:") {
        return Some(rest.trim_matches('/').to_string());
    }
    if let Some(idx) = trimmed.find("github.com/") {
        let rest = &trimmed[idx + "github.com/".len()..];
        let parts: Vec<&str> = rest.split('/').filter(|s| !s.is_empty()).collect();
        if parts.len() >= 2 {
            return Some(format!("{}/{}", parts[0], parts[1]));
        }
    }
    None
}

pub fn get_git_repo_root(project_or_repo_dir: &Path) -> Option<PathBuf> {
    let out = git_cmd_readonly(project_or_repo_dir)
        .args(["rev-parse", "--show-toplevel"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let root = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if root.is_empty() {
        None
    } else {
        Some(PathBuf::from(root.replace('/', "\\")))
    }
}

pub fn inspect_git_branches_fast(project_or_repo_dir: &Path) -> Result<GitBranchesSnapshot, String> {
    let repo_root = match get_git_repo_root(project_or_repo_dir) {
        Some(r) => r,
        None => {
            return Ok(GitBranchesSnapshot {
                is_git_repo: false,
                repo_root: project_or_repo_dir.to_string_lossy().to_string(),
                current_branch: None,
                branches: Vec::new(),
            });
        }
    };

    let (current_branch, primary_remote, branches_raw) = std::thread::scope(|s| {
        let root_a = &repo_root;
        let root_b = &repo_root;
        let root_c = &repo_root;
        let h_branch = s.spawn(move || {
            run_git_readonly_capture(root_a, &["symbolic-ref", "--short", "HEAD"])
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        });
        let h_remote = s.spawn(move || get_primary_remote(root_c));
        let h_refs = s.spawn(move || {
            let fmt = "%(refname:short)%1f%(refname)%1f%(objectname)%1f%(objectname:short)%1f%(committerdate:iso8601)%1f%(upstream:track)";
            run_git_readonly_capture_c_locale(
                root_b,
                &[
                    "for-each-ref",
                    "--sort=-committerdate",
                    &format!("--format={fmt}"),
                    "refs/heads",
                    "refs/remotes",
                ],
            )
            .unwrap_or_default()
        });
        (
            h_branch.join().ok().flatten(),
            h_remote.join().ok().flatten(),
            h_refs.join().unwrap_or_default(),
        )
    });

    let mut branches = Vec::new();
    let mut track_by_full_name = HashMap::new();
    for line in branches_raw.lines() {
        let parts: Vec<&str> = line.splitn(6, '\x1f').collect();
        if parts.len() < 6 {
            continue;
        }
        let short_name = parts[0].trim().to_string();
        let full_name = parts[1].trim().to_string();
        let is_remote = full_name.starts_with("refs/remotes/");
        if full_name.ends_with("/HEAD") || (is_remote && !short_name.contains('/')) {
            continue;
        }
        let is_current = !is_remote && current_branch.as_deref() == Some(short_name.as_str());
        let track = parts[5].trim();
        if !track.is_empty() {
            track_by_full_name.insert(full_name.clone(), track.to_string());
        }
        branches.push(GitBranchInfo {
            name: short_name,
            full_name,
            is_remote,
            is_current,
            last_commit_hash: parts[2].trim().to_string(),
            last_commit_short: parts[3].trim().to_string(),
            last_commit_subject: String::new(),
            last_commit_author: String::new(),
            last_commit_date: parts[4].trim().to_string(),
            ahead: 0,
            behind: 0,
            has_remote: is_remote,
        });
    }

    populate_branch_sync_metrics(
        &repo_root,
        &mut branches,
        primary_remote.as_deref(),
        &track_by_full_name,
    );

    Ok(GitBranchesSnapshot {
        is_git_repo: true,
        repo_root: repo_root.to_string_lossy().to_string(),
        current_branch,
        branches,
    })
}

pub fn inspect_git_quick(project_or_repo_dir: &Path) -> Option<(String, bool, Option<String>)> {
    let repo_root = get_git_repo_root(project_or_repo_dir)?;
    let (current_branch, status_out, github_owner_repo) = std::thread::scope(|s| {
        let r1 = &repo_root;
        let r2 = &repo_root;
        let r3 = &repo_root;
        let h_branch = s.spawn(move || {
            run_git_readonly_capture(r1, &["symbolic-ref", "--short", "HEAD"])
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
                .unwrap_or_default()
        });
        let h_dirty = s.spawn(move || {
            run_git_readonly_capture(r2, &["status", "--porcelain", "--untracked-files=no", IGNORE_SUBMODULES_ARG])
                .map(|out| out.lines().any(|l| !l.trim().is_empty()))
                .unwrap_or(false)
        });
        let h_repo = s.spawn(move || {
            let primary = get_primary_remote(r3);
            let rname = primary.as_deref().unwrap_or("origin");
            run_git_readonly_capture(r3, &["remote", "get-url", rname])
                .ok()
                .and_then(|u| parse_github_owner_repo(u.trim()))
        });
        (
            h_branch.join().unwrap_or_default(),
            h_dirty.join().unwrap_or(false),
            h_repo.join().ok().flatten(),
        )
    });
    Some((current_branch, status_out, github_owner_repo))
}

pub fn inspect_git_repo(project_or_repo_dir: &Path) -> Result<GitRepoStatus, String> {
    let repo_root = match get_git_repo_root(project_or_repo_dir) {
        Some(r) => r,
        None => {
            return Ok(GitRepoStatus {
                is_git_repo: false,
                repo_root: project_or_repo_dir.to_string_lossy().to_string(),
                remote_url: None,
                github_owner_repo: None,
                current_branch: None,
                current_commit: None,
                current_short_commit: None,
                default_branch: String::new(),
                is_dirty: false,
                dirty_files_count: 0,
                dirty_summary: Vec::new(),
                ahead: 0,
                behind: 0,
                branches: Vec::new(),
                tags: Vec::new(),
                worktrees: Vec::new(),
            });
        }
    };

    let primary_remote = get_primary_remote(&repo_root);
    let remote_name_for_url = primary_remote.as_deref().unwrap_or("origin").to_string();
    let remote_ref_root = primary_remote
        .as_deref()
        .map(|r| format!("refs/remotes/{r}"))
        .unwrap_or_else(|| "refs/remotes/origin".to_string());

    let (
        remote_url,
        current_branch,
        current_commit,
        status_out,
        ab_out,
        branches_raw,
        remote_head_sym,
        tags_raw,
        wt_raw,
    ) = std::thread::scope(|s| {
        let r = &repo_root;
        let rname = &remote_name_for_url;
        let ref_root = &remote_ref_root;
        let prim = &primary_remote;

        let h_remote = s.spawn(move || {
            run_git_readonly_capture(r, &["remote", "get-url", rname])
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        });
        let h_branch = s.spawn(move || {
            run_git_readonly_capture(r, &["symbolic-ref", "--short", "HEAD"])
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        });
        let h_commit = s.spawn(move || {
            run_git_readonly_capture(r, &["rev-parse", "HEAD"])
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        });
        let h_status = s.spawn(move || {
            run_git_readonly_capture(r, &["status", "--porcelain", IGNORE_SUBMODULES_ARG]).unwrap_or_default()
        });
        let h_ab = s.spawn(move || {
            run_git_readonly_capture(r, &["rev-list", "--left-right", "--count", "HEAD...@{upstream}"])
                .ok()
        });
        let h_branches = s.spawn(move || {
            let fmt = "%(refname:short)%1f%(refname)%1f%(objectname)%1f%(objectname:short)%1f%(upstream:track)%1f%(committerdate:iso8601)%1f%(authorname)%1f%(subject)";
            run_git_readonly_capture_c_locale(
                r,
                &[
                    "for-each-ref",
                    "--sort=-committerdate",
                    &format!("--format={fmt}"),
                    "refs/heads",
                    ref_root,
                ],
            )
            .unwrap_or_default()
        });
        let h_symhead = s.spawn(move || {
            prim.as_deref().and_then(|remote| {
                run_git_readonly_capture(
                    r,
                    &["symbolic-ref", &format!("refs/remotes/{remote}/HEAD")],
                )
                .ok()
                .and_then(|sym| {
                    sym.trim()
                        .strip_prefix(&format!("refs/remotes/{remote}/"))
                        .map(|v| v.trim().to_string())
                })
            })
        });
        let h_tags = s.spawn(move || {
            run_git_readonly_capture(r, &["tag", "--sort=-creatordate"]).unwrap_or_default()
        });
        let h_wt = s.spawn(move || {
            run_git_readonly_capture(r, &["worktree", "list", "--porcelain"]).unwrap_or_default()
        });

        (
            h_remote.join().ok().flatten(),
            h_branch.join().ok().flatten(),
            h_commit.join().ok().flatten(),
            h_status.join().unwrap_or_default(),
            h_ab.join().ok().flatten(),
            h_branches.join().unwrap_or_default(),
            h_symhead.join().ok().flatten(),
            h_tags.join().unwrap_or_default(),
            h_wt.join().unwrap_or_default(),
        )
    });

    let github_owner_repo = remote_url.as_deref().and_then(parse_github_owner_repo);
    let current_short_commit = current_commit
        .as_deref()
        .map(|h| h.chars().take(8).collect::<String>());

    let dirty_lines: Vec<String> = status_out
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|l| l.to_string())
        .collect();
    let dirty_files_count = dirty_lines.len();
    let dirty_summary: Vec<String> = dirty_lines.into_iter().take(25).collect();
    let is_dirty = dirty_files_count > 0;

    let (mut ahead, mut behind) = (0i32, 0i32);
    if let Some(ab) = ab_out {
        let nums: Vec<&str> = ab.split_whitespace().collect();
        if nums.len() == 2 {
            ahead = nums[0].parse().unwrap_or(0);
            behind = nums[1].parse().unwrap_or(0);
        }
    }

    let mut branches = Vec::new();
    let mut local_names = HashSet::new();
    let mut remote_short_names = HashSet::new();
    let remote_prefix = primary_remote
        .as_deref()
        .map(|r| format!("{r}/"))
        .unwrap_or_else(|| "origin/".to_string());

    let mut track_by_full_name = HashMap::new();
    for line in branches_raw.lines() {
        let parts: Vec<&str> = line.splitn(8, '\x1f').collect();
        if parts.len() < 8 {
            continue;
        }
        let short_name = parts[0].trim().to_string();
        let full_name = parts[1].trim().to_string();
        let is_remote = full_name.starts_with("refs/remotes/");
        if full_name.ends_with("/HEAD") || (is_remote && !short_name.contains('/')) {
            continue;
        }
        let is_current = !is_remote && current_branch.as_deref() == Some(short_name.as_str());
        if is_remote {
            let clean = short_name
                .strip_prefix(&remote_prefix)
                .or_else(|| short_name.strip_prefix("origin/"))
                .unwrap_or(&short_name)
                .to_string();
            remote_short_names.insert(clean);
        } else {
            local_names.insert(short_name.clone());
        }
        let track = parts[4].trim();
        if !track.is_empty() {
            track_by_full_name.insert(full_name.clone(), track.to_string());
        }
        branches.push(GitBranchInfo {
            name: short_name,
            full_name,
            is_remote,
            is_current,
            last_commit_hash: parts[2].trim().to_string(),
            last_commit_short: parts[3].trim().to_string(),
            last_commit_subject: parts[7].trim().to_string(),
            last_commit_author: parts[6].trim().to_string(),
            last_commit_date: parts[5].trim().to_string(),
            ahead: 0,
            behind: 0,
            has_remote: is_remote,
        });
    }

    populate_branch_sync_metrics(
        &repo_root,
        &mut branches,
        primary_remote.as_deref(),
        &track_by_full_name,
    );

    // Default branch detection:
    // 1) Validate <remote>/HEAD points to an existing branch (reject dangling refs like deleted main!)
    let mut default_branch = remote_head_sym
        .filter(|stripped| remote_short_names.contains(stripped) || local_names.contains(stripped))
        .unwrap_or_default();

    // 2) Check common candidate names in remote branches first (avoids stale local-only main),
    // then local branches.
    if default_branch.is_empty() {
        for candidate in ["main", "master", "develop", "development", "trunk"] {
            if remote_short_names.contains(candidate) {
                default_branch = candidate.to_string();
                break;
            }
        }
    }
    if default_branch.is_empty() {
        for candidate in ["main", "master", "develop", "development", "trunk"] {
            if local_names.contains(candidate) {
                default_branch = candidate.to_string();
                break;
            }
        }
    }

    // 3) Fallback to current checked-out branch, then any existing branch (never invent "main")
    if default_branch.is_empty() {
        if let Some(cur) = &current_branch {
            default_branch = cur.clone();
        } else if let Some(first_local) = branches.iter().find(|b| !b.is_remote) {
            default_branch = first_local.name.clone();
        } else if let Some(first_remote) = branches.iter().find(|b| b.is_remote) {
            default_branch = first_remote
                .name
                .strip_prefix(&remote_prefix)
                .or_else(|| first_remote.name.strip_prefix("origin/"))
                .unwrap_or(&first_remote.name)
                .to_string();
        }
    }

    // Tags
    let tags: Vec<String> = tags_raw
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .take(40)
        .collect();

    // Worktrees
    let mut worktrees = Vec::new();
    let mut cur_path = String::new();
    let mut cur_head = String::new();
    let mut cur_branch = String::new();
    for line in wt_raw.lines() {
        if line.trim().is_empty() {
            if !cur_path.is_empty() {
                let is_main = Path::new(&cur_path) == repo_root;
                worktrees.push(GitWorktreeInfo {
                    path: cur_path.replace('/', "\\"),
                    branch: cur_branch.clone(),
                    head: cur_head.clone(),
                    is_main,
                });
                cur_path.clear();
                cur_head.clear();
                cur_branch.clear();
            }
            continue;
        }
        if let Some(p) = line.strip_prefix("worktree ") {
            cur_path = p.trim().to_string();
        } else if let Some(h) = line.strip_prefix("HEAD ") {
            cur_head = h.trim().chars().take(8).collect();
        } else if let Some(b) = line.strip_prefix("branch ") {
            cur_branch = b.trim().trim_start_matches("refs/heads/").to_string();
        } else if line == "detached" {
            cur_branch = "detached HEAD".to_string();
        }
    }
    if !cur_path.is_empty() {
        let is_main = Path::new(&cur_path) == repo_root;
        worktrees.push(GitWorktreeInfo {
            path: cur_path.replace('/', "\\"),
            branch: cur_branch,
            head: cur_head,
            is_main,
        });
    }

    Ok(GitRepoStatus {
        is_git_repo: true,
        repo_root: repo_root.to_string_lossy().to_string(),
        remote_url,
        github_owner_repo,
        current_branch,
        current_commit,
        current_short_commit,
        default_branch,
        is_dirty,
        dirty_files_count,
        dirty_summary,
        ahead,
        behind,
        branches,
        tags,
        worktrees,
    })
}

/// Queries `<remote> HEAD` directly from the remote server using `git ls-remote --symref`
/// with a bounded timeout so it never hangs, and updates `refs/remotes/<remote>/HEAD`
/// whenever `<remote>/<branch>` exists locally.
pub fn sync_remote_head_only(repo_dir: &Path, pat: Option<&str>) -> Result<Option<String>, String> {
    let Some(remote) = get_primary_remote(repo_dir) else {
        return Ok(None);
    };
    let remote_url = run_git_readonly_capture(repo_dir, &["remote", "get-url", &remote]).ok();
    let mut cmd = git_cmd_with_pat(repo_dir, pat, remote_url.as_deref());
    cmd.env("GIT_OPTIONAL_LOCKS", "0");
    cmd.args(["ls-remote", "--symref", &remote, "HEAD"]);
    let out = run_command_with_timeout(cmd, Duration::from_secs(8))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "Falha consultando HEAD remoto".to_string()
        } else {
            err
        });
    }

    let stdout = String::from_utf8_lossy(&out.stdout);
    let Some(branch) = parse_symref_head_branch(&stdout) else {
        return Ok(None);
    };

    let target_remote_ref = format!("refs/remotes/{remote}/{branch}");
    let head_symref = format!("refs/remotes/{remote}/HEAD");
    if ref_exists(repo_dir, &target_remote_ref) {
        let _ = run_git_capture(repo_dir, &["symbolic-ref", &head_symref, &target_remote_ref]);
    } else if let Ok(prev_target) = run_git_readonly_capture(repo_dir, &["symbolic-ref", &head_symref]) {
        if !ref_exists(repo_dir, prev_target.trim()) {
            let _ = run_git_capture(repo_dir, &["symbolic-ref", "-d", &head_symref]);
        }
    }

    Ok(Some(branch))
}

pub fn sync_remote_head_and_inspect(
    repo_dir: &Path,
    pat: Option<&str>,
) -> Result<(Option<String>, GitRepoStatus), String> {
    let remote_default = sync_remote_head_only(repo_dir, pat)?;
    let mut status = inspect_git_repo(repo_dir)?;
    if let Some(ref branch) = remote_default {
        status.default_branch = branch.clone();
    }
    Ok((remote_default, status))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RemoteBranchHead {
    pub branch: String,
    pub commit: String,
}

fn clean_remote_branch_name(raw: &str, remote: &str) -> String {
    let trimmed = raw.trim();
    let prefix = format!("{remote}/");
    trimmed
        .strip_prefix(&prefix)
        .or_else(|| trimmed.strip_prefix("origin/"))
        .unwrap_or(trimmed)
        .to_string()
}

/// Resolves the remote tip of the branch a profile (or schedule override) builds from, without fetching.
/// Returns `Ok(None)` when targeting a fixed commit (without branch override) or the branch does not exist remotely.
pub fn query_profile_remote_head_with_override(
    uproject_path: &Path,
    config: &GitProfileConfig,
    branch_override: Option<&str>,
    pat: Option<&str>,
) -> Result<Option<RemoteBranchHead>, String> {
    let override_branch = branch_override
        .map(str::trim)
        .filter(|b| !b.is_empty());

    if override_branch.is_none() && config.target_mode == GitTargetMode::Commit {
        return Ok(None);
    }
    let project_dir = uproject_path
        .parent()
        .ok_or_else(|| "Caminho de projeto inválido".to_string())?;
    let repo_dir = get_git_repo_root(project_dir)
        .ok_or_else(|| "O projeto não está em um repositório Git.".to_string())?;

    let Some(remote) = get_primary_remote(&repo_dir) else {
        return Ok(None);
    };

    let branch = if let Some(b) = override_branch {
        clean_remote_branch_name(b, &remote)
    } else {
        match config.target_mode {
            GitTargetMode::Branch if !config.target_branch.trim().is_empty() => {
                clean_remote_branch_name(&config.target_branch, &remote)
            }
            _ => match sync_remote_head_only(&repo_dir, pat)? {
                Some(b) => b,
                None => return Ok(None),
            },
        }
    };

    let remote_url = run_git_readonly_capture(&repo_dir, &["remote", "get-url", &remote]).ok();
    let mut cmd = git_cmd_with_pat(&repo_dir, pat, remote_url.as_deref());
    cmd.env("GIT_OPTIONAL_LOCKS", "0");
    let head_ref = format!("refs/heads/{branch}");
    cmd.args(["ls-remote", &remote, &head_ref]);
    let out = run_command_with_timeout(cmd, Duration::from_secs(15))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            format!("Falha consultando a branch remota {branch}")
        } else {
            err
        });
    }

    Ok(parse_ls_remote_commit(&String::from_utf8_lossy(&out.stdout), &head_ref)
        .map(|commit| RemoteBranchHead { branch, commit }))
}

#[allow(dead_code)]
pub fn query_profile_remote_head(
    uproject_path: &Path,
    config: &GitProfileConfig,
    pat: Option<&str>,
) -> Result<Option<RemoteBranchHead>, String> {
    query_profile_remote_head_with_override(uproject_path, config, None, pat)
}

fn parse_ls_remote_commit(stdout: &str, full_ref: &str) -> Option<String> {
    stdout.lines().find_map(|line| {
        let mut parts = line.split_whitespace();
        let sha = parts.next()?;
        let name = parts.next()?;
        (name == full_ref && !sha.is_empty()).then(|| sha.to_string())
    })
}

pub fn fetch_remote(repo_dir: &Path, pat: Option<&str>) -> Result<String, String> {
    let remote = get_primary_remote(repo_dir).unwrap_or_else(|| "origin".to_string());
    let remote_url = run_git_readonly_capture(repo_dir, &["remote", "get-url", &remote]).ok();
    let out = git_cmd_with_pat(repo_dir, pat, remote_url.as_deref())
        .env("GIT_TERMINAL_PROMPT", "0")
        .args(["fetch", "--all", "--prune", "--tags"])
        .output()
        .map_err(|e| format!("Falha ao executar git fetch: {e}"))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(format!("Erro no git fetch: {err}"));
    }

    // Sync `<remote>/HEAD` from the remote server (git fetch does not update origin/HEAD!).
    // If the repo used single-branch fetch refspec and lacks that remote branch locally, fetch it too.
    if let Ok(Some(remote_default)) = sync_remote_head_only(repo_dir, pat) {
        let remote_ref = format!("refs/remotes/{remote}/{remote_default}");
        if !ref_exists(repo_dir, &remote_ref) {
            let refspec = format!("refs/heads/{remote_default}:{remote_ref}");
            let _ = git_cmd_with_pat(repo_dir, pat, remote_url.as_deref())
                .env("GIT_TERMINAL_PROMPT", "0")
                .args(["fetch", &remote, &refspec])
                .output();
        }
        if ref_exists(repo_dir, &remote_ref) {
            let _ = run_git_capture(
                repo_dir,
                &["symbolic-ref", &format!("refs/remotes/{remote}/HEAD"), &remote_ref],
            );
        }
    }

    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    Ok(combined.trim().to_string())
}

fn resolve_log_ref(repo_dir: &Path, branch_or_ref: &str) -> String {
    let trimmed = branch_or_ref.trim();
    if trimmed.is_empty() {
        return "HEAD".to_string();
    }
    if run_git_readonly_capture(repo_dir, &["rev-parse", "--verify", trimmed]).is_ok() {
        return trimmed.to_string();
    }
    if !trimmed.starts_with("refs/") {
        if let Some(remote) = get_primary_remote(repo_dir) {
            let remote_ref = format!("refs/remotes/{remote}/{trimmed}");
            if ref_exists(repo_dir, &remote_ref) {
                return remote_ref;
            }
        }
        let origin_ref = format!("refs/remotes/origin/{trimmed}");
        if ref_exists(repo_dir, &origin_ref) {
            return origin_ref;
        }
    }
    trimmed.to_string()
}

pub fn list_commits(
    repo_dir: &Path,
    branch_or_ref: &str,
    limit: usize,
) -> Result<Vec<GitCommitInfo>, String> {
    let target = resolve_log_ref(repo_dir, branch_or_ref);
    let fmt = "%H|%h|%s|%an|%ae|%aI|%D";
    let n = format!("-n{}", limit.clamp(5, 200));
    let raw = run_git_readonly_capture(
        repo_dir,
        &["log", &n, &format!("--pretty=format:{fmt}"), &target],
    )?;

    let mut commits = Vec::new();
    for line in raw.lines() {
        let parts: Vec<&str> = line.splitn(7, '|').collect();
        if parts.len() < 7 {
            continue;
        }
        let refs: Vec<String> = parts[6]
            .split(',')
            .map(|r| r.trim().to_string())
            .filter(|r| !r.is_empty())
            .collect();
        commits.push(GitCommitInfo {
            hash: parts[0].to_string(),
            short_hash: parts[1].to_string(),
            subject: parts[2].to_string(),
            author_name: parts[3].to_string(),
            author_email: parts[4].to_string(),
            date_iso: parts[5].to_string(),
            refs,
        });
    }
    Ok(commits)
}

#[derive(Deserialize)]
struct GhApiRepo {
    full_name: String,
    default_branch: String,
    html_url: String,
    private: bool,
}

#[derive(Deserialize)]
struct GhApiUser {
    login: String,
}

#[derive(Deserialize)]
struct GhApiBranchRef {
    #[serde(rename = "ref")]
    ref_name: String,
}

#[derive(Deserialize)]
struct GhApiPr {
    number: u64,
    title: String,
    head: GhApiBranchRef,
    base: GhApiBranchRef,
    user: Option<GhApiUser>,
    updated_at: String,
    html_url: String,
}

#[derive(Deserialize)]
struct GhApiRelease {
    tag_name: String,
}

pub async fn fetch_github_summary(
    owner_repo: &str,
    pat: Option<&str>,
) -> Result<GitHubRepoSummary, String> {
    let client = build_http_client(Duration::from_secs(8))?;

    let apply_auth = |req: reqwest::RequestBuilder| -> reqwest::RequestBuilder {
        let r = req.header("Accept", "application/vnd.github+json");
        if let Some(t) = pat {
            if !t.trim().is_empty() {
                return r.bearer_auth(t.trim());
            }
        }
        r
    };

    let repo_url = format!("https://api.github.com/repos/{owner_repo}");
    let repo_resp = apply_auth(client.get(&repo_url))
        .send()
        .await
        .map_err(|e| format!("Falha conectando ao GitHub: {e}"))?;

    if !repo_resp.status().is_success() {
        return Err(format!(
            "GitHub API respondeu {} (se o repositório for privado, configure seu GitHub PAT nas Configurações).",
            repo_resp.status()
        ));
    }

    let repo_info: GhApiRepo = repo_resp
        .json()
        .await
        .map_err(|e| format!("Erro lendo resposta GitHub: {e}"))?;

    let prs_url = format!("https://api.github.com/repos/{owner_repo}/pulls?state=open&per_page=15");
    let open_prs = match apply_auth(client.get(&prs_url)).send().await {
        Ok(resp) if resp.status().is_success() => resp
            .json::<Vec<GhApiPr>>()
            .await
            .unwrap_or_default()
            .into_iter()
            .map(|pr| GitHubPrInfo {
                number: pr.number,
                title: pr.title,
                head_ref: pr.head.ref_name,
                base_ref: pr.base.ref_name,
                author: pr.user.map(|u| u.login).unwrap_or_default(),
                updated_at: pr.updated_at,
                url: pr.html_url,
            })
            .collect(),
        _ => Vec::new(),
    };

    let rel_url = format!("https://api.github.com/repos/{owner_repo}/releases/latest");
    let latest_release_tag = match apply_auth(client.get(&rel_url)).send().await {
        Ok(resp) if resp.status().is_success() => {
            resp.json::<GhApiRelease>().await.ok().map(|r| r.tag_name)
        }
        _ => None,
    };

    Ok(GitHubRepoSummary {
        full_name: repo_info.full_name,
        default_branch: repo_info.default_branch,
        html_url: repo_info.html_url,
        is_private: repo_info.private,
        open_prs,
        latest_release_tag,
    })
}

pub struct SyncedWorkspace {
    pub active_project_dir: PathBuf,
    pub active_uproject_path: PathBuf,
    pub branch_label: String,
    pub commit_hash: String,
    pub short_commit: String,
    pub commit_subject: String,
    pub previous_branch: Option<String>,
    pub did_stash: bool,
    pub repo_root: PathBuf,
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

#[allow(clippy::too_many_arguments)]
fn checkout_direct_target<F>(
    repo_root: &Path,
    config: &GitProfileConfig,
    target_ref: &str,
    remote_prefix: &str,
    primary_remote: &str,
    remote_url: Option<&str>,
    pat: Option<&str>,
    log: &mut F,
) -> Result<(), String>
where
    F: FnMut(&str, &str),
{
    if config.target_mode == GitTargetMode::Commit {
        log("info", &format!("Fazendo checkout do commit {target_ref}..."));
        run_git_capture(repo_root, &["checkout", "--detach", target_ref])?;
    } else {
        let local_branch = target_ref
            .strip_prefix(remote_prefix)
            .or_else(|| target_ref.strip_prefix("origin/"))
            .unwrap_or(target_ref);
        let has_local = ref_exists(repo_root, &format!("refs/heads/{local_branch}"));
        let has_remote = ref_exists(
            repo_root,
            &format!("refs/remotes/{primary_remote}/{local_branch}"),
        );

        if has_local {
            log("info", &format!("Trocando para branch '{local_branch}'..."));
            run_git_capture(repo_root, &["checkout", local_branch])?;
            if config.auto_pull && has_remote {
                log(
                    "info",
                    &format!("Sincronizando (git pull --ff-only {primary_remote} {local_branch})..."),
                );
                let out = git_cmd_with_pat(repo_root, pat, remote_url)
                    .env("GIT_TERMINAL_PROMPT", "0")
                    .args(["pull", "--ff-only", primary_remote, local_branch])
                    .output()
                    .map_err(|e| format!("Falha no git pull: {e}"))?;
                if !out.status.success() {
                    let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                    if is_diverged_pull_error(&err) {
                        log("warn", &err);
                        return Err(format!(
                            "A branch local '{local_branch}' divergiu de {primary_remote}/{local_branch} e não pode ser atualizada por fast-forward. Para buildar a branch como está na sua máquina, desmarque 'Atualizar a branch com o remoto (pull)' na revisão da build ou 'Pull fast-forward antes da build' no perfil."
                        ));
                    }
                    return Err(format!("Falha no pull fast-forward: {err}"));
                }
            } else if has_remote {
                log(
                    "info",
                    &format!("Pull desativado: usando a branch local '{local_branch}' como está."),
                );
                log_local_drift(
                    repo_root,
                    local_branch,
                    &format!("{primary_remote}/{local_branch}"),
                    log,
                );
            }
        } else if has_remote {
            log(
                "info",
                &format!(
                    "Criando branch local '{local_branch}' a partir de {primary_remote}/{local_branch}..."
                ),
            );
            run_git_capture(
                repo_root,
                &[
                    "checkout",
                    "-b",
                    local_branch,
                    &format!("{primary_remote}/{local_branch}"),
                ],
            )?;
        } else {
            return Err(format!(
                "Branch '{target_ref}' não encontrada localmente nem em {primary_remote}."
            ));
        }
    }
    Ok(())
}

fn is_diverged_pull_error(stderr: &str) -> bool {
    let lower = stderr.to_ascii_lowercase();
    lower.contains("not possible to fast-forward") || lower.contains("diverging branches")
}

/// Parses `git rev-list --left-right --count local...remote` into (ahead, behind).
fn parse_ahead_behind(output: &str) -> Option<(u32, u32)> {
    let mut parts = output.split_whitespace();
    let ahead = parts.next()?.parse().ok()?;
    let behind = parts.next()?.parse().ok()?;
    Some((ahead, behind))
}

fn log_local_drift<F>(repo_root: &Path, local_branch: &str, remote_ref: &str, log: &mut F)
where
    F: FnMut(&str, &str),
{
    let range = format!("{local_branch}...{remote_ref}");
    let Some((ahead, behind)) =
        run_git_readonly_capture(repo_root, &["rev-list", "--left-right", "--count", &range])
            .ok()
            .and_then(|out| parse_ahead_behind(&out))
    else {
        return;
    };
    if behind > 0 || ahead > 0 {
        log(
            "warn",
            &format!(
                "Branch local '{local_branch}' está {behind} commit(s) atrás e {ahead} à frente de {remote_ref}. A build usará o estado local."
            ),
        );
    }
}

fn find_auto_stash_ref(repo_root: &Path) -> Option<String> {
    let listing = run_git_readonly_capture(repo_root, &["stash", "list", "--format=%gd %s"]).ok()?;
    listing
        .lines()
        .find(|line| line.contains(AUTO_STASH_MESSAGE))
        .and_then(|line| line.split_whitespace().next())
        .map(|r| r.to_string())
}

fn pop_auto_stash<F>(repo_root: &Path, log: &mut F)
where
    F: FnMut(&str, &str),
{
    match find_auto_stash_ref(repo_root) {
        Some(stash_ref) => {
            log("info", "Restaurando alterações locais do auto-stash (git stash pop)...");
            if let Err(e) = run_git_capture(repo_root, &["stash", "pop", &stash_ref]) {
                log(
                    "warn",
                    &format!("Conflito ao restaurar o auto-stash ({stash_ref}). Suas alterações continuam salvas no stash: {e}"),
                );
            }
        }
        None => log(
            "warn",
            "Auto-stash do Unreal Build Studio não encontrado na lista de stashes; nada para restaurar.",
        ),
    }
}

fn rollback_direct_checkout<F>(repo_root: &Path, previous_branch: Option<&str>, log: &mut F)
where
    F: FnMut(&str, &str),
{
    if let Some(prev) = previous_branch {
        if let Err(e) = run_git_capture(repo_root, &["checkout", prev]) {
            log("warn", &format!("Não foi possível voltar para a branch '{prev}': {e}"));
        }
    }
    pop_auto_stash(repo_root, log);
}

pub fn sync_repository_for_build<F>(
    uproject_path: &Path,
    config: &GitProfileConfig,
    default_worktree_root: &str,
    profile_id: &str,
    pat: Option<&str>,
    mut log: F,
) -> Result<SyncedWorkspace, String>
where
    F: FnMut(&str, &str),
{
    let res = sync_repository_for_build_inner(
        uproject_path,
        config,
        default_worktree_root,
        profile_id,
        pat,
        &mut log,
    );
    if let Err(ref err) = res {
        if err.contains("index.lock") && err.contains("File exists") {
            log(
                "warn",
                "Dica: o arquivo '.git/index.lock' já existe (outro cliente Git ativo ou trava órfã). Feche clientes Git/IDEs e, se nenhum processo git estiver rodando, remova '.git/index.lock' antes de tentar novamente.",
            );
        }
    }
    res
}

fn sync_repository_for_build_inner<F>(
    uproject_path: &Path,
    config: &GitProfileConfig,
    default_worktree_root: &str,
    profile_id: &str,
    pat: Option<&str>,
    mut log: F,
) -> Result<SyncedWorkspace, String>
where
    F: FnMut(&str, &str),
{
    let project_dir = uproject_path
        .parent()
        .ok_or_else(|| "Pasta do projeto inválida".to_string())?;
    let repo_root = get_git_repo_root(project_dir)
        .ok_or_else(|| "Este projeto não está dentro de um repositório Git.".to_string())?;

    let rel_uproject = uproject_path
        .strip_prefix(&repo_root)
        .unwrap_or(uproject_path.file_name().map(Path::new).unwrap_or(uproject_path));

    let status_before = inspect_git_repo(&repo_root)?;
    let primary_remote = get_primary_remote(&repo_root).unwrap_or_else(|| "origin".to_string());
    let remote_prefix = format!("{primary_remote}/");

    log("info", &format!("Repositório Git: {}", repo_root.display()));
    log("info", "Executando git fetch --all --prune --tags...");
    let fetch_out = fetch_remote(&repo_root, pat)?;
    if !fetch_out.is_empty() {
        for line in fetch_out.lines() {
            log("info", line);
        }
    }

    // Re-inspect AFTER fetch + remote HEAD sync so we always resolve against the live default branch!
    let status_after = inspect_git_repo(&repo_root)?;
    let target_ref = resolve_target_ref(config, &status_after.default_branch);
    if target_ref.is_empty() {
        return Err(
            "Nenhuma branch padrão ou branch de destino foi encontrada no repositório Git."
                .to_string(),
        );
    }

    let default_label = if status_after.default_branch.is_empty() {
        "não detectada"
    } else {
        &status_after.default_branch
    };
    log(
        "info",
        &format!("Ref alvo selecionada: '{target_ref}' (branch padrão detectada: '{default_label}')"),
    );

    match config.sync_mode {
        GitSyncMode::DirectSafe => {
            let mut did_stash = false;
            let previous_branch = status_before.current_branch.clone();

            if status_before.is_dirty {
                match config.dirty_policy {
                    GitDirtyPolicy::Abort => {
                        return Err(format!(
                            "Working tree possui {} arquivo(s) modificado(s). Faça commit/stash, ative 'Auto-Stash' ou use o modo 'Git Worktree Isolada'.",
                            status_before.dirty_files_count
                        ));
                    }
                    GitDirtyPolicy::AutoStash => {
                        log("warn", "Alterações locais detectadas. Criando auto-stash temporário...");
                        run_git_capture(
                            &repo_root,
                            &["stash", "push", "-u", "-m", AUTO_STASH_MESSAGE],
                        )?;
                        did_stash = true;
                    }
                }
            }

            if let Err(err) = checkout_direct_target(
                &repo_root,
                config,
                &target_ref,
                &remote_prefix,
                &primary_remote,
                status_after.remote_url.as_deref(),
                pat,
                &mut log,
            ) {
                if did_stash {
                    rollback_direct_checkout(&repo_root, previous_branch.as_deref(), &mut log);
                }
                return Err(err);
            }

            let commit_hash = run_git_readonly_capture(&repo_root, &["rev-parse", "HEAD"])?
                .trim()
                .to_string();
            let short_commit: String = commit_hash.chars().take(8).collect();
            let commit_subject =
                run_git_readonly_capture(&repo_root, &["log", "-1", "--pretty=format:%s"])
                    .unwrap_or_default()
                    .trim()
                    .to_string();

            log(
                "success",
                &format!("Checkout pronto: {target_ref} @ {short_commit} ({commit_subject})"),
            );

            Ok(SyncedWorkspace {
                active_project_dir: project_dir.to_path_buf(),
                active_uproject_path: uproject_path.to_path_buf(),
                branch_label: target_ref,
                commit_hash,
                short_commit,
                commit_subject,
                previous_branch,
                did_stash,
                repo_root,
            })
        }
        GitSyncMode::IsolatedWorktree => {
            let wt_dir = if !config.worktree_path.trim().is_empty() {
                PathBuf::from(config.worktree_path.trim())
            } else {
                PathBuf::from(default_worktree_root).join(profile_id)
            };

            let resolved_ref = if config.target_mode == GitTargetMode::Commit {
                target_ref.clone()
            } else {
                let b = target_ref
                    .strip_prefix(&remote_prefix)
                    .or_else(|| target_ref.strip_prefix("origin/"))
                    .unwrap_or(target_ref.as_str());
                let remote_ref = format!("{primary_remote}/{b}");
                let has_local = ref_exists(&repo_root, &format!("refs/heads/{b}"));
                let has_remote =
                    run_git_readonly_capture(&repo_root, &["rev-parse", "--verify", &remote_ref])
                        .is_ok();
                if !config.auto_pull && has_local {
                    log(
                        "info",
                        &format!("Pull desativado: usando a branch local '{b}' como está."),
                    );
                    if has_remote {
                        log_local_drift(&repo_root, b, &remote_ref, &mut log);
                    }
                    b.to_string()
                } else if has_remote {
                    remote_ref
                } else {
                    b.to_string()
                }
            };

            let target_sha = run_git_readonly_capture(&repo_root, &["rev-parse", &resolved_ref])
                .map_err(|e| format!("Não foi possível resolver '{resolved_ref}': {e}"))?
                .trim()
                .to_string();

            if wt_dir.join(".git").exists() {
                log(
                    "info",
                    &format!(
                        "Atualizando Git Worktree isolada em {} para {resolved_ref}...",
                        wt_dir.display()
                    ),
                );
                run_git_capture(&wt_dir, &["reset", "--hard"])?;
                run_git_capture(&wt_dir, &["clean", "-fd"])?;
                run_git_capture(&wt_dir, &["checkout", "--detach", &target_sha])?;
            } else {
                if let Some(parent) = wt_dir.parent() {
                    fs::create_dir_all(parent)
                        .map_err(|e| format!("Erro criando diretório pai da worktree: {e}"))?;
                }
                log(
                    "info",
                    &format!(
                        "Criando Git Worktree isolada em {} ({resolved_ref})...",
                        wt_dir.display()
                    ),
                );
                run_git_capture(
                    &repo_root,
                    &[
                        "worktree",
                        "add",
                        "--detach",
                        &wt_dir.to_string_lossy(),
                        &target_sha,
                    ],
                )?;
            }

            let wt_uproject = wt_dir.join(rel_uproject);
            if !wt_uproject.exists() {
                return Err(format!(
                    "Arquivo .uproject não encontrado na worktree: {}",
                    wt_uproject.display()
                ));
            }
            let wt_proj_dir = wt_uproject
                .parent()
                .unwrap_or(&wt_dir)
                .to_path_buf();

            let short_commit: String = target_sha.chars().take(8).collect();
            let commit_subject =
                run_git_readonly_capture(&wt_dir, &["log", "-1", "--pretty=format:%s"])
                    .unwrap_or_default()
                    .trim()
                    .to_string();

            log(
                "success",
                &format!("Worktree isolada pronta em {} ({short_commit})", wt_dir.display()),
            );

            Ok(SyncedWorkspace {
                active_project_dir: wt_proj_dir,
                active_uproject_path: wt_uproject,
                branch_label: target_ref,
                commit_hash: target_sha,
                short_commit,
                commit_subject,
                previous_branch: None,
                did_stash: false,
                repo_root,
            })
        }
    }
}

pub fn run_post_sync_steps<F>(
    checkout_dir: &Path,
    config: &GitProfileConfig,
    pat: Option<&str>,
    mut log: F,
) -> Result<(), String>
where
    F: FnMut(&str, &str),
{
    let repo_dir = get_git_repo_root(checkout_dir).unwrap_or_else(|| checkout_dir.to_path_buf());
    let has_submodules = repo_dir.join(".gitmodules").is_file();
    if !has_submodules && !config.lfs_pull {
        return Ok(());
    }
    let remote = get_primary_remote(&repo_dir).unwrap_or_else(|| "origin".to_string());
    let remote_url = run_git_readonly_capture(&repo_dir, &["remote", "get-url", &remote]).ok();

    if has_submodules {
        log("info", "Atualizando submódulos (git submodule update --init --recursive)...");
        let updated = run_git_cmd_capture(
            git_cmd_with_pat(&repo_dir, pat, remote_url.as_deref()),
            &["submodule", "sync", "--recursive"],
        )
        .and_then(|_| {
            run_git_cmd_capture(
                git_cmd_with_pat(&repo_dir, pat, remote_url.as_deref()),
                &["submodule", "update", "--init", "--recursive"],
            )
        });
        match updated {
            Ok(_) => log("success", "Submódulos atualizados."),
            Err(e) => log(
                "warn",
                &format!("Falha atualizando submódulos, a build segue com o conteúdo atual deles: {e}"),
            ),
        }
    }
    if config.lfs_pull {
        log("info", "Baixando arquivos Git LFS (git lfs pull)...");
        run_git_cmd_capture(
            git_cmd_with_pat(&repo_dir, pat, remote_url.as_deref()),
            &["lfs", "pull"],
        )
        .map_err(|e| format!("Falha no git lfs pull (o Git LFS está instalado?): {e}"))?;
    }
    Ok(())
}

pub fn sanitize_tag_name(raw: &str) -> String {
    let mut tag: String = raw
        .trim()
        .chars()
        .map(|c| match c {
            ' ' | '~' | '^' | ':' | '?' | '*' | '[' | '\\' => '-',
            _ => c,
        })
        .collect();
    while tag.contains("..") {
        tag = tag.replace("..", ".");
    }
    tag.trim_matches(|c| c == '.' || c == '/' || c == '-').to_string()
}

pub fn create_build_tag<F>(
    checkout_dir: &Path,
    tag_name: &str,
    commit: &str,
    message: &str,
    push: bool,
    pat: Option<&str>,
    mut log: F,
) -> Result<(), String>
where
    F: FnMut(&str, &str),
{
    let tag = sanitize_tag_name(tag_name);
    if tag.is_empty() {
        return Err("Nome de tag vazio após aplicar o padrão.".to_string());
    }
    let repo_dir = get_git_repo_root(checkout_dir).unwrap_or_else(|| checkout_dir.to_path_buf());
    if ref_exists(&repo_dir, &format!("refs/tags/{tag}")) {
        log("warn", &format!("A tag '{tag}' já existe; nenhuma tag nova foi criada."));
        return Ok(());
    }
    let target = if commit.trim().is_empty() { "HEAD" } else { commit.trim() };
    run_git_capture(&repo_dir, &["tag", "-a", &tag, target, "-m", message])
        .map_err(|e| format!("Falha criando tag '{tag}': {e}"))?;
    log("success", &format!("Tag '{tag}' criada em {target}."));

    if push {
        let remote = get_primary_remote(&repo_dir).unwrap_or_else(|| "origin".to_string());
        let remote_url = run_git_readonly_capture(&repo_dir, &["remote", "get-url", &remote]).ok();
        run_git_cmd_capture(git_cmd_with_pat(&repo_dir, pat, remote_url.as_deref()), &["push", &remote, &format!("refs/tags/{tag}")])
            .map_err(|e| format!("Tag criada, mas o push para {remote} falhou: {e}"))?;
        log("success", &format!("Tag '{tag}' enviada para {remote}."));
    }
    Ok(())
}

impl SyncedWorkspace {
    pub fn requires_restore(&self, restore_branch_after_build: bool) -> bool {
        self.did_stash || (restore_branch_after_build && self.previous_branch.is_some())
    }
}

pub fn restore_after_build<F>(ws: &SyncedWorkspace, mut log: F)
where
    F: FnMut(&str, &str),
{
    if let Some(prev) = &ws.previous_branch {
        log("info", &format!("Restaurando branch anterior '{prev}'..."));
        if let Err(e) = run_git_capture(&ws.repo_root, &["checkout", prev]) {
            log("warn", &format!("Não foi possível restaurar branch '{prev}': {e}"));
        }
    }
    if ws.did_stash {
        pop_auto_stash(&ws.repo_root, &mut log);
    }
}

pub fn checkout_branch(project_or_repo_dir: &Path, branch: &str) -> Result<GitRepoStatus, String> {
    let trimmed = branch.trim();
    if trimmed.is_empty() || trimmed.starts_with('-') {
        return Err("Nome de branch inválido.".to_string());
    }
    let repo_dir = get_git_repo_root(project_or_repo_dir)
        .ok_or_else(|| "Nenhum repositório Git encontrado neste projeto.".to_string())?;

    if ref_exists(&repo_dir, &format!("refs/heads/{trimmed}")) {
        run_git_capture(&repo_dir, &["checkout", trimmed])
            .map_err(|e| format!("Falha ao trocar para branch '{trimmed}': {e}"))?;
    } else if let Some((_, local_name)) = trimmed.split_once('/') {
        if ref_exists(&repo_dir, &format!("refs/heads/{local_name}")) {
            run_git_capture(&repo_dir, &["checkout", local_name])
                .map_err(|e| format!("Falha ao trocar para branch '{local_name}': {e}"))?;
        } else if ref_exists(&repo_dir, &format!("refs/remotes/{trimmed}")) {
            run_git_capture(&repo_dir, &["checkout", "-t", trimmed])
                .map_err(|e| format!("Falha ao criar tracking local de '{trimmed}': {e}"))?;
        } else {
            run_git_capture(&repo_dir, &["checkout", trimmed])
                .map_err(|e| format!("Falha ao trocar para branch '{trimmed}': {e}"))?;
        }
    } else {
        run_git_capture(&repo_dir, &["checkout", trimmed])
            .map_err(|e| format!("Falha ao trocar para branch '{trimmed}': {e}"))?;
    }

    inspect_git_repo(&repo_dir)
}

fn is_non_fast_forward_fetch_error(stderr: &str) -> bool {
    let lower = stderr.to_ascii_lowercase();
    lower.contains("non-fast-forward") || lower.contains("[rejected]")
}

fn is_worktree_branch_in_use_error(stderr: &str) -> bool {
    let lower = stderr.to_ascii_lowercase();
    lower.contains("refusing to fetch into branch") || lower.contains("checked out at")
}

fn is_commit_ancestor(repo_root: &Path, ancestor: &str, descendant: &str) -> bool {
    git_cmd_readonly(repo_root)
        .args(["merge-base", "--is-ancestor", ancestor, descendant])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

/// Fetches and fast-forwards only the target branch from the primary remote without touching
/// other local branches (such as `develop` or the repository default branch).
pub fn pull_branch(
    project_or_repo_dir: &Path,
    branch: &str,
    checkout: bool,
    pat: Option<&str>,
) -> Result<GitBranchPullResult, String> {
    let repo_root = get_git_repo_root(project_or_repo_dir)
        .ok_or_else(|| "Nenhum repositório Git encontrado neste projeto.".to_string())?;
    let remote = get_primary_remote(&repo_root)
        .ok_or_else(|| "Nenhum remoto Git configurado neste repositório.".to_string())?;
    let local_branch = normalize_branch_input(branch, &remote)?;

    let remote_url = run_git_readonly_capture(&repo_root, &["remote", "get-url", &remote]).ok();
    let remote_ref = format!("refs/remotes/{remote}/{local_branch}");
    let fetch_spec = format!("+refs/heads/{local_branch}:{remote_ref}");

    let mut fetch_cmd = git_cmd_with_pat(&repo_root, pat, remote_url.as_deref());
    fetch_cmd.env("LC_ALL", "C");
    fetch_cmd.args(["fetch", "--no-tags", &remote, &fetch_spec]);
    let fetch_out = run_command_with_timeout(fetch_cmd, Duration::from_secs(60))?;
    if !fetch_out.status.success() {
        let err = String::from_utf8_lossy(&fetch_out.stderr).trim().to_string();
        let lower = err.to_ascii_lowercase();
        if lower.contains("couldn't find remote ref") || lower.contains("could not find remote ref") {
            return Err(format!(
                "A branch '{local_branch}' não existe no remoto '{remote}'."
            ));
        }
        return Err(if err.is_empty() {
            format!("Falha ao buscar '{local_branch}' em '{remote}'.")
        } else {
            format!("Erro ao buscar '{local_branch}' em '{remote}': {err}")
        });
    }

    let remote_commit = run_git_readonly_capture(&repo_root, &["rev-parse", &remote_ref])?
        .trim()
        .to_string();

    let local_ref = format!("refs/heads/{local_branch}");
    let has_local = ref_exists(&repo_root, &local_ref);
    let previous_commit = if has_local {
        run_git_readonly_capture(&repo_root, &["rev-parse", &local_ref])
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    } else {
        None
    };

    let current_branch = run_git_readonly_capture(&repo_root, &["symbolic-ref", "--short", "HEAD"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let commits_ahead_remote = match previous_commit.as_deref() {
        Some(prev) if prev == remote_commit => 0,
        Some(prev) => {
            let range = format!("{prev}..{remote_commit}");
            run_git_readonly_capture(&repo_root, &["rev-list", "--count", &range])
                .ok()
                .and_then(|s| s.trim().parse::<u32>().ok())
                .unwrap_or(0)
        }
        None => 0,
    };

    let mut created_local = false;
    let mut updated = false;

    if !has_local {
        if checkout {
            run_git_capture(
                &repo_root,
                &["checkout", "-b", &local_branch, "--track", &remote_ref],
            )
            .map_err(|e| format!("Falha ao criar e trocar para a branch '{local_branch}': {e}"))?;
        } else {
            run_git_capture(&repo_root, &["branch", "--track", &local_branch, &remote_ref])
                .map_err(|e| format!("Falha ao criar branch local '{local_branch}': {e}"))?;
        }
        created_local = true;
        updated = true;
    } else if current_branch.as_deref() == Some(local_branch.as_str()) {
        let needs_ff = previous_commit
            .as_deref()
            .map(|prev| prev != remote_commit && !is_commit_ancestor(&repo_root, &remote_commit, prev))
            .unwrap_or(true);
        if needs_ff {
            let mut merge_cmd = git_cmd(&repo_root);
            merge_cmd.env("LC_ALL", "C");
            merge_cmd.env("GIT_TERMINAL_PROMPT", "0");
            run_git_cmd_capture(merge_cmd, &["merge", "--ff-only", &remote_ref]).map_err(|err| {
                if is_diverged_pull_error(&err) {
                    format!(
                        "A branch local '{local_branch}' divergiu de {remote}/{local_branch} e não pode ser atualizada por fast-forward."
                    )
                } else {
                    format!("Falha ao atualizar a branch '{local_branch}': {err}")
                }
            })?;
            updated = true;
        }
    } else {
        let needs_ff = previous_commit
            .as_deref()
            .map(|prev| prev != remote_commit && !is_commit_ancestor(&repo_root, &remote_commit, prev))
            .unwrap_or(true);
        if needs_ff {
            let local_ff_spec = format!("{remote_ref}:{local_ref}");
            let mut ff_cmd = git_cmd(&repo_root);
            ff_cmd.env("LC_ALL", "C");
            ff_cmd.env("GIT_TERMINAL_PROMPT", "0");
            run_git_cmd_capture(ff_cmd, &["fetch", ".", &local_ff_spec]).map_err(|err| {
                if is_worktree_branch_in_use_error(&err) {
                    format!(
                        "A branch '{local_branch}' está em uso em outro Git worktree e não pôde ser atualizada diretamente."
                    )
                } else if is_non_fast_forward_fetch_error(&err) || is_diverged_pull_error(&err) {
                    format!(
                        "A branch local '{local_branch}' divergiu de {remote}/{local_branch} e não pode ser atualizada por fast-forward."
                    )
                } else {
                    format!("Falha ao atualizar a branch '{local_branch}': {err}")
                }
            })?;
            updated = true;
        }
        if checkout {
            run_git_capture(&repo_root, &["checkout", &local_branch])
                .map_err(|e| format!("Branch '{local_branch}' atualizada, mas falhou ao trocar para ela: {e}"))?;
        }
    }

    let current_commit = run_git_readonly_capture(&repo_root, &["rev-parse", &local_ref])
        .map(|s| s.trim().to_string())
        .unwrap_or(remote_commit);
    let short_commit: String = current_commit.chars().take(8).collect();
    let status = inspect_git_repo(&repo_root)?;

    Ok(GitBranchPullResult {
        branch: local_branch,
        remote,
        previous_commit,
        current_commit,
        short_commit,
        updated,
        commits_pulled: if updated { commits_ahead_remote } else { 0 },
        created_local,
        status,
    })
}

fn resolve_git_bash_executable() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    for env_var in ["ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"] {
        if let Ok(base) = std::env::var(env_var) {
            candidates.push(PathBuf::from(base).join("Git").join("git-bash.exe"));
        }
    }
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        candidates.push(
            PathBuf::from(local_app)
                .join("Programs")
                .join("Git")
                .join("git-bash.exe"),
        );
    }
    candidates.push(PathBuf::from("C:\\Program Files\\Git\\git-bash.exe"));
    candidates.push(PathBuf::from("C:\\Program Files (x86)\\Git\\git-bash.exe"));

    if let Some(found) = candidates.into_iter().find(|p| p.is_file()) {
        return Some(found);
    }

    let mut where_cmd = Command::new("where.exe");
    where_cmd.arg("git");
    #[cfg(windows)]
    where_cmd.creation_flags(CREATE_NO_WINDOW);
    if let Ok(out) = where_cmd.output() {
        if out.status.success() {
            for line in String::from_utf8_lossy(&out.stdout).lines() {
                let exe = PathBuf::from(line.trim());
                if let Some(git_root) = exe.parent().and_then(|p| p.parent()) {
                    let bash = git_root.join("git-bash.exe");
                    if bash.is_file() {
                        return Some(bash);
                    }
                }
            }
        }
    }
    None
}

pub fn launch_git_bash(target_path: &Path) -> Result<(), String> {
    let dir = if target_path.is_file() {
        target_path.parent().unwrap_or(target_path)
    } else {
        target_path
    };
    if !dir.exists() {
        return Err(format!("Diretório não encontrado: {}", dir.display()));
    }

    if let Some(git_bash) = resolve_git_bash_executable() {
        let dir_arg = dir.to_string_lossy().to_string();
        Command::new(&git_bash)
            .arg(format!("--cd={dir_arg}"))
            .spawn()
            .map_err(|e| format!("Falha ao abrir Git Bash: {e}"))?;
        return Ok(());
    }

    Err("Git Bash (git-bash.exe) não encontrado. Instale o Git for Windows para abrir direto por aqui.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checkout_branch_rejects_empty_or_flag_names() {
        let tmp = std::env::temp_dir();
        assert!(checkout_branch(&tmp, "").is_err());
        assert!(checkout_branch(&tmp, "   ").is_err());
        assert!(checkout_branch(&tmp, "--detach").is_err());
    }

    #[test]
    fn diverged_pull_errors_are_detected() {
        assert!(is_diverged_pull_error(
            "hint: Diverging branches can't be fast-forwarded, you need to either:"
        ));
        assert!(is_diverged_pull_error("fatal: Not possible to fast-forward, aborting."));
        assert!(!is_diverged_pull_error("fatal: could not read Username"));
    }

    #[test]
    fn ahead_behind_counts_are_parsed() {
        assert_eq!(parse_ahead_behind("3\t12\n"), Some((3, 12)));
        assert_eq!(parse_ahead_behind("0 0"), Some((0, 0)));
        assert_eq!(parse_ahead_behind(""), None);
        assert_eq!(parse_ahead_behind("x\t1"), None);
    }

    #[test]
    fn upstream_track_is_parsed() {
        assert_eq!(parse_upstream_track(""), None);
        assert_eq!(parse_upstream_track("[gone]"), None);
        assert_eq!(parse_upstream_track("[ahead 2]"), Some((2, 0)));
        assert_eq!(parse_upstream_track("[behind 5]"), Some((0, 5)));
        assert_eq!(parse_upstream_track("[ahead 1, behind 4]"), Some((1, 4)));
    }

    #[test]
    fn normalize_branch_input_strips_prefixes_and_rejects_invalid() {
        assert_eq!(normalize_branch_input("Test", "origin").unwrap(), "Test");
        assert_eq!(
            normalize_branch_input("origin/feature/login", "origin").unwrap(),
            "feature/login"
        );
        assert_eq!(
            normalize_branch_input("refs/remotes/upstream/Test", "upstream").unwrap(),
            "Test"
        );
        assert_eq!(
            normalize_branch_input("refs/heads/Test", "origin").unwrap(),
            "Test"
        );
        assert!(normalize_branch_input("", "origin").is_err());
        assert!(normalize_branch_input("--all", "origin").is_err());
        assert!(normalize_branch_input("Test..develop", "origin").is_err());
    }

    struct TempGitSandbox {
        root: PathBuf,
    }

    impl TempGitSandbox {
        fn new(name: &str) -> Self {
            let unique = format!(
                "ubs_git_test_{name}_{}_{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            );
            let root = std::env::temp_dir().join(unique);
            fs::create_dir_all(&root).unwrap();
            Self { root }
        }
    }

    impl Drop for TempGitSandbox {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    fn git_ok(dir: &Path, args: &[&str]) -> String {
        let out = git_cmd(dir)
            .env("GIT_AUTHOR_NAME", "Tester")
            .env("GIT_AUTHOR_EMAIL", "tester@example.com")
            .env("GIT_COMMITTER_NAME", "Tester")
            .env("GIT_COMMITTER_EMAIL", "tester@example.com")
            .args(args)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "git {:?} failed: {}",
            args,
            String::from_utf8_lossy(&out.stderr)
        );
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }

    fn setup_remote_and_clones(name: &str) -> (TempGitSandbox, PathBuf, PathBuf) {
        let sb = TempGitSandbox::new(name);
        let remote = sb.root.join("remote.git");
        let work_a = sb.root.join("work_a");
        let work_b = sb.root.join("work_b");
        fs::create_dir_all(&remote).unwrap();

        git_ok(&remote, &["init", "--bare", "-b", "develop"]);
        git_ok(
            &sb.root,
            &["clone", &remote.to_string_lossy(), &work_a.to_string_lossy()],
        );
        fs::write(work_a.join("file.txt"), "base\n").unwrap();
        git_ok(&work_a, &["add", "."]);
        git_ok(&work_a, &["commit", "-m", "initial on develop"]);
        git_ok(&work_a, &["push", "-u", "origin", "develop"]);

        git_ok(&work_a, &["checkout", "-b", "Test"]);
        fs::write(work_a.join("test.txt"), "v1\n").unwrap();
        git_ok(&work_a, &["add", "."]);
        git_ok(&work_a, &["commit", "-m", "test v1"]);
        git_ok(&work_a, &["push", "-u", "origin", "Test"]);

        git_ok(
            &sb.root,
            &["clone", &remote.to_string_lossy(), &work_b.to_string_lossy()],
        );
        git_ok(&work_b, &["checkout", "-t", "origin/Test"]);
        git_ok(&work_b, &["checkout", "develop"]);

        // Advance BOTH develop and Test on remote via work_a
        git_ok(&work_a, &["checkout", "develop"]);
        fs::write(work_a.join("dev.txt"), "dev2\n").unwrap();
        git_ok(&work_a, &["add", "."]);
        git_ok(&work_a, &["commit", "-m", "develop commit 2"]);
        git_ok(&work_a, &["push", "origin", "develop"]);

        git_ok(&work_a, &["checkout", "Test"]);
        fs::write(work_a.join("test.txt"), "v2\n").unwrap();
        git_ok(&work_a, &["add", "."]);
        git_ok(&work_a, &["commit", "-m", "test v2"]);
        fs::write(work_a.join("test.txt"), "v3\n").unwrap();
        git_ok(&work_a, &["add", "."]);
        git_ok(&work_a, &["commit", "-m", "test v3"]);
        git_ok(&work_a, &["push", "origin", "Test"]);

        (sb, work_a, work_b)
    }

    #[test]
    fn pull_branch_updates_only_target_branch_without_touching_develop() {
        let (_sb, work_a, work_b) = setup_remote_and_clones("isolated_pull");
        let dev_before = git_ok(&work_b, &["rev-parse", "refs/heads/develop"]);
        let remote_test_head = git_ok(&work_a, &["rev-parse", "refs/heads/Test"]);

        // User is on develop and pulls ONLY Test (without checkout)
        let res = pull_branch(&work_b, "Test", false, None).unwrap();
        assert_eq!(res.branch, "Test");
        assert!(res.updated);
        assert_eq!(res.commits_pulled, 2);
        assert_eq!(res.current_commit, remote_test_head);
        assert_eq!(res.status.current_branch.as_deref(), Some("develop"));

        // Local develop MUST remain untouched at dev_before
        let dev_after = git_ok(&work_b, &["rev-parse", "refs/heads/develop"]);
        assert_eq!(dev_after, dev_before);

        // Local Test is now at remote_test_head
        let local_test_after = git_ok(&work_b, &["rev-parse", "refs/heads/Test"]);
        assert_eq!(local_test_after, remote_test_head);

        // Second pull is a clean no-op
        let res2 = pull_branch(&work_b, "Test", false, None).unwrap();
        assert!(!res2.updated);
        assert_eq!(res2.commits_pulled, 0);
    }

    #[test]
    fn pull_branch_updates_checked_out_branch_and_reports_behind_count() {
        let (_sb, work_a, work_b) = setup_remote_and_clones("checked_out_pull");
        let dev_before = git_ok(&work_b, &["rev-parse", "refs/heads/develop"]);
        let remote_test_head = git_ok(&work_a, &["rev-parse", "refs/heads/Test"]);

        git_ok(&work_b, &["fetch", "origin", "Test"]);
        let fast = inspect_git_branches_fast(&work_b).unwrap();
        let test_info = fast
            .branches
            .iter()
            .find(|b| !b.is_remote && b.name == "Test")
            .unwrap();
        assert_eq!(test_info.behind, 2);
        assert_eq!(test_info.ahead, 0);
        assert!(test_info.has_remote);

        git_ok(&work_b, &["checkout", "Test"]);
        let res = pull_branch(&work_b, "origin/Test", false, None).unwrap();
        assert!(res.updated);
        assert_eq!(res.commits_pulled, 2);
        assert_eq!(res.current_commit, remote_test_head);
        assert_eq!(fs::read_to_string(work_b.join("test.txt")).unwrap().trim(), "v3");
        assert_eq!(
            git_ok(&work_b, &["rev-parse", "refs/heads/develop"]),
            dev_before
        );

        let updated_test = res
            .status
            .branches
            .iter()
            .find(|b| !b.is_remote && b.name == "Test")
            .unwrap();
        assert_eq!(updated_test.behind, 0);
    }

    #[test]
    fn pull_branch_rejects_diverged_branch_cleanly() {
        let (_sb, _work_a, work_b) = setup_remote_and_clones("diverged_pull");
        git_ok(&work_b, &["checkout", "Test"]);
        fs::write(work_b.join("local_only.txt"), "local\n").unwrap();
        git_ok(&work_b, &["add", "."]);
        git_ok(&work_b, &["commit", "-m", "local diverging commit"]);
        git_ok(&work_b, &["checkout", "develop"]);

        let err = pull_branch(&work_b, "Test", false, None).unwrap_err();
        assert!(err.contains("divergiu"), "unexpected error: {err}");
    }
}

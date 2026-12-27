//! Temporary Git repositories shared by the tests that run the real `git`.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

pub(crate) struct TempGitSandbox {
    pub(crate) root: PathBuf,
}

impl TempGitSandbox {
    pub(crate) fn new(name: &str) -> Self {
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

pub(crate) fn git_ok(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .arg("-C")
        .arg(dir)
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

/// Git refuses to clone submodules from a local path unless the whole process opts in.
pub(crate) fn allow_submodules_from_disk() {
    std::env::set_var("GIT_ALLOW_PROTOCOL", "file:http:https:ssh");
}

pub(crate) fn setup_remote_and_clones(name: &str) -> (TempGitSandbox, PathBuf, PathBuf) {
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

pub(crate) fn setup_superproject_with_submodule(name: &str) -> (TempGitSandbox, PathBuf, PathBuf, PathBuf, String, String) {
    let sb = TempGitSandbox::new(name);
    let sub_remote = sb.root.join("sub_remote.git");
    let sub_work = sb.root.join("sub_work");
    let super_remote = sb.root.join("super_remote.git");
    let super_a = sb.root.join("super_a");
    let super_b = sb.root.join("super_b");
    fs::create_dir_all(&sub_remote).unwrap();
    fs::create_dir_all(&super_remote).unwrap();

    git_ok(&sub_remote, &["init", "--bare", "-b", "main"]);
    git_ok(
        &sb.root,
        &["clone", &sub_remote.to_string_lossy(), &sub_work.to_string_lossy()],
    );
    fs::write(sub_work.join("plugin.txt"), "v1\n").unwrap();
    git_ok(&sub_work, &["add", "."]);
    git_ok(&sub_work, &["commit", "-m", "plugin v1"]);
    git_ok(&sub_work, &["push", "-u", "origin", "main"]);
    let sub_sha_v1 = git_ok(&sub_work, &["rev-parse", "HEAD"]);

    fs::write(sub_work.join("plugin.txt"), "v2\n").unwrap();
    fs::write(sub_work.join("extra.txt"), "from v2\n").unwrap();
    git_ok(&sub_work, &["add", "."]);
    git_ok(&sub_work, &["commit", "-m", "plugin v2"]);
    git_ok(&sub_work, &["push", "origin", "main"]);
    let sub_sha_v2 = git_ok(&sub_work, &["rev-parse", "HEAD"]);

    git_ok(&super_remote, &["init", "--bare", "-b", "develop"]);
    git_ok(
        &sb.root,
        &["clone", &super_remote.to_string_lossy(), &super_a.to_string_lossy()],
    );
    git_ok(
        &super_a,
        &[
            "-c",
            "protocol.file.allow=always",
            "submodule",
            "add",
            &sub_remote.to_string_lossy(),
            "Plugins/MyPlugin",
        ],
    );
    git_ok(&super_a.join("Plugins/MyPlugin"), &["checkout", &sub_sha_v1]);
    git_ok(&super_a, &["add", "."]);
    git_ok(&super_a, &["commit", "-m", "add submodule at v1"]);
    git_ok(&super_a, &["push", "-u", "origin", "develop"]);

    git_ok(&super_a, &["checkout", "-b", "feature"]);
    git_ok(&super_a.join("Plugins/MyPlugin"), &["checkout", &sub_sha_v2]);
    git_ok(&super_a, &["add", "Plugins/MyPlugin"]);
    git_ok(&super_a, &["commit", "-m", "bump submodule to v2 on feature"]);
    git_ok(&super_a, &["push", "-u", "origin", "feature"]);

    git_ok(&super_a, &["checkout", "develop"]);

    git_ok(
        &sb.root,
        &[
            "-c",
            "protocol.file.allow=always",
            "clone",
            "--recurse-submodules",
            &super_remote.to_string_lossy(),
            &super_b.to_string_lossy(),
        ],
    );
    git_ok(&super_b, &["checkout", "-t", "origin/feature"]);
    git_ok(&super_b, &["checkout", "develop"]);
    git_ok(
        &super_b,
        &[
            "-c",
            "protocol.file.allow=always",
            "submodule",
            "update",
            "--init",
            "--recursive",
        ],
    );

    (sb, super_a, super_b, sub_remote, sub_sha_v1, sub_sha_v2)
}

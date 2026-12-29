use super::*;
use crate::models::{default_tag_pattern, GitDirtyPolicy};
use crate::test_repos::{
    allow_submodules_from_disk, git_ok, setup_remote_and_clones, setup_superproject_with_submodule,
    TempGitSandbox,
};
use std::fs;
use std::process::Command;
use std::time::{Duration, Instant};

const PROJECT: &str = "Game.uproject";

#[derive(Default)]
struct TestObserver {
    lines: Vec<String>,
    cancelled: bool,
    cancel_at: Option<Instant>,
}

impl SyncObserver for TestObserver {
    fn log(&mut self, _level: &str, message: &str) {
        self.lines.push(message.to_string());
    }

    fn is_cancelled(&self) -> bool {
        self.cancelled || self.cancel_at.is_some_and(|moment| Instant::now() >= moment)
    }
}

impl TestObserver {
    fn said(&self, text: &str) -> bool {
        self.lines.iter().any(|line| line.contains(text))
    }
}

/// Git for Windows checks text files out with CRLF.
fn read_text(path: impl AsRef<Path>) -> String {
    fs::read_to_string(path).unwrap().replace("\r\n", "\n")
}

fn config_for(branch: &str, auto_pull: bool) -> GitProfileConfig {
    GitProfileConfig {
        enabled_in_pipeline: true,
        sync_mode: GitSyncMode::Automatic,
        worktree_path: String::new(),
        keep_build_copy: false,
        follow_checkout: false,
        target_mode: GitTargetMode::Branch,
        target_branch: branch.to_string(),
        target_commit: None,
        auto_pull,
        dirty_policy: GitDirtyPolicy::Abort,
        restore_branch_after_build: false,
        lfs_pull: false,
        tag_on_success: false,
        tag_pattern: default_tag_pattern(),
        push_tag: false,
    }
}

struct Scenario {
    sandbox: TempGitSandbox,
    /// Clone of a teammate, ahead of `mine` on the remote.
    teammate: PathBuf,
    mine: PathBuf,
}

impl Scenario {
    fn new(name: &str) -> Self {
        let (sandbox, teammate, mine) = setup_remote_and_clones(name);
        for branch in ["develop", "Test"] {
            git_ok(&mine, &["checkout", branch]);
            fs::write(mine.join(PROJECT), "{}").unwrap();
        }
        git_ok(&mine, &["checkout", "develop"]);
        // Every branch needs the project file, so it is committed on both sides of each one.
        for branch in ["Test", "develop"] {
            git_ok(&teammate, &["checkout", branch]);
            fs::write(teammate.join(PROJECT), "{}").unwrap();
            git_ok(&teammate, &["add", "."]);
            git_ok(&teammate, &["commit", "-m", "add project"]);
            git_ok(&teammate, &["push", "origin", branch]);
        }
        fs::remove_file(mine.join(PROJECT)).unwrap();
        for branch in ["Test", "develop"] {
            git_ok(&mine, &["checkout", branch]);
            git_ok(&mine, &["pull", "--ff-only", "origin", branch]);
        }
        Self { sandbox, teammate, mine }
    }

    fn location(&self) -> BuildCopyLocation {
        BuildCopyLocation::resolve("", &self.sandbox.root.join("copies").to_string_lossy(), "Game", "0123456789ab")
    }

    fn sync(
        &self,
        config: &GitProfileConfig,
        pinned_commit: Option<&str>,
        observer: &mut TestObserver,
    ) -> Result<SyncedWorkspace, String> {
        sync_repository_for_build(
            &BuildSourceRequest {
                uproject_path: &self.mine.join(PROJECT),
                config,
                build_copy: self.location(),
                pat: None,
                pinned_commit,
            },
            observer,
        )
    }

    fn push_from_teammate(&self, branch: &str, file: &str, content: &str) -> String {
        git_ok(&self.teammate, &["checkout", branch]);
        fs::write(self.teammate.join(file), content).unwrap();
        git_ok(&self.teammate, &["add", "."]);
        git_ok(&self.teammate, &["commit", "-m", &format!("change {file}")]);
        git_ok(&self.teammate, &["push", "origin", branch]);
        git_ok(&self.teammate, &["rev-parse", "HEAD"])
    }

    fn commit_locally(&self, branch: &str, file: &str) -> String {
        let open = git_ok(&self.mine, &["branch", "--show-current"]);
        git_ok(&self.mine, &["checkout", branch]);
        fs::write(self.mine.join(file), "mine\n").unwrap();
        git_ok(&self.mine, &["add", file]);
        git_ok(&self.mine, &["commit", "-m", &format!("local {file}")]);
        let commit = git_ok(&self.mine, &["rev-parse", "HEAD"]);
        git_ok(&self.mine, &["checkout", &open]);
        commit
    }

    fn working_copy_state(&self) -> (String, String, String, String) {
        (
            git_ok(&self.mine, &["branch", "--show-current"]),
            git_ok(&self.mine, &["rev-parse", "HEAD"]),
            git_ok(&self.mine, &["status", "--porcelain"]),
            git_ok(&self.mine, &["stash", "list"]),
        )
    }
}

#[test]
fn another_branch_builds_apart_and_leaves_pending_work_alone() {
    let scenario = Scenario::new("apart");
    let newest = scenario.push_from_teammate("Test", "test.txt", "v9\n");
    fs::write(scenario.mine.join("file.txt"), "work in progress\n").unwrap();
    fs::write(scenario.mine.join("untracked.txt"), "new\n").unwrap();
    let before = scenario.working_copy_state();

    let mut observer = TestObserver::default();
    let ws = scenario.sync(&config_for("Test", true), None, &mut observer).unwrap();

    assert_eq!(ws.commit_hash, newest);
    assert_eq!(ws.branch_label, "Test");
    assert_eq!(ws.active_project_dir, scenario.location().path);
    assert_eq!(read_text(ws.active_project_dir.join("test.txt")), "v9\n");
    assert!(!ws.active_project_dir.join("untracked.txt").exists());
    assert_eq!(scenario.working_copy_state(), before);
    assert_eq!(read_text(scenario.mine.join("file.txt")), "work in progress\n");
}

#[test]
fn build_copy_is_reused_and_keeps_ignored_folders() {
    let scenario = Scenario::new("reuse");
    scenario.push_from_teammate("Test", ".gitignore", "Intermediate/\n");
    let mut observer = TestObserver::default();
    let first = scenario.sync(&config_for("Test", true), None, &mut observer).unwrap();
    let copy = first.active_project_dir;
    fs::create_dir_all(copy.join("Intermediate")).unwrap();
    fs::write(copy.join("Intermediate/cache.bin"), "warm").unwrap();
    fs::write(copy.join("test.txt"), "changed by the build\n").unwrap();
    fs::write(copy.join("leftover.txt"), "generated\n").unwrap();
    let git_dir = git_ok(&copy, &["rev-parse", "--git-dir"]);
    fs::write(Path::new(&git_dir).join("index.lock"), "").unwrap();

    let newest = scenario.push_from_teammate("Test", "test.txt", "v10\n");
    let second = scenario.sync(&config_for("Test", true), None, &mut observer).unwrap();

    assert_eq!(second.active_project_dir, copy);
    assert_eq!(second.commit_hash, newest);
    assert_eq!(read_text(copy.join("test.txt")), "v10\n");
    assert_eq!(read_text(copy.join("Intermediate/cache.bin")), "warm");
    assert!(!copy.join("leftover.txt").exists());
}

#[test]
fn open_branch_builds_in_place_with_pending_work() {
    let scenario = Scenario::new("in_place");
    fs::write(scenario.mine.join("file.txt"), "work in progress\n").unwrap();
    let newest = scenario.push_from_teammate("develop", "dev.txt", "dev9\n");

    let mut observer = TestObserver::default();
    let ws = scenario.sync(&config_for("develop", true), None, &mut observer).unwrap();

    assert_eq!(ws.active_uproject_path, scenario.mine.join(PROJECT));
    assert_eq!(ws.commit_hash, newest);
    assert_eq!(read_text(scenario.mine.join("file.txt")), "work in progress\n");
    assert_eq!(read_text(scenario.mine.join("dev.txt")), "dev9\n");
    assert!(observer.said("1 arquivo(s) ainda não commitado(s)"));
    assert!(!scenario.location().path.exists());
}

#[test]
fn update_that_would_overwrite_pending_work_stops_before_touching_it() {
    let scenario = Scenario::new("overlap");
    fs::write(scenario.mine.join("dev.txt"), "my unsaved idea\n").unwrap();
    scenario.push_from_teammate("develop", "dev.txt", "theirs\n");
    let before = scenario.working_copy_state();

    let err = scenario.sync(&config_for("develop", true), None, &mut TestObserver::default()).err().unwrap();

    assert!(err.contains("dev.txt"), "{err}");
    assert_eq!(scenario.working_copy_state(), before);
    assert_eq!(read_text(scenario.mine.join("dev.txt")), "my unsaved idea\n");
}

#[test]
fn without_update_nothing_is_fetched() {
    let scenario = Scenario::new("offline");
    let known = git_ok(&scenario.mine, &["rev-parse", "Test"]);
    scenario.push_from_teammate("Test", "test.txt", "v9\n");
    git_ok(&scenario.mine, &["remote", "set-url", "origin", "/nowhere/remote.git"]);

    let mut observer = TestObserver::default();
    let ws = scenario.sync(&config_for("Test", false), None, &mut observer).unwrap();
    assert_eq!(ws.commit_hash, known);

    let err = scenario.sync(&config_for("Test", true), None, &mut observer).err().unwrap();
    assert!(err.contains("desligue o pull"), "{err}");
}

#[test]
fn unpushed_commits_are_built_and_diverged_branches_are_refused() {
    let scenario = Scenario::new("ahead");
    let mine = scenario.commit_locally("Test", "local.txt");
    let mut observer = TestObserver::default();
    let ws = scenario.sync(&config_for("Test", true), None, &mut observer).unwrap();
    assert_eq!(ws.commit_hash, mine);
    assert!(observer.said("ainda não enviados"));

    scenario.push_from_teammate("Test", "theirs.txt", "x\n");
    let err = scenario.sync(&config_for("Test", true), None, &mut observer).err().unwrap();
    assert!(err.contains("Junte as duas"), "{err}");

    let ws = scenario.sync(&config_for("Test", false), None, &mut observer).unwrap();
    assert_eq!(ws.commit_hash, mine);
}

#[test]
fn branch_that_only_exists_here_or_only_there_builds() {
    let scenario = Scenario::new("one_side");
    git_ok(&scenario.mine, &["branch", "only-here", "Test"]);
    git_ok(&scenario.teammate, &["checkout", "-b", "feature/only-there"]);
    let there = scenario.push_from_teammate("feature/only-there", "there.txt", "x\n");
    let mut observer = TestObserver::default();

    let ws = scenario.sync(&config_for("only-here", true), None, &mut observer).unwrap();
    assert_eq!(ws.branch_label, "only-here");

    let ws = scenario.sync(&config_for("origin/feature/only-there", true), None, &mut observer).unwrap();
    assert_eq!(ws.commit_hash, there);
    assert_eq!(ws.branch_label, "feature/only-there");
    assert!(git_ok(&scenario.mine, &["branch", "--list", "feature/only-there"]).is_empty());

    let err = scenario.sync(&config_for("missing", true), None, &mut observer).err().unwrap();
    assert!(err.contains("não existe mais"), "{err}");
}

#[test]
fn following_the_checkout_builds_whatever_is_open() {
    let scenario = Scenario::new("follow");
    let mut config = config_for("develop", false);
    config.follow_checkout = true;
    git_ok(&scenario.mine, &["checkout", "Test"]);

    let ws = scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    assert_eq!(ws.branch_label, "Test");
    assert_eq!(ws.active_project_dir, scenario.mine);

    config.sync_mode = GitSyncMode::IsolatedWorktree;
    let ws = scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    assert_eq!(ws.branch_label, "Test");
    assert_eq!(ws.active_project_dir, scenario.location().path);
}

#[test]
fn pinned_commit_ignores_newer_pushes_and_keeps_the_branch_name() {
    let scenario = Scenario::new("pinned");
    let config = config_for("Test", true);
    let first = scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    scenario.push_from_teammate("Test", "test.txt", "v9\n");

    let second = scenario.sync(&config, Some(&first.commit_hash), &mut TestObserver::default()).unwrap();
    assert_eq!(second.commit_hash, first.commit_hash);
    assert_eq!(second.branch_label, "Test");

    // The open branch moved on during the first build, so its commit is built apart.
    let open = config_for("develop", false);
    let first = scenario.sync(&open, None, &mut TestObserver::default()).unwrap();
    assert_eq!(first.active_project_dir, scenario.mine);
    scenario.commit_locally("develop", "later.txt");
    let second = scenario.sync(&open, Some(&first.commit_hash), &mut TestObserver::default()).unwrap();
    assert_eq!(second.commit_hash, first.commit_hash);
    assert_eq!(second.active_project_dir, scenario.location().path);
}

#[test]
fn a_specific_commit_builds_apart_unless_it_is_open_and_clean() {
    let scenario = Scenario::new("commit");
    let mut config = config_for("", false);
    config.target_mode = GitTargetMode::Commit;
    config.target_commit = Some(git_ok(&scenario.mine, &["rev-parse", "HEAD"]));

    let ws = scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    assert_eq!(ws.active_project_dir, scenario.mine);

    fs::write(scenario.mine.join("file.txt"), "dirty\n").unwrap();
    let ws = scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    assert_eq!(ws.active_project_dir, scenario.location().path);
    assert_eq!(read_text(ws.active_project_dir.join("file.txt")), "base\n");
}

#[test]
fn cancelled_run_leaves_a_copy_the_next_one_recovers() {
    let scenario = Scenario::new("cancel");
    let before = scenario.working_copy_state();
    let mut cancelled = TestObserver { cancelled: true, ..TestObserver::default() };
    let err = scenario.sync(&config_for("Test", false), None, &mut cancelled).err().unwrap();
    assert!(err.contains("cancelada"), "{err}");
    assert_eq!(scenario.working_copy_state(), before);

    let ws = scenario.sync(&config_for("Test", false), None, &mut TestObserver::default()).unwrap();
    assert!(ws.active_uproject_path.is_file());
}

#[test]
fn cancelling_during_the_checkout_stops_git_and_the_next_run_finishes_it() {
    let scenario = Scenario::new("source_cancel_midway");
    git_ok(&scenario.mine, &["config", "filter.slow.smudge", "sleep 4; cat"]);
    scenario.push_from_teammate("Test", ".gitattributes", "*.slow filter=slow\n");
    scenario.push_from_teammate("Test", "level.slow", "level\n");
    let started = Instant::now();
    let mut observer = TestObserver { cancel_at: Some(started + Duration::from_millis(1500)), ..Default::default() };

    let Err(err) = scenario.sync(&config_for("Test", true), None, &mut observer) else {
        panic!("the cancelled run went on");
    };
    assert_eq!(err, process::CANCELLED);
    assert!(started.elapsed() < Duration::from_millis(4000));

    git_ok(&scenario.mine, &["config", "filter.slow.smudge", "cat"]);
    let workspace = scenario.sync(&config_for("Test", true), None, &mut TestObserver::default()).unwrap();
    assert_eq!(read_text(workspace.active_project_dir.join("level.slow")), "level\n");
    assert!(git_ok(&workspace.active_project_dir, &["status", "--porcelain"]).is_empty());
}

fn has_git_lfs() -> bool {
    Command::new("git").args(["lfs", "version"]).output().is_ok_and(|out| out.status.success())
}

/// `mine` never opened the branch with the asset, so its content is still only on the remote.
fn scenario_with_lfs(name: &str) -> Scenario {
    let scenario = Scenario::new(name);
    for clone in [&scenario.teammate, &scenario.mine] {
        git_ok(clone, &["lfs", "install", "--local"]);
    }
    scenario.push_from_teammate("Test", ".gitattributes", "*.uasset filter=lfs diff=lfs merge=lfs -text\n");
    scenario.push_from_teammate("Test", "My Hero.uasset", "asset v1");
    scenario
}

#[test]
fn build_copy_has_the_lfs_content_of_its_branch() {
    if !has_git_lfs() {
        return;
    }
    let scenario = scenario_with_lfs("source_lfs");
    let config = config_for("Test", true);

    let workspace = scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    let asset = workspace.active_project_dir.join("My Hero.uasset");
    assert_eq!(read_text(&asset), "asset v1");
    assert!(git_ok(&scenario.teammate, &["show", "Test:My Hero.uasset"]).starts_with("version https://git-lfs"));

    scenario.push_from_teammate("Test", "My Hero.uasset", "asset v2");
    scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    assert_eq!(read_text(&asset), "asset v2");
}

#[test]
fn lfs_files_a_build_replaces_are_copies_of_their_own() {
    if !has_git_lfs() {
        return;
    }
    let scenario = scenario_with_lfs("lfs_written");
    let asset = "Plugins/Sdk/Binaries/Sdk.uasset";
    fs::create_dir_all(scenario.teammate.join(asset).parent().unwrap()).unwrap();
    scenario.push_from_teammate("Test", asset, "built once");
    let config = config_for("Test", true);

    let workspace = scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    let built = workspace.active_project_dir.join(asset);
    assert_eq!(read_text(&built), "built once");
    fs::write(&built, "built again").unwrap();

    scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    assert_eq!(read_text(&built), "built once");
}

#[test]
fn lfs_files_take_no_space_and_cannot_change_the_repository() {
    if !has_git_lfs() {
        return;
    }
    let scenario = scenario_with_lfs("lfs_links");
    let mut observer = TestObserver::default();
    let workspace = scenario.sync(&config_for("Test", true), None, &mut observer).unwrap();
    let asset = workspace.active_project_dir.join("My Hero.uasset");
    assert!(observer.said("sem ocupar espaço de novo"), "{:?}", observer.lines);
    assert!(fs::metadata(&asset).unwrap().permissions().readonly());

    let whole_copy = crate::output_mgr::dir_size_bytes(&workspace.active_project_dir);
    assert_eq!(hard_links::own_size_bytes(&workspace.active_project_dir), whole_copy - "asset v1".len() as u64);

    // The branch opened by hand still gets the content from the same object.
    remove_build_copy(&scenario.mine, &scenario.location()).unwrap();
    git_ok(&scenario.mine, &["checkout", "Test"]);
    git_ok(&scenario.mine, &["merge", "--ff-only", "origin/Test"]);
    let opened = scenario.mine.join("My Hero.uasset");
    assert_eq!(read_text(&opened), "asset v1");
    fs::write(&opened, "edited by hand").unwrap();
    git_ok(&scenario.mine, &["checkout", "--", "My Hero.uasset"]);
    assert_eq!(read_text(&opened), "asset v1");
}

#[test]
fn projects_outside_git_build_as_they_are_unless_a_branch_was_chosen() {
    let sandbox = TempGitSandbox::new("source_no_repository");
    let follow = GitProfileConfig { follow_checkout: true, ..config_for("", true) };
    let default_branch = GitProfileConfig { target_mode: GitTargetMode::DefaultBranch, ..config_for("", true) };
    assert!(builds_without_repository(&follow, &sandbox.root));
    assert!(builds_without_repository(&default_branch, &sandbox.root));
    assert!(!builds_without_repository(&config_for("release", true), &sandbox.root));

    git_ok(&sandbox.root, &["init"]);
    assert!(!builds_without_repository(&follow, &sandbox.root));
}

#[test]
fn broken_copies_are_rebuilt_only_in_the_managed_folder() {
    let scenario = Scenario::new("broken");
    let config = config_for("Test", false);
    let copy = scenario.location().path;

    // Deleted by hand, still registered.
    scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    fs::remove_dir_all(&copy).unwrap();
    scenario.sync(&config, None, &mut TestObserver::default()).unwrap();

    // Points to a repository that is gone.
    fs::write(copy.join(".git"), "gitdir: /nowhere/.git/worktrees/x\n").unwrap();
    scenario.sync(&config, None, &mut TestObserver::default()).unwrap();
    assert!(copy.join(PROJECT).is_file());

    let personal = scenario.sandbox.root.join("personal");
    fs::create_dir_all(&personal).unwrap();
    fs::write(personal.join("thesis.docx"), "years of work").unwrap();
    let err = sync_repository_for_build(
        &BuildSourceRequest {
            uproject_path: &scenario.mine.join(PROJECT),
            config: &config,
            build_copy: BuildCopyLocation::resolve(&personal.to_string_lossy(), "", "Game", "id"),
            pat: None,
            pinned_commit: None,
        },
        &mut TestObserver::default(),
    )
    .err()
    .unwrap();
    assert!(err.contains("Escolha uma pasta vazia"), "{err}");
    assert!(personal.join("thesis.docx").is_file());
}

#[test]
fn a_chosen_folder_is_only_overwritten_when_nobody_works_in_it() {
    let scenario = Scenario::new("by_hand");
    let config = config_for("Test", false);
    let folder = scenario.sandbox.root.join("chosen");
    let location = || BuildCopyLocation::resolve(&folder.to_string_lossy(), "", "Game", "id");
    let build = || {
        sync_repository_for_build(
            &BuildSourceRequest {
                uproject_path: &scenario.mine.join(PROJECT),
                config: &config,
                build_copy: location(),
                pat: None,
                pinned_commit: None,
            },
            &mut TestObserver::default(),
        )
        .map(|_| ())
    };
    let folder_arg = folder.to_string_lossy().to_string();

    // Made by hand on a branch, then detached with work in progress.
    git_ok(&scenario.mine, &["worktree", "add", "-b", "mine", &folder_arg, "Test"]);
    assert!(build().unwrap_err().contains("Escolha uma pasta vazia"));
    git_ok(&folder, &["checkout", "--detach"]);
    fs::write(folder.join(PROJECT), "work in progress").unwrap();
    assert!(build().unwrap_err().contains("Escolha uma pasta vazia"));
    assert!(remove_build_copy(&scenario.mine, &location()).is_err());
    assert_eq!(read_text(folder.join(PROJECT)), "work in progress");

    // Made by the app, with what the last build left behind.
    git_ok(&scenario.mine, &["worktree", "remove", "--force", &folder_arg]);
    build().unwrap();
    fs::write(folder.join(PROJECT), "written by a build").unwrap();
    build().unwrap();
    assert_eq!(read_text(folder.join(PROJECT)), "{}");
    remove_build_copy(&scenario.mine, &location()).unwrap();
    assert!(!folder.exists());
}

#[test]
fn build_copy_is_measured_and_removed_on_demand() {
    let scenario = Scenario::new("remove");
    let location = scenario.location();
    assert!(!inspect_build_copy(&location).exists);

    scenario.sync(&config_for("Test", false), None, &mut TestObserver::default()).unwrap();
    let status = inspect_build_copy(&location);
    assert!(status.exists && status.size_bytes > 0);
    remove_build_copy(&scenario.mine, &location).unwrap();
    assert!(!location.path.exists());
    assert_eq!(git_ok(&scenario.mine, &["worktree", "list"]).lines().count(), 1);
    assert!(remove_build_copy(&scenario.mine, &location).is_ok());

    let foreign = BuildCopyLocation::resolve(&scenario.teammate.to_string_lossy(), "", "Game", "id");
    assert!(remove_build_copy(&scenario.mine, &foreign).is_err());
    assert!(scenario.teammate.is_dir());
}

#[test]
fn copy_folder_has_a_short_name_unless_an_older_one_exists() {
    let sandbox = TempGitSandbox::new("location");
    let root = sandbox.root.to_string_lossy().to_string();
    let id = "7f9c1b52-aaaa-bbbb-cccc-1234567890ab";
    assert_eq!(BuildCopyLocation::resolve("", &root, "EggSmash", id).path, sandbox.root.join("EggSmash-7f9c1b52"));
    fs::create_dir_all(sandbox.root.join(id)).unwrap();
    assert_eq!(BuildCopyLocation::resolve("", &root, "EggSmash", id).path, sandbox.root.join(id));
}

#[test]
fn untouched_default_root_moves_to_the_drive_of_the_project() {
    let default_root = r"C:\Users\dev\UnrealSteamWorktrees";
    let on_drive = |root: &str, project: &str| build_copy::root_on_project_drive(root, default_root, project);

    assert_eq!(on_drive(default_root, r"g:\Games\Egg\Egg.uproject").as_deref(), Some(r"G:\UnrealSteamWorktrees"));
    assert_eq!(on_drive(default_root, r"C:\Games\Egg\Egg.uproject"), None);
    assert_eq!(on_drive(default_root, r"\\server\Games\Egg.uproject"), None);
    assert_eq!(on_drive(r"D:\Worktrees", r"G:\Games\Egg\Egg.uproject"), None);
}

#[test]
fn build_copy_gets_the_submodules_of_its_branch() {
    let (sandbox, _super_a, super_b, _sub_remote, sub_v1, sub_v2) = setup_superproject_with_submodule("copy_submodules");
    allow_submodules_from_disk();
    fs::write(super_b.join(PROJECT), "{}").unwrap();
    git_ok(&super_b, &["checkout", "feature"]);
    git_ok(&super_b, &["add", PROJECT]);
    git_ok(&super_b, &["commit", "-m", "add project"]);
    git_ok(&super_b, &["checkout", "develop"]);
    fs::write(super_b.join(PROJECT), "{}").unwrap();
    fs::write(super_b.join("Plugins/MyPlugin/plugin.txt"), "work in progress\n").unwrap();

    let location = BuildCopyLocation::resolve("", &sandbox.root.join("copies").to_string_lossy(), "Game", "0123456789ab");
    // Everything comes from the clone on this PC.
    fs::remove_dir_all(sandbox.root.join("sub_remote.git")).unwrap();
    let mut observer = TestObserver::default();
    let ws = sync_repository_for_build(
        &BuildSourceRequest {
            uproject_path: &super_b.join(PROJECT),
            config: &config_for("feature", false),
            build_copy: location.clone(),
            pat: None,
            pinned_commit: None,
        },
        &mut observer,
    )
    .unwrap();

    let copy_submodule = ws.active_project_dir.join("Plugins/MyPlugin");
    assert_eq!(git_ok(&copy_submodule, &["rev-parse", "HEAD"]), sub_v2, "{:?}", observer.lines);
    assert_eq!(git_ok(&super_b.join("Plugins/MyPlugin"), &["rev-parse", "HEAD"]), sub_v1);
    assert_eq!(
        read_text(super_b.join("Plugins/MyPlugin/plugin.txt")),
        "work in progress\n"
    );
    remove_build_copy(&super_b, &location).unwrap();
    assert!(!location.path.exists());
    assert_eq!(git_ok(&super_b.join("Plugins/MyPlugin"), &["worktree", "list"]).lines().count(), 1);
    assert_eq!(git_ok(&super_b.join("Plugins/MyPlugin"), &["rev-parse", "HEAD"]), sub_v1);
}

#[test]
fn a_submodule_without_a_folder_in_the_open_branch_still_comes_from_this_pc() {
    let (sandbox, _super_a, super_b, _sub_remote, _sub_v1, sub_v2) = setup_superproject_with_submodule("copy_no_folder");
    allow_submodules_from_disk();
    git_ok(&super_b, &["checkout", "feature"]);
    fs::write(super_b.join(PROJECT), "{}").unwrap();
    git_ok(&super_b, &["add", PROJECT]);
    git_ok(&super_b, &["commit", "-m", "add project"]);
    git_ok(&super_b, &["checkout", "develop"]);
    fs::write(super_b.join(PROJECT), "{}").unwrap();
    fs::remove_dir_all(super_b.join("Plugins")).unwrap();
    fs::remove_dir_all(sandbox.root.join("sub_remote.git")).unwrap();
    let config = config_for("feature", false);
    let location = BuildCopyLocation::resolve("", &sandbox.root.join("copies").to_string_lossy(), "Game", "0123456789ab");

    for _ in 0..2 {
        let request = BuildSourceRequest {
            uproject_path: &super_b.join(PROJECT),
            config: &config,
            build_copy: location.clone(),
            pat: None,
            pinned_commit: None,
        };
        let ws = sync_repository_for_build(&request, &mut TestObserver::default()).unwrap();
        assert_eq!(git_ok(&ws.active_project_dir.join("Plugins/MyPlugin"), &["rev-parse", "HEAD"]), sub_v2);
    }
    release_build_copy(&super_b, &location, 1).unwrap();
    assert!(!location.path.exists());
    assert!(fs::read_dir(super_b.join(".git/modules/Plugins/MyPlugin/worktrees")).map_or(true, |mut left| left.next().is_none()));
}

#[test]
fn submodules_inside_submodules_come_with_their_lfs_files() {
    if !has_git_lfs() {
        return;
    }
    let (sandbox, _super_a, super_b, _sub_remote, _sub_v1, _sub_v2) = setup_superproject_with_submodule("copy_nested");
    allow_submodules_from_disk();
    let plugin = super_b.join("Plugins/MyPlugin");
    git_ok(&super_b, &["checkout", "-b", "nested"]);
    git_ok(&plugin, &["-c", "protocol.file.allow=always", "submodule", "add", &sandbox.root.join("sub_remote.git").to_string_lossy(), "Shared Code"]);
    let shared = plugin.join("Shared Code");
    git_ok(&shared, &["lfs", "install", "--local"]);
    fs::write(shared.join(".gitattributes"), "*.uasset filter=lfs diff=lfs merge=lfs -text\n").unwrap();
    fs::write(shared.join("Shared.uasset"), "shared asset").unwrap();
    for (dir, message) in [(&shared, "asset"), (&plugin, "nested"), (&super_b, "plugin with a submodule")] {
        fs::write(super_b.join(PROJECT), "{}").unwrap();
        git_ok(dir, &["add", "."]);
        git_ok(dir, &["commit", "-m", message]);
    }
    git_ok(&super_b, &["checkout", "develop"]);
    fs::write(super_b.join(PROJECT), "{}").unwrap();

    let location = BuildCopyLocation::resolve("", &sandbox.root.join("copies").to_string_lossy(), "Game", "0123456789ab");
    let ws = sync_repository_for_build(
        &BuildSourceRequest {
            uproject_path: &super_b.join(PROJECT),
            config: &config_for("nested", false),
            build_copy: location.clone(),
            pat: None,
            pinned_commit: None,
        },
        &mut TestObserver::default(),
    )
    .unwrap();
    let nested = ws.active_project_dir.join("Plugins/MyPlugin/Shared Code");
    assert_eq!(read_text(nested.join("Shared.uasset")), "shared asset");

    remove_build_copy(&super_b, &location).unwrap();
    let nested_clone = super_b.join(".git/modules/Plugins/MyPlugin/modules/Shared Code");
    assert_eq!(git_ok(&nested_clone, &["worktree", "list"]).lines().count(), 1);
}

#[test]
fn a_submodule_missing_on_this_pc_is_downloaded_for_the_build() {
    let (sandbox, _super_a, super_b, _sub_remote, _sub_v1, sub_v2) = setup_superproject_with_submodule("copy_new_submodule");
    allow_submodules_from_disk();
    git_ok(&super_b, &["checkout", "feature"]);
    fs::write(super_b.join(PROJECT), "{}").unwrap();
    git_ok(&super_b, &["add", PROJECT]);
    git_ok(&super_b, &["commit", "-m", "add project"]);
    git_ok(&super_b, &["checkout", "develop"]);
    fs::write(super_b.join(PROJECT), "{}").unwrap();
    git_ok(&super_b, &["submodule", "deinit", "--force", "--all"]);
    fs::remove_dir_all(super_b.join(".git/modules")).unwrap();

    let ws = sync_repository_for_build(
        &BuildSourceRequest {
            uproject_path: &super_b.join(PROJECT),
            config: &config_for("feature", false),
            build_copy: BuildCopyLocation::resolve("", &sandbox.root.join("copies").to_string_lossy(), "Game", "0123456789ab"),
            pat: None,
            pinned_commit: None,
        },
        &mut TestObserver::default(),
    )
    .unwrap();
    assert_eq!(git_ok(&ws.active_project_dir.join("Plugins/MyPlugin"), &["rev-parse", "HEAD"]), sub_v2);
}

/// Copies as versions before the temporary ones left them: detached and without a word about their end.
fn old_copy(scenario: &Scenario, name: &str) -> PathBuf {
    let path = scenario.sandbox.root.join("copies").join(name);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    git_ok(&scenario.mine, &["worktree", "add", "--detach", &path.to_string_lossy(), "Test"]);
    path
}

#[test]
fn leftover_copies_go_away_unless_someone_worked_in_them() {
    let scenario = Scenario::new("leftovers");
    let root = scenario.sandbox.root.join("copies");
    let untouched = old_copy(&scenario, "Game-0a1b2c3d");
    let from_v2 = old_copy(&scenario, "7f9c1b52-aaaa-bbbb-cccc-1234567890ab");
    let kept_by_profile = old_copy(&scenario, "Game-11111111");
    let edited = old_copy(&scenario, "Game-22222222");
    fs::write(edited.join(PROJECT), "work in progress").unwrap();
    let committed = old_copy(&scenario, "Game-33333333");
    fs::write(committed.join("level.txt"), "new level").unwrap();
    git_ok(&committed, &["add", "."]);
    git_ok(&committed, &["commit", "-m", "work on a detached head"]);
    let autosaved = old_copy(&scenario, "Game-44444444");
    fs::write(scenario.mine.join(".git/info/exclude"), "Saved/\n").unwrap();
    fs::create_dir_all(autosaved.join("Saved/Autosaves/Game")).unwrap();
    fs::write(autosaved.join("Saved/Autosaves/Game/Level_Auto1.umap"), "unsaved").unwrap();
    let built = old_copy(&scenario, "Game-55555555");
    git_ok(&built, &["reset", "--hard"]);
    fs::create_dir_all(built.join("Plugins/Shared/Binaries/Win64")).unwrap();
    fs::write(built.join("Plugins/Shared/Binaries/Win64/Shared.dll"), "built").unwrap();
    let someone_elses = old_copy(&scenario, "my-worktree");
    let half_deleted = root.join(format!("{}123", build_copy::DISCARDED_PREFIX));
    fs::create_dir_all(half_deleted.join("Content")).unwrap();

    let roots = [root.clone()];
    let in_use = [kept_by_profile.clone()];
    assert_eq!(clear_leftovers(&roots, &in_use, &|| false).removed, 0);
    assert!(untouched.is_dir());

    let cleared = clear_leftovers(&roots, &in_use, &|| true);
    assert_eq!(cleared.removed, 3);
    assert!(cleared.freed_bytes > 0);
    assert_eq!(cleared.kept_paths.len(), 3, "{:?}", cleared.kept_paths);
    for gone in [&untouched, &from_v2, &built, &half_deleted] {
        assert!(!gone.exists(), "{}", gone.display());
    }
    for there in [&kept_by_profile, &edited, &committed, &autosaved, &someone_elses] {
        assert!(there.join(".git").is_file(), "{}", there.display());
    }
    assert_eq!(git_ok(&scenario.mine, &["worktree", "list"]).lines().count(), 6);
}

#[test]
fn a_finished_build_takes_its_copy_away() {
    let scenario = Scenario::new("release");
    let location = scenario.location();
    let release = || release_build_copy(&scenario.mine, &location, 1).unwrap();

    scenario.sync(&config_for("Test", false), None, &mut TestObserver::default()).unwrap();
    release();
    assert!(!location.path.exists());
    assert_eq!(git_ok(&scenario.mine, &["worktree", "list"]).lines().count(), 1);

    let keeps = GitProfileConfig { keep_build_copy: true, ..config_for("Test", false) };
    scenario.sync(&keeps, None, &mut TestObserver::default()).unwrap();
    release();
    assert!(location.path.is_dir());

    // The project no longer keeps the copy, and nobody touched it.
    scenario.sync(&config_for("Test", false), None, &mut TestObserver::default()).unwrap();
    release();
    assert!(!location.path.exists());
}

#[test]
fn linked_files_do_not_look_like_work_of_someone() {
    if !has_git_lfs() {
        return;
    }
    let scenario = scenario_with_lfs("release_lfs");
    let written = "Binaries/Sdk.uasset";
    fs::create_dir_all(scenario.teammate.join("Binaries")).unwrap();
    scenario.push_from_teammate("Test", written, "built once");
    let location = scenario.location();
    let keeps = GitProfileConfig { keep_build_copy: true, ..config_for("Test", true) };
    for _ in 0..2 {
        scenario.sync(&keeps, None, &mut TestObserver::default()).unwrap();
        fs::write(location.path.join(written), "built again").unwrap();
    }

    let mut observer = TestObserver::default();
    scenario.sync(&config_for("Test", true), None, &mut observer).unwrap();
    assert!(!observer.said("foi guardada em"), "{:?}", observer.lines);
    release_build_copy(&scenario.mine, &location, 1).unwrap();
    assert!(!location.path.exists());
}

#[test]
fn work_found_in_the_copy_is_set_aside_before_a_build() {
    let scenario = Scenario::new("set_aside");
    let location = scenario.location();
    let name = location.path.file_name().unwrap().to_str().unwrap();
    for (round, saved_name) in [(1, format!("{name}-guardada")), (2, format!("{name}-guardada-2"))] {
        let copy = old_copy(&scenario, name);
        fs::write(copy.join(PROJECT), format!("work {round}")).unwrap();

        let mut observer = TestObserver::default();
        let config = GitProfileConfig { keep_build_copy: round == 2, ..config_for("Test", false) };
        let ws = scenario.sync(&config, None, &mut observer).unwrap();
        assert!(observer.said("foi guardada em"), "{:?}", observer.lines);
        assert_ne!(read_text(ws.active_project_dir.join(PROJECT)), format!("work {round}"));

        let saved = scenario.sandbox.root.join("copies").join(saved_name);
        assert_eq!(read_text(saved.join(PROJECT)), format!("work {round}"));
        assert!(git_ok(&saved, &["status", "--porcelain"]).contains(PROJECT));
        remove_build_copy(&scenario.mine, &location).unwrap();
        assert!(!location.path.exists() && saved.is_dir());
    }
}

#[test]
fn work_inside_a_submodule_keeps_the_copy() {
    let (sandbox, _super_a, super_b, _sub_remote, _sub_v1, _sub_v2) = setup_superproject_with_submodule("leftover_submodule");
    allow_submodules_from_disk();
    let copy = sandbox.root.join("copies/Game-0a1b2c3d");
    fs::create_dir_all(copy.parent().unwrap()).unwrap();
    git_ok(&super_b, &["worktree", "add", "--detach", &copy.to_string_lossy(), "develop"]);
    git_ok(&copy, &["-c", "protocol.file.allow=always", "submodule", "update", "--init"]);
    let roots = [sandbox.root.join("copies")];

    let plugin = copy.join("Plugins/MyPlugin");
    fs::write(plugin.join("plugin.txt"), "fix in progress").unwrap();
    assert_eq!(clear_leftovers(&roots, &[], &|| true).kept_paths.len(), 1);

    git_ok(&plugin, &["checkout", "--", "plugin.txt"]);
    fs::create_dir_all(plugin.join("Binaries")).unwrap();
    fs::write(plugin.join("Binaries/MyPlugin.dll"), "built").unwrap();
    assert_eq!(clear_leftovers(&roots, &[], &|| true).removed, 1);
}

#[test]
fn a_build_cut_short_leaves_nothing_for_long() {
    let scenario = Scenario::new("cut_short");
    let roots = [scenario.sandbox.root.join("copies")];
    let copy = scenario.location().path;
    scenario.sync(&config_for("Test", false), None, &mut TestObserver::default()).unwrap();
    fs::write(copy.join(PROJECT), "version written by the build").unwrap();
    assert_eq!(clear_leftovers(&roots, &[], &|| true).removed, 1);
    assert!(!copy.exists());

    // A copy that stays between builds is not disposable by itself.
    let keeps = GitProfileConfig { keep_build_copy: true, ..config_for("Test", false) };
    scenario.sync(&keeps, None, &mut TestObserver::default()).unwrap();
    fs::write(copy.join(PROJECT), "changed").unwrap();
    assert_eq!(clear_leftovers(&roots, &[], &|| true).kept_paths.len(), 1);
}

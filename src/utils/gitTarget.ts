import type {
  BuildProfile,
  GitBranchInfo,
  GitBranchesSnapshot,
  GitProfileConfig,
  GitRepoStatus,
} from "../types/models";
import { stripRemotePrefix } from "./format";

const SHORT_COMMIT_LENGTH = 7;

/** What is checked out and what the remote uses by default. */
export interface RepositoryHeads {
  openBranch: string | null;
  defaultBranch: string | null;
}

/** What the next build takes from the repository. */
export interface GitTarget {
  /** Branch name, or the short hash of a fixed commit. */
  name: string;
  isCommit: boolean;
  pullsFirst: boolean;
}

/** One branch of the project, wherever it is: on this PC, on the remote or both. */
export interface ProjectBranch {
  name: string;
  isOpen: boolean;
  isRemoteOnly: boolean;
  /** Commits on the remote that are not here yet, as of the last fetch. */
  behind: number;
  /** Commits here that were never pushed. */
  ahead: number;
  lastCommitDate: string;
}

/** Without the Git stage the project folder is built as it is, which is the open branch. */
export function followsOpenBranch(config: GitProfileConfig): boolean {
  return !config.enabledInPipeline || Boolean(config.followCheckout);
}

export function pullsBeforeBuild(config: GitProfileConfig): boolean {
  return config.enabledInPipeline && config.autoPull;
}

/** Mirrors `build_source::resolve_target`. */
export function resolveGitTarget(config: GitProfileConfig, heads: RepositoryHeads): GitTarget {
  const pullsFirst = pullsBeforeBuild(config);
  const openBranch = heads.openBranch ?? "HEAD";
  if (followsOpenBranch(config)) return { name: openBranch, isCommit: false, pullsFirst };

  const commit = config.targetCommit?.trim();
  if (config.targetMode === "commit" && commit) {
    return { name: commit.slice(0, SHORT_COMMIT_LENGTH), isCommit: true, pullsFirst: false };
  }
  const chosen =
    config.targetMode === "default_branch" ? "" : config.targetBranch.trim().replace(/^origin\//, "");
  return { name: chosen || heads.defaultBranch || openBranch, isCommit: false, pullsFirst };
}

/** Branch the project is on, even while one of its commits is pinned. */
export function resolveProjectBranch(config: GitProfileConfig, heads: RepositoryHeads): string {
  return resolveGitTarget({ ...config, targetCommit: null }, heads).name;
}

/** Whether a branch builds in the project folder, with whatever is not committed yet. */
export function buildsInPlace(config: GitProfileConfig, isOpen: boolean): boolean {
  return isOpen && config.syncMode !== "isolated_worktree";
}

/** Commit the next build uses, for previews. */
export function resolveTargetCommit(
  target: GitTarget,
  gitStatus: GitRepoStatus | null
): string {
  if (target.isCommit) return target.name;
  const branch = gitStatus?.branches.find(
    (b) => stripRemotePrefix(b.name, b.isRemote) === target.name
  );
  return branch?.lastCommitShort || gitStatus?.currentShortCommit || "HEAD";
}

function withGitConfig(profile: BuildProfile, change: Partial<GitProfileConfig>): BuildProfile {
  return { ...profile, gitConfig: { ...profile.gitConfig, ...change } };
}

export function withTargetBranch(profile: BuildProfile, branch: string): BuildProfile {
  return withGitConfig(profile, {
    enabledInPipeline: true,
    autoPull: pullsBeforeBuild(profile.gitConfig),
    followCheckout: false,
    targetMode: "branch",
    targetBranch: branch,
    targetCommit: null,
  });
}

/** Keeps the branch, so its commits stay listed and it comes back when the commit is released. */
export function withTargetCommit(
  profile: BuildProfile,
  branch: string,
  commit: string
): BuildProfile {
  return withGitConfig(withTargetBranch(profile, branch), {
    targetMode: "commit",
    targetCommit: commit,
  });
}

export function withOpenBranch(profile: BuildProfile): BuildProfile {
  return withGitConfig(profile, {
    enabledInPipeline: true,
    autoPull: pullsBeforeBuild(profile.gitConfig),
    followCheckout: true,
    targetCommit: null,
  });
}

export function withPull(profile: BuildProfile, pull: boolean): BuildProfile {
  const { gitConfig } = profile;
  // A project that skipped the Git stage keeps building the open branch once the pull turns it on.
  const followCheckout = followsOpenBranch(gitConfig);
  return withGitConfig(profile, {
    enabledInPipeline: true,
    followCheckout,
    autoPull: pull,
  });
}

/** Local branches and the ones only the remote has, most recent first and without repeats. */
export function listProjectBranches(snapshot: GitBranchesSnapshot): ProjectBranch[] {
  const byName = new Map<string, GitBranchInfo[]>();
  for (const branch of snapshot.branches) {
    const name = stripRemotePrefix(branch.name, branch.isRemote);
    byName.set(name, [...(byName.get(name) ?? []), branch]);
  }
  return [...byName].map(([name, copies]) => {
    const local = copies.find((branch) => !branch.isRemote);
    return {
      name,
      isOpen: name === snapshot.currentBranch,
      isRemoteOnly: !local,
      behind: local?.behind ?? 0,
      ahead: local?.ahead ?? 0,
      lastCommitDate: copies[0].lastCommitDate,
    };
  });
}

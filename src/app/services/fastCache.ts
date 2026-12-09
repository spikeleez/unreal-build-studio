import { api } from "../../api/tauri";
import type {
  GitBranchesSnapshot,
  GitRepoStatus,
  HubProjectQuickInfo,
  ProjectInspection,
  ProjectRepoConfigStatus,
} from "../../types/models";

function normKey(raw: string): string {
  return raw.trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

const branchSnapshotCache = new Map<string, GitBranchesSnapshot>();
const branchInflight = new Map<string, Promise<GitBranchesSnapshot | null>>();

const inspectionCache = new Map<string, ProjectInspection>();
const gitStatusCache = new Map<string, GitRepoStatus>();
const hubQuickCache = new Map<string, HubProjectQuickInfo>();
const repoConfigCache = new Map<string, ProjectRepoConfigStatus>();

export function getCachedBranches(dir: string): GitBranchesSnapshot | null {
  return branchSnapshotCache.get(normKey(dir)) ?? null;
}

export function setCachedBranches(dir: string, snap: GitBranchesSnapshot): void {
  branchSnapshotCache.set(normKey(dir), snap);
}

export function warmBranchesInBackground(dir: string): void {
  const key = normKey(dir);
  if (!key || branchSnapshotCache.has(key) || branchInflight.has(key)) return;
  const p = api
    .gitListBranchesFast(dir)
    .then((snap) => {
      branchSnapshotCache.set(key, snap);
      return snap;
    })
    .catch(() => null)
    .finally(() => {
      branchInflight.delete(key);
    });
  branchInflight.set(key, p);
}

export function invalidateBranchesCache(dir: string): void {
  branchSnapshotCache.delete(normKey(dir));
}

export function getCachedInspection(uprojectPath: string): ProjectInspection | null {
  return inspectionCache.get(normKey(uprojectPath)) ?? null;
}

export function setCachedInspection(uprojectPath: string, data: ProjectInspection): void {
  inspectionCache.set(normKey(uprojectPath), data);
}

export function getCachedGitStatus(projectDir: string): GitRepoStatus | null {
  return gitStatusCache.get(normKey(projectDir)) ?? null;
}

export function setCachedGitStatus(projectDir: string, data: GitRepoStatus): void {
  gitStatusCache.set(normKey(projectDir), data);
}

export function getCachedHubQuick(uprojectPath: string): HubProjectQuickInfo | null {
  return hubQuickCache.get(normKey(uprojectPath)) ?? null;
}

export function setCachedHubQuick(uprojectPath: string, data: HubProjectQuickInfo): void {
  hubQuickCache.set(normKey(uprojectPath), data);
}

export function getCachedRepoConfig(
  profileId: string,
  uprojectPath: string
): ProjectRepoConfigStatus | null {
  return repoConfigCache.get(`${profileId}|${normKey(uprojectPath)}`) ?? null;
}

export function setCachedRepoConfig(
  profileId: string,
  uprojectPath: string,
  data: ProjectRepoConfigStatus
): void {
  repoConfigCache.set(`${profileId}|${normKey(uprojectPath)}`, data);
}

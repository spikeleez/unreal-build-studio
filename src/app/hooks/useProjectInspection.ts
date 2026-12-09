import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { api } from "../../api/tauri";
import {
  getCachedGitStatus,
  getCachedInspection,
  setCachedGitStatus,
  setCachedInspection,
} from "../services/fastCache";
import type {
  BuildProfile,
  GitCommitInfo,
  GitHubRepoSummary,
  GitRepoStatus,
  ProjectInspection,
} from "../../types/models";

const COMMIT_PAGE_SIZE = 40;

export interface ProjectInspectionState {
  inspection: ProjectInspection | null;
  setInspection: Dispatch<SetStateAction<ProjectInspection | null>>;
  gitStatus: GitRepoStatus | null;
  commits: GitCommitInfo[];
  ghSummary: GitHubRepoSummary | null;
  refreshProjectAndGit: (profile: BuildProfile | null, loadCommits?: boolean) => Promise<void>;
  loadCommitsForRef: (repoRoot: string, refName: string) => Promise<void>;
}

export function useProjectInspection(
  setProfiles: Dispatch<SetStateAction<BuildProfile[]>>
): ProjectInspectionState {
  const [inspection, setInspection] = useState<ProjectInspection | null>(null);
  const [gitStatus, setGitStatus] = useState<GitRepoStatus | null>(null);
  const [commits, setCommits] = useState<GitCommitInfo[]>([]);
  const [ghSummary, setGhSummary] = useState<GitHubRepoSummary | null>(null);
  const gitRefreshSeqRef = useRef(0);

  const refreshProjectAndGit = useCallback(
    async (profile: BuildProfile | null, loadCommits = true) => {
      const reqSeq = ++gitRefreshSeqRef.current;
      if (!profile?.uprojectPath?.trim()) {
        setInspection(null);
        setGitStatus(null);
        setCommits([]);
        setGhSummary(null);
        return;
      }

      // Immediate zero-latency population from warm cache while refreshing in background
      const cachedInsp = getCachedInspection(profile.uprojectPath);
      if (cachedInsp) {
        setInspection(cachedInsp);
        const cachedGit = getCachedGitStatus(cachedInsp.projectDir);
        if (cachedGit) {
          setGitStatus(cachedGit);
        }
      }

      try {
        const insp = await api.inspectProject(profile.uprojectPath);
        if (reqSeq !== gitRefreshSeqRef.current) return;
        setCachedInspection(profile.uprojectPath, insp);
        setInspection(insp);
        if (insp.gitRepoRoot) {
          const gs = await api.gitInspectRepo(insp.projectDir);
          if (reqSeq !== gitRefreshSeqRef.current) return;
          setCachedGitStatus(insp.projectDir, gs);
          setGitStatus(gs);

          // Normalize legacy default targetBranch ("main") when using default_branch mode
          if (
            profile.gitConfig.targetMode === "default_branch" &&
            profile.gitConfig.targetBranch.trim() === "main" &&
            gs.isGitRepo &&
            gs.defaultBranch &&
            gs.defaultBranch !== "main"
          ) {
            setProfiles((prev) =>
              prev.map((p) => {
                if (
                  p.id !== profile.id ||
                  p.gitConfig.targetMode !== "default_branch" ||
                  p.gitConfig.targetBranch.trim() !== "main"
                ) {
                  return p;
                }
                const cleaned: BuildProfile = {
                  ...p,
                  gitConfig: { ...p.gitConfig, targetBranch: "" },
                };
                void api.saveProfile(cleaned).catch(() => {});
                return cleaned;
              })
            );
          }

          if (loadCommits && gs.isGitRepo) {
            const targetRef =
              profile.gitConfig.targetMode === "default_branch"
                ? gs.defaultBranch || gs.currentBranch || "HEAD"
                : profile.gitConfig.targetBranch || gs.currentBranch || "HEAD";
            const cm = await api
              .gitListCommits(gs.repoRoot, targetRef, COMMIT_PAGE_SIZE)
              .catch(async () =>
                targetRef !== "HEAD"
                  ? api.gitListCommits(gs.repoRoot, "HEAD", COMMIT_PAGE_SIZE).catch(() => [])
                  : []
              );
            if (reqSeq !== gitRefreshSeqRef.current) return;
            setCommits(cm);

            // Sync remote HEAD in background (bounded 8s timeout) so refs/remotes/<remote>/HEAD
            // stays accurate even if repo changed default branch from main -> develop.
            let latestDefault = gs.defaultBranch;
            api
              .gitSyncRemoteHead(gs.repoRoot)
              .then(async (syncedGs) => {
                if (reqSeq !== gitRefreshSeqRef.current) return;
                setGitStatus(syncedGs);
                if (
                  syncedGs.defaultBranch &&
                  syncedGs.defaultBranch !== latestDefault
                ) {
                  latestDefault = syncedGs.defaultBranch;
                  if (profile.gitConfig.targetMode === "default_branch") {
                    const updatedCommits = await api
                      .gitListCommits(syncedGs.repoRoot, syncedGs.defaultBranch, COMMIT_PAGE_SIZE)
                      .catch(() => null);
                    if (updatedCommits && reqSeq === gitRefreshSeqRef.current) {
                      setCommits(updatedCommits);
                    }
                  }
                }
              })
              .catch(() => {});

            if (gs.githubOwnerRepo) {
              api
                .githubFetchSummary(gs.githubOwnerRepo)
                .then(async (summary) => {
                  if (reqSeq !== gitRefreshSeqRef.current) return;
                  setGhSummary(summary);
                  if (
                    summary.defaultBranch &&
                    summary.defaultBranch !== latestDefault
                  ) {
                    latestDefault = summary.defaultBranch;
                    setGitStatus((prev) =>
                      prev
                        ? { ...prev, defaultBranch: summary.defaultBranch }
                        : prev
                    );
                    if (profile.gitConfig.targetMode === "default_branch") {
                      const updatedCommits = await api
                        .gitListCommits(gs.repoRoot, summary.defaultBranch, COMMIT_PAGE_SIZE)
                        .catch(() => null);
                      if (updatedCommits && reqSeq === gitRefreshSeqRef.current) {
                        setCommits(updatedCommits);
                      }
                    }
                  }
                })
                .catch(() => {});
            }
          }
        } else {
          setGitStatus(null);
          setCommits([]);
          setGhSummary(null);
        }
      } catch {
        if (reqSeq === gitRefreshSeqRef.current) {
          setInspection(null);
        }
      }
    },
    [setProfiles]
  );

  const loadCommitsForRef = useCallback(async (repoRoot: string, refName: string) => {
    const list = await api
      .gitListCommits(repoRoot, refName || "HEAD", COMMIT_PAGE_SIZE)
      .catch(() => []);
    setCommits(list);
  }, []);

  return {
    inspection,
    setInspection,
    gitStatus,
    commits,
    ghSummary,
    refreshProjectAndGit,
    loadCommitsForRef,
  };
}

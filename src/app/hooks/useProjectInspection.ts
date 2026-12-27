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
  GitHubRepoSummary,
  GitRepoStatus,
  ProjectInspection,
} from "../../types/models";

export interface ProjectInspectionState {
  inspection: ProjectInspection | null;
  setInspection: Dispatch<SetStateAction<ProjectInspection | null>>;
  gitStatus: GitRepoStatus | null;
  ghSummary: GitHubRepoSummary | null;
  /** `askRemote` also confirms the default branch with the remote and GitHub, in the background. */
  refreshProjectAndGit: (profile: BuildProfile | null, askRemote?: boolean) => Promise<void>;
}

export function useProjectInspection(
  setProfiles: Dispatch<SetStateAction<BuildProfile[]>>
): ProjectInspectionState {
  const [inspection, setInspection] = useState<ProjectInspection | null>(null);
  const [gitStatus, setGitStatus] = useState<GitRepoStatus | null>(null);
  const [ghSummary, setGhSummary] = useState<GitHubRepoSummary | null>(null);
  const gitRefreshSeqRef = useRef(0);

  const refreshProjectAndGit = useCallback(
    async (profile: BuildProfile | null, askRemote = true) => {
      const reqSeq = ++gitRefreshSeqRef.current;
      if (!profile?.uprojectPath?.trim()) {
        setInspection(null);
        setGitStatus(null);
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

          if (askRemote && gs.isGitRepo) {
            // Sync remote HEAD in background (bounded 8s timeout) so refs/remotes/<remote>/HEAD
            // stays accurate even if repo changed default branch from main -> develop.
            let latestDefault = gs.defaultBranch;
            api
              .gitSyncRemoteHead(gs.repoRoot)
              .then((syncedGs) => {
                if (reqSeq !== gitRefreshSeqRef.current) return;
                setGitStatus(syncedGs);
                latestDefault = syncedGs.defaultBranch || latestDefault;
              })
              .catch(() => {});

            if (gs.githubOwnerRepo) {
              api
                .githubFetchSummary(gs.githubOwnerRepo)
                .then((summary) => {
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
                  }
                })
                .catch(() => {});
            }
          }
        } else {
          setGitStatus(null);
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

  return {
    inspection,
    setInspection,
    gitStatus,
    ghSummary,
    refreshProjectAndGit,
  };
}

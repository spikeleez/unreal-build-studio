import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api/tauri";
import { toHubProject, type HubProject } from "../../components/hub/hubProject";
import type {
  BuildHistoryEntry,
  BuildProfile,
  EngineInstallation,
  HubProjectQuickInfo,
} from "../../types/models";
import { configuredProjects } from "../../utils/configuredProjects";
import { normalizePathKey } from "../../utils/paths";
import {
  getCachedHubQuick,
  setCachedHubQuick,
  warmBranchesInBackground,
} from "../services/fastCache";

export interface HubProjectsDeps {
  profiles: BuildProfile[];
  engines: EngineInstallation[];
  history: BuildHistoryEntry[];
  /** Project whose build is running, or null. */
  runningProfileId: string | null;
}

export interface HubProjectsState {
  hubProjects: HubProject[];
  /** Reads one project from disk again, after its branch or files changed. */
  refreshHubProject: (profileId: string) => Promise<void>;
  refreshHubProjects: () => Promise<void>;
}

/** Coming back to the window reads the projects again, at most this often. */
const FOCUS_REFRESH_INTERVAL_MS = 5000;

/** Null when the project could not be read from disk. */
type QuickInfoMap = Record<string, HubProjectQuickInfo | null>;

async function inspectQuick(uprojectPath: string): Promise<QuickInfoMap> {
  try {
    const info = await api.inspectHubProjectQuick(uprojectPath);
    setCachedHubQuick(uprojectPath, info);
    warmBranchesInBackground(info.gitRepoRoot || info.projectDir);
    return { [normalizePathKey(uprojectPath)]: info };
  } catch {
    return { [normalizePathKey(uprojectPath)]: null };
  }
}

function compareByCreation(a: BuildProfile, b: BuildProfile): number {
  return a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name);
}

export function useHubProjects({
  profiles,
  engines,
  history,
  runningProfileId,
}: HubProjectsDeps): HubProjectsState {
  const [quickMap, setQuickMap] = useState<QuickInfoMap>({});

  const configured = useMemo(
    () => configuredProjects(profiles).sort(compareByCreation),
    [profiles]
  );
  const pathSignature = useMemo(
    () => Array.from(new Set(configured.map((p) => p.uprojectPath.trim()))).sort().join("|"),
    [configured]
  );

  const inspectPaths = useCallback(async (paths: string[]) => {
    const results = await Promise.all(paths.map(inspectQuick));
    setQuickMap((prev) => Object.assign({ ...prev }, ...results));
  }, []);

  const refreshHubProjects = useCallback(
    () => inspectPaths(pathSignature ? pathSignature.split("|") : []),
    [inspectPaths, pathSignature]
  );

  const refreshHubProject = useCallback(
    async (profileId: string) => {
      const target = configured.find((p) => p.id === profileId);
      if (target) await inspectPaths([target.uprojectPath.trim()]);
    },
    [configured, inspectPaths]
  );

  // Reading a project runs Git, so adding or removing one must not read all the others again.
  const readPathsRef = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const paths = pathSignature ? pathSignature.split("|") : [];
    const unread = paths.filter((path) => !readPathsRef.current.has(path));
    readPathsRef.current = new Set(paths);
    if (unread.length > 0) void inspectPaths(unread);
  }, [inspectPaths, pathSignature]);

  // Branches are often switched in another app, and the chips have to show what a build would use.
  const lastFocusRefreshRef = useRef(0);
  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - lastFocusRefreshRef.current < FOCUS_REFRESH_INTERVAL_MS) return;
      lastFocusRefreshRef.current = Date.now();
      void refreshHubProjects();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshHubProjects]);

  const hubProjects = useMemo(
    () =>
      configured.map((profile) => {
        const quick = quickMap[normalizePathKey(profile.uprojectPath)];
        return toHubProject(
          profile,
          quick ?? getCachedHubQuick(profile.uprojectPath),
          quick === null,
          engines,
          history,
          runningProfileId === profile.id
        );
      }),
    [configured, quickMap, engines, history, runningProfileId]
  );

  return { hubProjects, refreshHubProject, refreshHubProjects };
}

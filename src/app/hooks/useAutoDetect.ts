import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { api } from "../../api/tauri";
import type {
  BuildProfile,
  DiscoveredUnrealProject,
  GlobalSettings,
} from "../../types/models";
import { getParentDir, normalizePathKey } from "../../utils/paths";
import type { Translate } from "../types";
import type { ActiveProjectActions } from "./useActiveProject";
import type { EnvironmentStatusState } from "./useEnvironmentStatus";
import type { ProjectLibrary } from "./useProjectLibrary";

export interface AutoDetectDeps {
  enabled: boolean;
  profilesRef: MutableRefObject<BuildProfile[]>;
  settingsRef: MutableRefObject<GlobalSettings | null>;
  persistSettings: (next: GlobalSettings) => Promise<void>;
  environment: EnvironmentStatusState;
  library: ProjectLibrary;
  activeProject: ActiveProjectActions;
  showToast: (message: string) => void;
  t: Translate;
}

export interface AutoDetectState {
  open: boolean;
  firstRun: boolean;
  scanning: boolean;
  applying: boolean;
  discoveredProjects: DiscoveredUnrealProject[];
  openModal: () => Promise<void>;
  rescan: () => Promise<void>;
  dismiss: () => void;
  apply: (engineDirs: string[], projects: DiscoveredUnrealProject[]) => Promise<void>;
}

/** Parent folders of known projects, so sibling projects are found by discovery. */
function collectProjectSearchRoots(profiles: BuildProfile[]): string[] {
  const roots = profiles
    .map((p) => p.uprojectPath.trim())
    .filter(Boolean)
    .map((p) => getParentDir(getParentDir(p)));
  return Array.from(new Set(roots.filter(Boolean)));
}

/** Finds engines and projects on the PC. Offers what it found by itself only on the first launch. */
export function useAutoDetect({
  enabled,
  profilesRef,
  settingsRef,
  persistSettings,
  environment,
  library,
  activeProject,
  showToast,
  t,
}: AutoDetectDeps): AutoDetectState {
  const [open, setOpen] = useState(false);
  const [firstRun, setFirstRun] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [discoveredProjects, setDiscoveredProjects] = useState<DiscoveredUnrealProject[]>([]);
  const firstCheckDoneRef = useRef(false);

  const { rescanEnvironment } = environment;
  const engineCount = environment.engines.length;

  const rescan = useCallback(async () => {
    setScanning(true);
    try {
      const [, projects] = await Promise.all([
        rescanEnvironment().catch(() => null),
        api
          .discoverUnrealProjects(collectProjectSearchRoots(profilesRef.current))
          .catch(() => []),
      ]);
      setDiscoveredProjects(projects);
    } finally {
      setScanning(false);
    }
  }, [profilesRef, rescanEnvironment]);

  const openModal = useCallback(async () => {
    setFirstRun(false);
    setOpen(true);
    await rescan();
  }, [rescan]);

  const markCompleted = useCallback(async () => {
    const current = settingsRef.current;
    if (!current || current.hasCompletedAutoDiscovery) return;
    await persistSettings({ ...current, hasCompletedAutoDiscovery: true });
  }, [persistSettings, settingsRef]);

  const dismiss = useCallback(() => {
    setOpen(false);
    void markCompleted();
  }, [markCompleted]);

  const apply: AutoDetectState["apply"] = async (engineDirs, projects) => {
    setApplying(true);
    try {
      const current = settingsRef.current;
      if (current) {
        const restored = new Set(engineDirs.map(normalizePathKey));
        await persistSettings({
          ...current,
          hiddenEngines: (current.hiddenEngines || []).filter(
            (dir) => !restored.has(normalizePathKey(dir))
          ),
          hasCompletedAutoDiscovery: true,
        });
      }

      let lastAdded: BuildProfile | null = null;
      for (const found of projects) {
        lastAdded = await library.createHubGameProfile(
          {
            uprojectPath: found.uprojectPath,
            engineId: found.matchedEngineId || "",
            steamAppId: "",
            quickInfo: null,
          },
          { activate: false, announce: false }
        );
      }
      if (lastAdded) await activeProject.activateProfile(lastAdded);

      setOpen(false);
      if (engineDirs.length + projects.length > 0) {
        showToast(
          t(
            `${engineDirs.length} engine(s) e ${projects.length} projeto(s) adicionados ao Hub.`,
            `Added ${engineDirs.length} engine(s) and ${projects.length} project(s) to the Hub.`
          )
        );
      }
    } catch (e) {
      showToast(t(`Erro adicionando itens: ${String(e)}`, `Error adding items: ${String(e)}`));
    } finally {
      setApplying(false);
    }
  };

  useEffect(() => {
    if (!enabled || firstCheckDoneRef.current) return;
    firstCheckDoneRef.current = true;
    void (async () => {
      const known = profilesRef.current;
      const found = await api
        .discoverUnrealProjects(collectProjectSearchRoots(known))
        .catch(() => []);
      const knownKeys = new Set(known.map((p) => normalizePathKey(p.uprojectPath)).filter(Boolean));
      const hasNewProjects = found.some((p) => !knownKeys.has(normalizePathKey(p.uprojectPath)));
      if (hasNewProjects || (engineCount > 0 && knownKeys.size === 0)) {
        setDiscoveredProjects(found);
        setFirstRun(true);
        setOpen(true);
      } else {
        await markCompleted();
      }
    })();
  }, [enabled, engineCount, markCompleted, profilesRef]);

  return {
    open,
    firstRun,
    scanning,
    applying,
    discoveredProjects,
    openModal,
    rescan,
    dismiss,
    apply,
  };
}

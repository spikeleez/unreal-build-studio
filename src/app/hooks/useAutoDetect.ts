import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { api } from "../../api/tauri";
import type {
  BuildProfile,
  DiscoveredUnrealProject,
  GlobalSettings,
} from "../../types/models";
import { projectsNotInHub } from "../../utils/detectedItems";
import { getParentDir, normalizePathKey } from "../../utils/paths";
import { countOf } from "../../utils/plural";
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
  /** The first launch found projects that are not in the Hub, and nobody answered it yet. */
  suggesting: boolean;
  scanning: boolean;
  applying: boolean;
  discoveredProjects: DiscoveredUnrealProject[];
  openModal: () => Promise<void>;
  /** Shows what the first launch already found, without a new search. */
  openSuggestion: () => void;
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

/** Finds engines and projects on the PC. Only the first launch searches by itself, and it only suggests. */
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
  const [suggesting, setSuggesting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [discoveredProjects, setDiscoveredProjects] = useState<DiscoveredUnrealProject[]>([]);
  const firstCheckDoneRef = useRef(false);

  const { rescanEnvironment } = environment;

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
    setOpen(true);
    await rescan();
  }, [rescan]);

  const openSuggestion = useCallback(() => setOpen(true), []);

  const markCompleted = useCallback(async () => {
    const current = settingsRef.current;
    if (!current || current.hasCompletedAutoDiscovery) return;
    await persistSettings({ ...current, hasCompletedAutoDiscovery: true });
  }, [persistSettings, settingsRef]);

  const dismiss = useCallback(() => {
    setOpen(false);
    setSuggesting(false);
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
      setSuggesting(false);
      const added = engineDirs.length + projects.length;
      showToast(
        t(
          `${countOf(added, "item adicionado", "itens adicionados")} ao Hub.`,
          `${countOf(added, "item", "items")} added to the Hub.`
        )
      );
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
      const found = await api
        .discoverUnrealProjects(collectProjectSearchRoots(profilesRef.current))
        .catch(() => []);
      if (projectsNotInHub(found, profilesRef.current).length > 0) {
        setDiscoveredProjects(found);
        setSuggesting(true);
      } else {
        await markCompleted();
      }
    })();
  }, [enabled, markCompleted, profilesRef]);

  return {
    open,
    suggesting,
    scanning,
    applying,
    discoveredProjects,
    openModal,
    openSuggestion,
    rescan,
    dismiss,
    apply,
  };
}

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { api } from "../../api/tauri";
import { tx } from "../../i18n";
import type { BuildHistoryEntry, BuildProfile, GlobalSettings } from "../../types/models";
import { configuredProjects } from "../../utils/configuredProjects";
import { resolveUniqueProjectCoverMap } from "../../utils/projectCover";
import { setCachedBranches, setCachedHubQuick } from "../services/fastCache";
import {
  loadWorkspaceSnapshot,
  resolveWorkspaceStart,
  withLaunchRecorded,
} from "../services/workspaceBootstrap";
import type { AppUpdatesState } from "./useAppUpdates";
import type { EnvironmentStatusState } from "./useEnvironmentStatus";
import type { PipelineRunState } from "./usePipelineRun";
import type { ProfilesState } from "./useProfilesState";
import type { ProjectInspectionState } from "./useProjectInspection";
import type { SettingsState } from "./useSettingsState";

const MIN_SPLASH_MS = 680;
const MIN_SETTLE_MS = 180;

export interface StartupProgress {
  progress: number;
  stageLabel: string;
}

export interface WorkspaceBootstrapDeps {
  settingsState: SettingsState;
  profilesState: ProfilesState;
  project: ProjectInspectionState;
  environment: EnvironmentStatusState;
  updates: AppUpdatesState;
  pipeline: PipelineRunState;
  setHistory: Dispatch<SetStateAction<BuildHistoryEntry[]>>;
  onAppUpdated: () => void;
  showToast: (message: string) => void;
}

/** Fills the caches the cards read, so the Hub opens with covers and branches already in place. */
async function warmProject(profile: BuildProfile): Promise<void> {
  const uprojectPath = profile.uprojectPath.trim();
  try {
    const quick = await api.inspectHubProjectQuick(uprojectPath);
    setCachedHubQuick(uprojectPath, quick);
    const gitDir = quick.gitRepoRoot || quick.projectDir;
    if (gitDir) setCachedBranches(gitDir, await api.gitListBranchesFast(gitDir));
  } catch {
    // A project moved or deleted from disk still shows its card, without cover and branch.
  }
}

export function useWorkspaceBootstrap(deps: WorkspaceBootstrapDeps): {
  booting: boolean;
  startup: StartupProgress;
} {
  const { onAppUpdated, setHistory, showToast } = deps;
  const { setSettings, persistSettings, setGlobalSecrets } = deps.settingsState;
  const { setProfiles, setActiveProfileId, setProfileSecrets } = deps.profilesState;
  const { refreshProjectAndGit } = deps.project;
  const { discoverEnvironment, refreshDiskAndSdk } = deps.environment;
  const { setUpdateStatus, setUpdaterSnapshot } = deps.updates;
  const { setIsRunning } = deps.pipeline;

  const [booting, setBooting] = useState(true);
  const [startup, setStartup] = useState<StartupProgress>({
    progress: 14,
    stageLabel: "",
  });

  useEffect(() => {
    let alive = true;
    const isAlive = () => alive;

    async function bootstrap() {
      const startedAt = performance.now();
      let settings: GlobalSettings | null = null;
      try {
        const snapshot = await loadWorkspaceSnapshot();
        if (!alive) return;

        // The web view keeps its own storage, which outlives the data erased by a reset.
        if (!snapshot.settings.hasCompletedWelcome) window.localStorage.clear();
        settings = withLaunchRecorded(snapshot);
        const language = settings.language;
        const start = resolveWorkspaceStart(snapshot);
        const configured = configuredProjects(snapshot.profiles);

        if (settings === snapshot.settings) setSettings(settings);
        else void persistSettings(settings);
        setProfiles(snapshot.profiles);
        setHistory(snapshot.history);
        setGlobalSecrets(snapshot.globalSecrets);
        if (snapshot.updateStatus) setUpdateStatus(snapshot.updateStatus);
        if (snapshot.updaterSnapshot) setUpdaterSnapshot(snapshot.updaterSnapshot);
        setIsRunning(snapshot.running);
        if (start.profile) setActiveProfileId(start.profile.id);
        if (start.appWasUpdated) onAppUpdated();
        resolveUniqueProjectCoverMap(snapshot.profiles);

        setStartup({
          progress: 48,
          stageLabel: tx(language, "Procurando engines e IDEs…", "Finding engines and IDEs…"),
        });
        await discoverEnvironment(isAlive);
        if (!alive) return;

        setStartup({
          progress: 78,
          stageLabel: tx(language, "Lendo projetos…", "Reading projects…"),
        });
        await Promise.allSettled([
          ...configured.map(warmProject),
          start.profile
            ? api
                .getProfileSecretsStatus(start.profile.id)
                .then((status) => alive && setProfileSecrets(status))
            : Promise.resolve(),
          refreshProjectAndGit(start.profile, false),
          refreshDiskAndSdk(start.profile, settings),
        ]);
        if (!alive) return;

        const remaining = Math.max(
          MIN_SETTLE_MS,
          MIN_SPLASH_MS - (performance.now() - startedAt)
        );
        await new Promise((resolve) => window.setTimeout(resolve, remaining));
        if (alive) setBooting(false);
      } catch (e) {
        if (!alive) return;
        setBooting(false);
        showToast(
          tx(settings?.language, `Erro ao iniciar: ${String(e)}`, `Failed to start: ${String(e)}`)
        );
      }
    }

    void bootstrap();
    return () => {
      alive = false;
    };
  }, [
    discoverEnvironment,
    onAppUpdated,
    persistSettings,
    refreshDiskAndSdk,
    refreshProjectAndGit,
    setActiveProfileId,
    setGlobalSecrets,
    setHistory,
    setIsRunning,
    setProfileSecrets,
    setProfiles,
    setSettings,
    setUpdateStatus,
    setUpdaterSnapshot,
    showToast,
  ]);

  return { booting, startup };
}

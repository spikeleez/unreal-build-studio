import { useCallback, useMemo, useRef, useState } from "react";
import type React from "react";
import { api } from "../api/tauri";
import { tx } from "../i18n";
import { useAutomationRunEvents } from "../hooks/useAutomationRunEvents";
import { useBuildQueue } from "../hooks/useBuildQueue";
import { useBuildSchedules } from "../hooks/useBuildSchedules";
import { useLatestRef } from "../hooks/useLatestRef";
import { useTauriEvent } from "../hooks/useTauriEvent";
import { useToast } from "../hooks/useToast";
import type { McpProfilesChangedEvent } from "../types/mcp";
import type {
  BuildHistoryEntry,
  GlobalSettings,
  ProfileAccentColor,
  ThemeMode,
} from "../types/models";
import { computeVisibleEngines } from "../utils/engines";
import { normalizeThemeMode } from "../utils/format";
import { useAppearance } from "./appearance/useAppearance";
import { useUiScaleShortcuts } from "./appearance/useUiScaleShortcuts";
import { useActiveProject } from "./hooks/useActiveProject";
import { useAppCloseFlow } from "./hooks/useAppCloseFlow";
import { useAppUpdates } from "./hooks/useAppUpdates";
import { useAuraState } from "./hooks/useAuraState";
import { useAutoDetect } from "./hooks/useAutoDetect";
import { useCppCompile } from "./hooks/useCppCompile";
import { useEnvironmentStatus } from "./hooks/useEnvironmentStatus";
import { useGitActions } from "./hooks/useGitActions";
import { useHubProjects } from "./hooks/useHubProjects";
import { useLivePreviews } from "./hooks/useLivePreviews";
import { usePipelineRun } from "./hooks/usePipelineRun";
import { useProfileImport } from "./hooks/useProfileImport";
import { useProfilesState } from "./hooks/useProfilesState";
import { useProjectInspection } from "./hooks/useProjectInspection";
import { useProjectLibrary } from "./hooks/useProjectLibrary";
import { useProjectRuns } from "./hooks/useProjectRuns";
import { useRunOutcome } from "./hooks/useRunOutcome";
import { useSettingsState } from "./hooks/useSettingsState";
import { useSteamSessions } from "./hooks/useSteamSessions";
import { useSurfaces } from "./hooks/useSurfaces";
import { useTrayBridge } from "./hooks/useTrayBridge";
import { useTraySnapshotSync } from "./hooks/useTraySnapshotSync";
import { useVersionConflicts } from "./hooks/useVersionConflicts";
import { useWorkspaceBootstrap } from "./hooks/useWorkspaceBootstrap";
import { describeMcpProfileChange } from "./services/mcpNotifications";
import { runAccentRevealTransition, runThemeRevealTransition } from "./services/themeTransition";
import type { OpenSurface } from "./surfaces/surfaceTypes";
import { countOf } from "../utils/plural";

/** Composes the state of the app. Each concern lives in its own hook; only the wiring is here. */
export function useAppController() {
  const { toast, showToast } = useToast();
  const settingsState = useSettingsState();
  const { settings, setSettings, persistSettings, setGlobalSecrets, t, language } = settingsState;
  const settingsRef = useLatestRef(settings);
  const appearance = useAppearance(settingsState);
  useUiScaleShortcuts(Boolean(settings), appearance.stepUiScale, appearance.resetUiScale);

  const [history, setHistory] = useState<BuildHistoryEntry[]>([]);
  const [patchNotesOpen, setPatchNotesOpen] = useState(false);

  const profilesState = useProfilesState((e) =>
    showToast(
      tx(
        settingsRef.current?.language,
        `Erro ao salvar perfil: ${String(e)}`,
        `Failed to save profile: ${String(e)}`
      )
    )
  );
  const { profiles, profilesRef, setProfiles, activeProfile, activeProfileId } = profilesState;

  const project = useProjectInspection(setProfiles);
  const environment = useEnvironmentStatus();
  const updates = useAppUpdates();
  const pipeline = usePipelineRun();
  const queue = useBuildQueue();
  const schedules = useBuildSchedules();

  const activeProject = useActiveProject({
    profilesState,
    project,
    environment,
    settingsRef,
    persistSettings,
  });
  const library = useProjectLibrary({ profilesState, project, activeProject, showToast, t });
  const cppCompile = useCppCompile(showToast, t);
  useVersionConflicts(showToast, t);
  const runs = useProjectRuns({ profilesState, pipeline, showToast, t });
  const visibleEngines = useMemo(
    () => (settings ? computeVisibleEngines(environment.engines, settings) : []),
    [environment.engines, settings]
  );
  const steamSessions = useSteamSessions({
    profiles,
    defaultSdkPath: settings?.defaultSteamSdkPath ?? "",
    startPipeline: runs.startPipeline,
    onSecretsSaved: (profileId, status) => {
      if (profileId === activeProfileId) profilesState.setProfileSecrets(status);
    },
  });
  const hub = useHubProjects({
    profiles,
    engines: visibleEngines,
    history,
    runningProfileId: pipeline.isRunning ? runs.runningProfileId ?? activeProfileId : null,
  });
  const gitActions = useGitActions({
    activeProfile,
    project,
    refreshHubProject: hub.refreshHubProject,
    showToast,
    t,
  });

  const { surface, showSurface, closeSurface } = useSurfaces();
  const selectProfileRef = useLatestRef(activeProject.selectProfile);
  const activeProfileIdRef = useLatestRef(activeProfileId);
  const openSurface = useCallback<OpenSurface>(
    (id, options) => {
      const profileId = options?.profileId;
      if (profileId && profileId !== activeProfileIdRef.current) {
        selectProfileRef.current(profileId);
      }
      showSurface(id, options);
    },
    [activeProfileIdRef, selectProfileRef, showSurface]
  );

  const previews = useLivePreviews(
    activeProfile,
    project.inspection,
    project.gitStatus,
    project.ghSummary,
    surface?.id ?? null
  );
  const aura = useAuraState(settings, pipeline, surface?.id === "settings");
  const closeFlow = useAppCloseFlow(settings, pipeline.isRunning, persistSettings);

  const showPatchNotes = useCallback(() => setPatchNotesOpen(true), []);
  const { booting, startup } = useWorkspaceBootstrap({
    settingsState,
    profilesState,
    project,
    environment,
    updates,
    pipeline,
    setHistory,
    onShowPatchNotes: showPatchNotes,
    showToast,
  });
  const ready = !booting && Boolean(settings);

  const autoDetect = useAutoDetect({
    enabled: ready && !settings?.hasCompletedAutoDiscovery,
    profilesRef,
    settingsRef,
    persistSettings,
    environment,
    library,
    activeProject,
    showToast,
    t,
  });
  const profileImport = useProfileImport({
    profiles,
    activateProfile: activeProject.activateProfile,
    setGlobalSecrets,
    showToast,
    t,
  });

  const traySnapshot = useTraySnapshotSync(
    {
      theme: settings?.theme,
      appAccent: settings?.appAccent,
      language: settings?.language,
      profiles,
      activeProfile,
      engines: environment.engines,
      engineAssociation: project.inspection?.engineAssociation || "",
      history,
      previewOutDir: previews.previewOutDir,
      isRunning: pipeline.isRunning,
      progress: pipeline.progress,
      runStartedAt: pipeline.runStartedAt,
      lastRunError: pipeline.lastRunError,
      lastRunErrorStage: pipeline.lastRunErrorStage,
      stageTrack: pipeline.stageTrack,
      lastRunActionMode: pipeline.lastRunActionMode,
    },
    ready
  );
  useTrayBridge({
    profilesState,
    selectProfile: activeProject.selectProfile,
    runVerb: runs.runVerb,
    openSurface,
  });

  useRunOutcome({
    settings,
    language,
    profilesState,
    pipeline,
    runningProfileId: runs.runningProfileId,
    setRunningProfileId: runs.setRunningProfileId,
    setHistory,
    refreshDiskAndSdk: environment.refreshDiskAndSdk,
    onFinished: closeFlow.dismissActiveTaskExit,
    showToast,
    t,
  });
  useAutomationRunEvents({
    onRunStarted: (event) => {
      runs.setRunningProfileId(event.profileId);
      pipeline.beginRun(event.mode, t);
    },
    onDispatchFailed: (event) => {
      pipeline.markStopped();
      runs.setRunningProfileId(null);
      showToast(
        t(
          `Não foi possível iniciar ${event.profileName} pela fila: ${event.error}`,
          `Could not start ${event.profileName} from the queue: ${event.error}`
        )
      );
    },
  });

  useTauriEvent<McpProfilesChangedEvent>("mcp-profiles-changed", async (event) => {
    const refreshed = await api.listProfiles().catch(() => null);
    if (refreshed) setProfiles(refreshed);
    const name = refreshed?.find((p) => p.id === event.profileId)?.name ?? event.profileId;
    showToast(describeMcpProfileChange(event, name, t));
  });
  useTauriEvent<GlobalSettings>("mcp-settings-changed", (next) => {
    setSettings(next);
    showToast(t("Ajustes alterados via MCP.", "Settings changed through MCP."));
  });

  const themeChangeInFlightRef = useRef(false);
  const changeTheme = async (theme: ThemeMode, event?: React.MouseEvent<HTMLButtonElement>) => {
    if (!settings || themeChangeInFlightRef.current) return;
    if (normalizeThemeMode(settings.theme) === theme) return;
    themeChangeInFlightRef.current = true;
    const next = { ...settings, theme };
    try {
      await runThemeRevealTransition(theme, event?.currentTarget, () => setSettings(next));
      await api.saveGlobalSettings(next).catch(() => {});
    } finally {
      themeChangeInFlightRef.current = false;
    }
  };

  const changeAppAccent = async (
    appAccent: ProfileAccentColor,
    event?: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (!settings || (settings.appAccent || "mint") === appAccent) return;
    const next = { ...settings, appAccent };
    await runAccentRevealTransition(appAccent, event?.currentTarget, () => setSettings(next));
    await api.saveGlobalSettings(next).catch(() => {});
  };

  const rescanEnvironment = async () => {
    try {
      const found = await environment.rescanEnvironment();
      await environment.refreshDiskAndSdk(activeProfile, settingsRef.current);
      showToast(
        t(
          `Encontrei ${countOf(found.engines.length, "engine", "engines")} e ${countOf(found.ides.length, "editor", "editores")} de código.`,
          `Found ${countOf(found.engines.length, "engine", "engines")} and ${countOf(found.ides.length, "code editor", "code editors")}.`
        )
      );
    } catch (e) {
      showToast(t(`Falha na busca: ${String(e)}`, `Search failed: ${String(e)}`));
    }
  };

  const dismissPatchNotes = () => {
    setPatchNotesOpen(false);
    if (settings && (settings.lastSeenAppVersion || "") !== updates.currentAppVersion) {
      void persistSettings({ ...settings, lastSeenAppVersion: updates.currentAppVersion });
    }
  };

  return {
    booting,
    startup,
    toast,
    showToast,
    t,
    language,
    settingsState,
    appearance,
    profilesState,
    project,
    environment,
    updates,
    pipeline,
    previews,
    queue,
    schedules,
    visibleEngines,
    hub,
    steamSessions,
    cppCompile,
    gitActions,
    runs,
    activeProject,
    library,
    autoDetect,
    profileImport,
    closeFlow,
    traySnapshot,
    aura,
    history,
    setHistory,
    surfaces: { surface, openSurface, closeSurface },
    patchNotes: { open: patchNotesOpen, show: showPatchNotes, dismiss: dismissPatchNotes },
    actions: { changeTheme, changeAppAccent, rescanEnvironment },
  };
}

export type AppController = ReturnType<typeof useAppController>;

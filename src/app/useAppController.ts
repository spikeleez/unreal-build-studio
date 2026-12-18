import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { api } from "../api/tauri";
import { tx } from "../i18n";
import type { ScreenId } from "../components/ForgeUI";
import type {
  AppAuraState,
  BuildHistoryEntry,
  BuildProfile,
  CppCompileProgressEvent,
  DiscoveredUnrealProject,
  GitBranchPullResult,
  GlobalSettings,
  HubProjectQuickInfo,
  PipelineActionMode,
  PipelineStageCompletedEvent,
  ProfileAccentColor,
  ThemeMode,
} from "../types/models";
import { formatPullBranchMessage, normalizeThemeMode } from "../utils/format";
import { mergeImportedVersionConfig } from "../utils/smartVersioning";
import { resolveUploadSourceDir } from "../utils/uploadSource";
import { useLatestRef } from "../hooks/useLatestRef";
import { useAutomationRunEvents } from "../hooks/useAutomationRunEvents";
import { useTauriEvent } from "../hooks/useTauriEvent";
import { useToast } from "../hooks/useToast";
import { useAppearance } from "./appearance/useAppearance";
import { useUiScaleShortcuts } from "./appearance/useUiScaleShortcuts";
import { useAppCloseFlow } from "./hooks/useAppCloseFlow";
import { useAppUpdates } from "./hooks/useAppUpdates";
import { useEnvironmentStatus } from "./hooks/useEnvironmentStatus";
import { useLivePreviews } from "./hooks/useLivePreviews";
import { usePipelineRun } from "./hooks/usePipelineRun";
import { EMPTY_PROFILE_SECRETS, useProfilesState } from "./hooks/useProfilesState";
import { useProjectInspection } from "./hooks/useProjectInspection";
import { useProjectOverlay, type ProjectOverlayTab } from "./hooks/useProjectOverlay";
import { useScreenNavigation } from "./hooks/useScreenNavigation";
import { useSettingsState } from "./hooks/useSettingsState";
import { useTraySnapshotSync } from "./hooks/useTraySnapshotSync";
import { formatHistoryAsCsv, formatLogsAsText } from "./services/exporters";
import { describeMcpProfileChange } from "./services/mcpNotifications";
import type { McpProfilesChangedEvent } from "../types/mcp";
import type { ScheduleBuildOverrides } from "../types/automation";
import {
  describePipelineSuccess,
  notifyPipelineFailed,
  notifyPipelineSucceeded,
  notifyStageCompleted,
} from "./services/pipelineNotifications";
import {
  runAccentRevealTransition,
  runThemeRevealTransition,
} from "./services/themeTransition";
import {
  invalidateBranchesCache,
  setCachedBranches,
  setCachedGitStatus,
  setCachedHubQuick,
  setCachedInspection,
  setCachedRepoConfig,
} from "./services/fastCache";
import { resolveUniqueProjectCoverMap } from "../utils/projectCover";
import { loadWorkspaceSnapshot, resolveInitialRoute } from "./services/workspaceBootstrap";

interface PipelineFinishedEvent {
  runId: string;
  ok: boolean;
  error?: string;
  historyEntry?: BuildHistoryEntry | null;
}

interface TrayCommandEvent {
  action: string;
  profileId?: string | null;
}

const UNNAMED_PROFILE_NAMES: ReadonlySet<string> = new Set(["Perfil Padrão", "Novo Perfil"]);

function isCancellation(error: string, entry?: BuildHistoryEntry | null): boolean {
  const lower = error.toLowerCase();
  return lower.includes("cancelad") || lower.includes("cancel") || entry?.status === "cancelled";
}

function opensFailureScreen(mode: PipelineActionMode): boolean {
  return mode === "full_pipeline" || mode === "unreal_only" || mode === "steam_only";
}

export function useAppController() {
  const [booting, setBooting] = useState(true);
  const [startup, setStartup] = useState<{
    progress: number;
    stageLabel: string;
    countsLabel: string;
  }>({
    progress: 14,
    stageLabel: "Iniciando workspace…",
    countsLabel: "",
  });
  const { toast, showToast } = useToast();
  const navigation = useScreenNavigation();
  const { setScreen } = navigation;
  const settingsState = useSettingsState();
  const { settings, setSettings, persistSettings, t, language } = settingsState;
  const settingsRef = useLatestRef(settings);
  const appearance = useAppearance(settingsState);
  useUiScaleShortcuts(Boolean(settings), appearance.stepUiScale, appearance.resetUiScale);

  const profilesState = useProfilesState((e) =>
    showToast(
      tx(
        settingsRef.current?.language,
        `Erro ao salvar perfil: ${String(e)}`,
        `Failed to save profile: ${String(e)}`
      )
    )
  );
  const {
    profiles,
    setProfiles,
    activeProfile,
    activeProfileId,
    setActiveProfileId,
    setProfileSecrets,
    changeProfile,
    replaceProfile,
    setDirtyDraft,
  } = profilesState;

  const project = useProjectInspection(setProfiles);
  const { refreshProjectAndGit } = project;
  const projectOverlay = useProjectOverlay();
  const environment = useEnvironmentStatus();
  const { refreshDiskAndSdk } = environment;
  const updates = useAppUpdates();
  const pipeline = usePipelineRun(setScreen);
  const [runningProfileId, setRunningProfileId] = useState<string | null>(null);

  const [history, setHistory] = useState<BuildHistoryEntry[]>([]);
  const [selectedHistoryEntry, setSelectedHistoryEntry] = useState<BuildHistoryEntry | null>(null);
  const [existingUploadDir, setExistingUploadDir] = useState<string | null>(null);
  const [exportedProfileTarget, setExportedProfileTarget] = useState<BuildProfile | null>(null);
  const [exportedJson, setExportedJson] = useState("");
  const [fetchingGit, setFetchingGit] = useState(false);
  const [pullingBranch, setPullingBranch] = useState<string | null>(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [patchNotesOpen, setPatchNotesOpen] = useState(false);
  const [previewAuraState, setPreviewAuraState] = useState<AppAuraState | null>(null);
  const [cppCompileByProfile, setCppCompileByProfile] = useState<
    Record<string, CppCompileProgressEvent>
  >({});
  const [autoDetectOpen, setAutoDetectOpen] = useState(false);
  const [autoDetectFirstRun, setAutoDetectFirstRun] = useState(false);
  const [autoDetectScanning, setAutoDetectScanning] = useState(false);
  const [autoDetectApplying, setAutoDetectApplying] = useState(false);
  const [discoveredProjects, setDiscoveredProjects] = useState<DiscoveredUnrealProject[]>([]);
  const autoDiscoveryCheckedRef = useRef(false);

  const previews = useLivePreviews(
    activeProfile,
    project.inspection,
    project.gitStatus,
    project.ghSummary,
    navigation.screen,
    projectOverlay.overlayTab
  );

  const closeFlow = useAppCloseFlow(settings, pipeline.isRunning, persistSettings);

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
      existingUploadDir,
      previewOutDir: previews.previewOutDir,
      isRunning: pipeline.isRunning,
      progress: pipeline.progress,
      elapsedSecsRef: pipeline.elapsedSecsRef,
      lastRunError: pipeline.lastRunError,
      lastRunErrorStage: pipeline.lastRunErrorStage,
      stageTrack: pipeline.stageTrack,
      lastRunActionMode: pipeline.lastRunActionMode,
    },
    !booting && Boolean(settings)
  );

  const auraState: AppAuraState = useMemo(() => {
    if (previewAuraState) return previewAuraState;
    if (pipeline.steamGuardPrompt) return "steam_guard";
    if (pipeline.isRunning) {
      return pipeline.hasWarnings ? "warning" : "running";
    }
    if (pipeline.outcomeHold) {
      if (pipeline.lastRunOutcome === "failed") return "failed";
      if (pipeline.lastRunOutcome === "success") return "success";
    }
    return "idle";
  }, [
    previewAuraState,
    pipeline.steamGuardPrompt,
    pipeline.isRunning,
    pipeline.hasWarnings,
    pipeline.outcomeHold,
    pipeline.lastRunOutcome,
  ]);

  const auraProgressPercent =
    previewAuraState === "running" || previewAuraState === "warning"
      ? 68
      : previewAuraState === "success"
      ? 100
      : pipeline.isRunning
      ? pipeline.progress?.percent ?? 12
      : auraState === "success"
      ? 100
      : 0;

  useEffect(() => {
    if (navigation.screen !== "appearance" && previewAuraState !== null) {
      setPreviewAuraState(null);
    }
    if (navigation.screen === "overview" && pipeline.outcomeHold) {
      pipeline.clearOutcomeHold();
    }
  }, [navigation.screen, previewAuraState, pipeline.outcomeHold, pipeline.clearOutcomeHold]);

  useEffect(() => {
    const theme: ThemeMode = normalizeThemeMode(settings?.theme);
    const accent = settings?.appAccent || "mint";
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-accent", accent);
    document.documentElement.setAttribute("data-aura", auraState);
  }, [settings?.theme, settings?.appAccent, auraState]);

  const { setUpdateStatus, setUpdaterSnapshot } = updates;
  const { setGlobalSecrets } = settingsState;
  const { setIsRunning } = pipeline;
  const { discoverEnvironment } = environment;

  useEffect(() => {
    let alive = true;
    const isAlive = () => alive;

    async function bootstrap() {
      const startedAt = performance.now();
      try {
        setStartup({
          progress: 18,
          stageLabel: "Carregando configurações e projetos…",
          countsLabel: "",
        });
        const snapshot = await loadWorkspaceSnapshot();
        if (!alive) return;

        const langNow = snapshot.settings.language || "pt-BR";
        const tr = (pt: string, en: string) => tx(langNow, pt, en);

        setSettings(snapshot.settings);
        setProfiles(snapshot.profiles);
        setHistory(snapshot.history);
        setGlobalSecrets(snapshot.globalSecrets);
        if (snapshot.updateStatus) setUpdateStatus(snapshot.updateStatus);
        if (snapshot.updaterSnapshot) setUpdaterSnapshot(snapshot.updaterSnapshot);
        setIsRunning(snapshot.running);

        const route = resolveInitialRoute(snapshot);
        if (route.profile) {
          setActiveProfileId(route.profile.id);
          if (route.screen) setScreen(route.screen);
          if (route.openPatchNotes) setPatchNotesOpen(true);
        }

        const configured = snapshot.profiles.filter((p) => p.uprojectPath.trim().length > 0);
        // Pre-assign distinct Figma covers consistently across all projects upfront
        resolveUniqueProjectCoverMap(snapshot.profiles);

        setStartup({
          progress: 48,
          stageLabel: tr(
            "Detectando Unreal Engines e IDEs…",
            "Discovering Unreal Engines & IDEs…"
          ),
          countsLabel: tr(
            `${configured.length} projeto(s) encontrado(s)`,
            `${configured.length} project(s) found`
          ),
        });

        await discoverEnvironment(isAlive);
        if (!alive) return;

        setStartup({
          progress: 78,
          stageLabel: tr(
            "Sincronizando capas, ícones e branches Git…",
            "Syncing covers, thumbnails & Git branches…"
          ),
          countsLabel: tr(
            `Pré-carregando ${configured.length} projeto(s)…`,
            `Pre-warming ${configured.length} project(s)…`
          ),
        });

        const initial = route.profile;
        await Promise.allSettled([
          ...configured.map(async (proj) => {
            const up = proj.uprojectPath.trim();
            try {
              const quick = await api.inspectHubProjectQuick(up);
              setCachedHubQuick(up, quick);
              const gitDir = quick.gitRepoRoot || quick.projectDir;
              if (gitDir) {
                const br = await api.gitListBranchesFast(gitDir).catch(() => null);
                if (br) setCachedBranches(gitDir, br);
              }
            } catch {
              // skip broken/missing path quietly
            }
          }),
          initial
            ? api
                .getProfileSecretsStatus(initial.id)
                .then((s) => alive && setProfileSecrets(s))
                .catch(() => {})
            : Promise.resolve(),
          initial?.uprojectPath.trim()
            ? api
                .inspectProject(initial.uprojectPath)
                .then(async (insp) => {
                  setCachedInspection(initial.uprojectPath, insp);
                  if (insp.gitRepoRoot) {
                    const gs = await api.gitInspectRepo(insp.projectDir).catch(() => null);
                    if (gs) setCachedGitStatus(insp.projectDir, gs);
                  }
                })
                .catch(() => {})
            : Promise.resolve(),
          initial?.uprojectPath.trim()
            ? api
                .inspectProjectRepoConfig(initial)
                .then((rc) => setCachedRepoConfig(initial.id, initial.uprojectPath, rc))
                .catch(() => {})
            : Promise.resolve(),
          refreshProjectAndGit(initial, false),
          refreshDiskAndSdk(initial, snapshot.settings),
        ]);

        if (!alive) return;
        setStartup({
          progress: 100,
          stageLabel: tr("Workspace pronto!", "Workspace ready!"),
          countsLabel: tr(
            `${configured.length} projeto(s) sincronizado(s)`,
            `${configured.length} project(s) synced`
          ),
        });

        // Smooth floor (~650ms total startup) so splash animation settles cleanly
        const elapsed = performance.now() - startedAt;
        const remaining = Math.max(180, 680 - elapsed);
        await new Promise((r) => window.setTimeout(r, remaining));
        if (!alive) return;
        setBooting(false);
      } catch (e) {
        console.error("Bootstrap error:", e);
        if (alive) {
          setBooting(false);
          showToast(
            tx(
              settingsRef.current?.language,
              `Erro ao iniciar: ${String(e)}`,
              `Failed to start: ${String(e)}`
            )
          );
        }
      }
    }

    void bootstrap();

    return () => {
      alive = false;
    };
  }, [
    discoverEnvironment,
    refreshDiskAndSdk,
    refreshProjectAndGit,
    setActiveProfileId,
    setGlobalSecrets,
    setIsRunning,
    setProfileSecrets,
    setProfiles,
    setScreen,
    setSettings,
    setUpdateStatus,
    setUpdaterSnapshot,
    settingsRef,
    showToast,
  ]);

  const activateProfile = async (
    profile: BuildProfile,
    nextList: BuildProfile[],
    nextScreen: ScreenId = "overview",
    loadCommits = true
  ) => {
    setProfiles(nextList);
    setActiveProfileId(profile.id);
    setScreen(nextScreen);
    if (settings) {
      void persistSettings({ ...settings, activeProfileId: profile.id });
    }
    void refreshProjectAndGit(profile, loadCommits);
    void refreshDiskAndSdk(profile, settings);
  };

  const selectProfile = (id: string) => {
    setActiveProfileId(id);
    const target = profiles.find((p) => p.id === id) ?? null;
    if (settings) {
      void persistSettings({ ...settings, activeProfileId: id });
    }
    if (target) {
      api
        .getProfileSecretsStatus(target.id)
        .then(setProfileSecrets)
        .catch(() => setProfileSecrets(EMPTY_PROFILE_SECRETS));
      void refreshProjectAndGit(target, false);
      void refreshDiskAndSdk(target, settings);
    }
  };

  const saveSpecificProfile = async (updated: BuildProfile): Promise<BuildProfile> => {
    const saved = await api.saveProfile(updated);
    replaceProfile(saved);
    if (saved.id === activeProfileId) {
      setDirtyDraft(false);
    }
    return saved;
  };

  const openPlatformBuild = async (
    targetProfile: BuildProfile,
    platform: "Win64" | "Android" | "Linux"
  ) => {
    const updated: BuildProfile = {
      ...targetProfile,
      unrealConfig: {
        ...targetProfile.unrealConfig,
        platform,
      },
    };
    const nextList = profiles.some((p) => p.id === updated.id)
      ? profiles.map((p) => (p.id === updated.id ? updated : p))
      : [...profiles, updated];

    // Switch immediately on frame 1 (zero blocking awaits!)
    setProfiles(nextList);
    setActiveProfileId(updated.id);
    setScreen("platform_build");

    if (settings) {
      void persistSettings({ ...settings, activeProfileId: updated.id });
    }
    api
      .saveProfile(updated)
      .then((saved) => {
        replaceProfile(saved);
        if (saved.id === activeProfileId) setDirtyDraft(false);
      })
      .catch(() => {});
    api
      .getProfileSecretsStatus(updated.id)
      .then(setProfileSecrets)
      .catch(() => setProfileSecrets(EMPTY_PROFILE_SECRETS));
    void refreshProjectAndGit(updated, false);
    void refreshDiskAndSdk(updated, settings);
  };

  const createHubGameProfile = async (params: {
    uprojectPath: string;
    engineId: string;
    steamAppId: string;
    quickInfo: HubProjectQuickInfo | null;
    importedRawJson?: string | null;
  }) => {
    const normalizedNew = params.uprojectPath
      .trim()
      .replace(/\//g, "\\")
      .replace(/\\+$/, "")
      .toLowerCase();
    const existing = profiles.find(
      (p) =>
        p.uprojectPath
          .trim()
          .replace(/\//g, "\\")
          .replace(/\\+$/, "")
          .toLowerCase() === normalizedNew
    );

    const insp = await api.inspectProject(params.uprojectPath).catch(() => null);
    const derivedName =
      insp?.displayName ||
      params.quickInfo?.displayName ||
      insp?.projectName ||
      params.quickInfo?.projectName ||
      "Unreal Project";

    const hasConfigured = profiles.some((p) => p.uprojectPath.trim().length > 0);
    const reusableBlank = !hasConfigured
      ? profiles.find((p) => !p.uprojectPath.trim()) ?? null
      : null;

    let baseProfile: BuildProfile;
    if (existing) {
      baseProfile = existing;
    } else if (params.importedRawJson) {
      baseProfile = await api.importProfileJson(params.importedRawJson);
    } else {
      baseProfile = reusableBlank ?? (await api.createProfile(derivedName));
    }

    const firstGameTarget =
      insp?.targets.find((trg) => trg.targetType === "Game")?.name ||
      insp?.targets[0]?.name ||
      params.quickInfo?.targets.find((trg) => trg.targetType === "Game")?.name ||
      baseProfile.unrealConfig.targetName;

    let nextProfile: BuildProfile = {
      ...baseProfile,
      name: derivedName,
      uprojectPath: params.uprojectPath,
      engineIdOverride: params.engineId || null,
      unrealConfig: {
        ...baseProfile.unrealConfig,
        targetName: baseProfile.unrealConfig.targetName || firstGameTarget,
      },
      gitConfig: {
        ...baseProfile.gitConfig,
        targetBranch:
          params.quickInfo?.gitBranch || baseProfile.gitConfig.targetBranch,
      },
      steamConfig: {
        ...baseProfile.steamConfig,
        appId: params.steamAppId || baseProfile.steamConfig.appId,
      },
    };

    // Auto-load repository default config (unreal-build.config.json) when scanning .uproject
    let loadedRepoFile: string | null = null;
    if (!params.importedRawJson) {
      const repoStatus = await api
        .inspectProjectRepoConfig(nextProfile)
        .catch(() => null);
      if (repoStatus?.found && repoStatus.config) {
        nextProfile = await api
          .resetProjectToRepoConfig(nextProfile, null)
          .catch(() => nextProfile);
        nextProfile = {
          ...nextProfile,
          name: derivedName,
          uprojectPath: params.uprojectPath,
          engineIdOverride: params.engineId || null,
        };
        if (params.steamAppId && !nextProfile.steamConfig.appId.trim()) {
          nextProfile = {
            ...nextProfile,
            steamConfig: {
              ...nextProfile.steamConfig,
              appId: params.steamAppId,
            },
          };
        }
        loadedRepoFile = repoStatus.fileName;
      }
    }

    const saved = await api.saveProfile(nextProfile);
    const nextList = profiles.some((p) => p.id === saved.id)
      ? profiles.map((p) => (p.id === saved.id ? saved : p))
      : [...profiles, saved];
    await activateProfile(saved, nextList, "overview");
    showToast(
      loadedRepoFile
        ? t(
            `Projeto "${derivedName}" adicionado com config do repositório (${loadedRepoFile}).`,
            `Project "${derivedName}" added with repository config (${loadedRepoFile}).`
          )
        : t(
            `Projeto "${derivedName}" adicionado ao Hub.`,
            `Project "${derivedName}" added to Hub.`
          )
    );
  };

  const changeTheme = async (theme: ThemeMode, ev?: React.MouseEvent<HTMLButtonElement>) => {
    if (!settings || normalizeThemeMode(settings.theme) === theme) return;
    const next = { ...settings, theme };
    await runThemeRevealTransition(theme, ev?.currentTarget, () => setSettings(next));
    await api.saveGlobalSettings(next).catch(() => {});
  };

  const changeAppAccent = async (
    appAccent: ProfileAccentColor,
    ev?: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (!settings || (settings.appAccent || "mint") === appAccent) return;
    const next = { ...settings, appAccent };
    await runAccentRevealTransition(appAccent, ev?.currentTarget, () => setSettings(next));
    await api.saveGlobalSettings(next).catch(() => {});
  };

  const saveSettingsNow = async (next: GlobalSettings) => {
    const tr = (pt: string, en: string) => tx(next.language || settings?.language, pt, en);
    try {
      const saved = await api.saveGlobalSettings(next);
      setSettings(saved);
      showToast(tr("Configurações salvas localmente.", "Settings saved locally."));
      await environment.rescanEnvironment();
      if (activeProfile) void refreshDiskAndSdk(activeProfile, saved);
    } catch (e) {
      showToast(
        tr(`Erro ao salvar configurações: ${String(e)}`, `Failed to save settings: ${String(e)}`)
      );
    }
  };

  const browseUproject = async () => {
    if (!activeProfile) return;
    const picked = await api.pickFile(t("Selecionar arquivo .uproject", "Select .uproject file"), [
      { name: "Unreal Project", extensions: ["uproject"] },
    ]);
    if (!picked) return;
    try {
      const insp = await api.inspectProject(picked);
      project.setInspection(insp);
      const next: BuildProfile = {
        ...activeProfile,
        uprojectPath: picked,
        name: UNNAMED_PROFILE_NAMES.has(activeProfile.name) ? insp.displayName : activeProfile.name,
        unrealConfig: {
          ...activeProfile.unrealConfig,
          targetName:
            insp.targets.find((target) => target.targetType === "Game")?.name ||
            activeProfile.unrealConfig.targetName,
        },
      };
      changeProfile(next);
      await refreshProjectAndGit(next, true);
      showToast(
        t(
          `Projeto "${insp.displayName}" carregado (${insp.maps.length} mapas).`,
          `Project "${insp.displayName}" loaded (${insp.maps.length} maps).`
        )
      );
    } catch (e) {
      showToast(
        t(`Erro inspecionando .uproject: ${String(e)}`, `Error inspecting .uproject: ${String(e)}`)
      );
    }
  };

  const rescanEnvironment = async () => {
    try {
      const res = await environment.rescanEnvironment();
      if (activeProfile) await refreshDiskAndSdk(activeProfile, settings);
      showToast(
        t(
          `${res.engines.length} Unreal Engine(s) e ${res.ides.length} IDE(s) detectadas.`,
          `Detected ${res.engines.length} Unreal Engine(s) and ${res.ides.length} IDE(s).`
        )
      );
    } catch (e) {
      showToast(t(`Falha na detecção: ${String(e)}`, `Detection failed: ${String(e)}`));
    }
  };

  const runAutoDetectScan = useCallback(async () => {
    setAutoDetectScanning(true);
    try {
      const extraRoots = Array.from(
        new Set(
          profiles
            .map((p) => p.uprojectPath.trim())
            .filter(Boolean)
            .map((p) => {
              const clean = p.replace(/\//g, "\\");
              const lastSlash = clean.lastIndexOf("\\");
              const projDir = lastSlash > 0 ? clean.slice(0, lastSlash) : clean;
              const parentSlash = projDir.lastIndexOf("\\");
              return parentSlash > 0 ? projDir.slice(0, parentSlash) : projDir;
            })
        )
      );
      const [envRes, projects] = await Promise.all([
        environment.rescanEnvironment().catch(() => null),
        api.discoverUnrealProjects(extraRoots).catch(() => []),
      ]);
      setDiscoveredProjects(projects);
      return { enginesCount: envRes?.engines.length ?? environment.engines.length, projects };
    } finally {
      setAutoDetectScanning(false);
    }
  }, [environment, profiles]);

  const openAutoDetectModal = useCallback(
    async (firstRun = false) => {
      setAutoDetectFirstRun(firstRun);
      setAutoDetectOpen(true);
      await runAutoDetectScan();
    },
    [runAutoDetectScan]
  );

  const markAutoDiscoveryCompleted = useCallback(async () => {
    const current = settingsRef.current;
    if (!current || current.hasCompletedAutoDiscovery) return;
    await persistSettings({ ...current, hasCompletedAutoDiscovery: true });
  }, [persistSettings, settingsRef]);

  const dismissAutoDetectModal = useCallback(() => {
    setAutoDetectOpen(false);
    void markAutoDiscoveryCompleted();
  }, [markAutoDiscoveryCompleted]);

  const applyAutoDetectSelection = useCallback(
    async (selectedEngineDirs: string[], selectedProjects: DiscoveredUnrealProject[]) => {
      setAutoDetectApplying(true);
      try {
        const current = settingsRef.current;
        if (current) {
          const restoreKeys = new Set(
            selectedEngineDirs.map((d) =>
              d.trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase()
            )
          );
          const nextHidden = (current.hiddenEngines || []).filter(
            (h) =>
              !restoreKeys.has(
                h.trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase()
              )
          );
          await persistSettings({
            ...current,
            hiddenEngines: nextHidden,
            hasCompletedAutoDiscovery: true,
          });
        }

        for (const proj of selectedProjects) {
          await createHubGameProfile({
            uprojectPath: proj.uprojectPath,
            engineId: proj.matchedEngineId || "",
            steamAppId: "",
            quickInfo: null,
          });
        }

        setAutoDetectOpen(false);
        const total = selectedEngineDirs.length + selectedProjects.length;
        if (total > 0) {
          showToast(
            t(
              `${selectedEngineDirs.length} engine(s) e ${selectedProjects.length} projeto(s) adicionados ao Hub.`,
              `Added ${selectedEngineDirs.length} engine(s) and ${selectedProjects.length} project(s) to Hub.`
            )
          );
        }
      } catch (e) {
        showToast(t(`Erro adicionando itens: ${String(e)}`, `Error adding items: ${String(e)}`));
      } finally {
        setAutoDetectApplying(false);
      }
    },
    [createHubGameProfile, persistSettings, settingsRef, showToast, t]
  );

  useEffect(() => {
    if (
      booting ||
      autoDiscoveryCheckedRef.current ||
      !settings ||
      settings.hasCompletedAutoDiscovery ||
      navigation.screen !== "overview"
    ) {
      return;
    }
    autoDiscoveryCheckedRef.current = true;
    void (async () => {
      const extraRoots = Array.from(
        new Set(
          profiles
            .map((p) => p.uprojectPath.trim())
            .filter(Boolean)
            .map((p) => {
              const clean = p.replace(/\//g, "\\");
              const lastSlash = clean.lastIndexOf("\\");
              const projDir = lastSlash > 0 ? clean.slice(0, lastSlash) : clean;
              const parentSlash = projDir.lastIndexOf("\\");
              return parentSlash > 0 ? projDir.slice(0, parentSlash) : projDir;
            })
        )
      );
      const foundProjects = await api.discoverUnrealProjects(extraRoots).catch(() => []);
      const existingKeys = new Set(
        profiles
          .map((p) => p.uprojectPath.trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase())
          .filter(Boolean)
      );
      const newProjects = foundProjects.filter(
        (p) =>
          !existingKeys.has(
            p.uprojectPath.trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase()
          )
      );
      const hasAnyEngines = environment.engines.length > 0;
      const hasConfiguredProjects = existingKeys.size > 0;

      if (newProjects.length > 0 || (hasAnyEngines && !hasConfiguredProjects)) {
        setDiscoveredProjects(foundProjects);
        setAutoDetectFirstRun(true);
        setAutoDetectOpen(true);
      } else {
        await markAutoDiscoveryCompleted();
      }
    })();
  }, [
    booting,
    environment.engines.length,
    markAutoDiscoveryCompleted,
    navigation.screen,
    profiles,
    settings,
  ]);

  const compileProjectCpp = useCallback(
    async (
      targetProfile: BuildProfile,
      engineIdOverride: string | null,
      openAfterCompile = false,
      onlyIfNeeded = false
    ) => {
      try {
        const started = await api.compileProjectCpp(
          targetProfile.id,
          targetProfile.uprojectPath,
          engineIdOverride,
          openAfterCompile,
          onlyIfNeeded
        );
        if (!started && openAfterCompile) {
          showToast(
            t(
              `Abrindo ${targetProfile.name} no Unreal Editor…`,
              `Opening ${targetProfile.name} in Unreal Editor…`
            )
          );
        } else if (started) {
          showToast(
            openAfterCompile
              ? t(
                  `Compilando C++ de ${targetProfile.name} antes de abrir o Editor…`,
                  `Compiling C++ for ${targetProfile.name} before launching Editor…`
                )
              : t(
                  `Compilação C++ iniciada para ${targetProfile.name}…`,
                  `C++ compilation started for ${targetProfile.name}…`
                )
          );
        }
      } catch (e) {
        showToast(String(e));
      }
    },
    [showToast, t]
  );

  const dismissCppCompileStatus = useCallback((profileId: string) => {
    setCppCompileByProfile((prev) => {
      if (!(profileId in prev)) return prev;
      const next = { ...prev };
      delete next[profileId];
      return next;
    });
  }, []);

  const fetchRemote = async () => {
    if (!activeProfile || !project.gitStatus?.repoRoot) return;
    setFetchingGit(true);
    try {
      await api.gitFetch(project.gitStatus.repoRoot);
      invalidateBranchesCache(project.gitStatus.repoRoot);
      await refreshProjectAndGit(activeProfile, true);
      showToast(
        t("Branches e tags atualizadas com sucesso.", "Branches and tags updated successfully.")
      );
    } catch (e) {
      showToast(t(`Erro no git fetch: ${String(e)}`, `Git fetch error: ${String(e)}`));
    } finally {
      setFetchingGit(false);
    }
  };

  const pullBranch = async (
    branch: string,
    checkout = false
  ): Promise<GitBranchPullResult | null> => {
    const repoRoot = project.gitStatus?.repoRoot || project.inspection?.projectDir;
    if (!activeProfile || !repoRoot || !branch.trim()) return null;
    setPullingBranch(branch);
    try {
      const res = await api.gitPullBranch(repoRoot, branch, checkout);
      invalidateBranchesCache(repoRoot);
      setCachedGitStatus(repoRoot, res.status);
      let nextProfile = activeProfile;
      if (checkout) {
        const updated: BuildProfile = {
          ...activeProfile,
          gitConfig: {
            ...activeProfile.gitConfig,
            targetMode: "branch",
            targetBranch: res.branch,
            targetCommit: null,
          },
        };
        const saved = await api.saveProfile(updated);
        replaceProfile(saved);
        nextProfile = saved;
      }
      await refreshProjectAndGit(nextProfile, true);
      showToast(formatPullBranchMessage(res, t));
      return res;
    } catch (e) {
      showToast(String(e));
      return null;
    } finally {
      setPullingBranch(null);
    }
  };

  const checkoutActiveBranch = async (branch: string): Promise<boolean> => {
    const repoRoot = project.gitStatus?.repoRoot || project.inspection?.projectDir;
    if (!activeProfile || !repoRoot || !branch.trim()) return false;
    try {
      const nextStatus = await api.gitCheckoutBranch(repoRoot, branch);
      const confirmedBranch = nextStatus.currentBranch || branch;
      invalidateBranchesCache(repoRoot);
      setCachedGitStatus(repoRoot, nextStatus);
      const updated: BuildProfile = {
        ...activeProfile,
        gitConfig: {
          ...activeProfile.gitConfig,
          targetMode: "branch",
          targetBranch: confirmedBranch,
          targetCommit: null,
        },
      };
      const saved = await api.saveProfile(updated);
      replaceProfile(saved);
      await refreshProjectAndGit(saved, true);
      showToast(
        t(
          `Branch alterada para "${confirmedBranch}".`,
          `Switched branch to "${confirmedBranch}".`
        )
      );
      return true;
    } catch (e) {
      showToast(String(e));
      return false;
    }
  };

  const openProjectOverlay = async (targetProfile: BuildProfile, tab: ProjectOverlayTab) => {
    if (targetProfile.id !== activeProfileId) {
      await selectProfile(targetProfile.id);
    }
    projectOverlay.openOverlay(tab);
  };

  const quickStartPlatformBuild = async (
    targetProfile: BuildProfile,
    platform: "Win64" | "Android" | "Linux"
  ) => {
    if (pipeline.isRunning) {
      showToast(
        t(
          "Já existe uma build em execução. Acompanhe pelo Console ou adicione à Fila.",
          "A build is already running. Check the Console or add to the Queue."
        )
      );
      return;
    }
    const updated: BuildProfile = {
      ...targetProfile,
      unrealConfig: {
        ...targetProfile.unrealConfig,
        platform,
      },
    };
    const canSteam =
      platform !== "Android" &&
      updated.steamConfig.enabledInPipeline &&
      Boolean(updated.steamConfig.appId.trim());
    const mode: PipelineActionMode = canSteam ? "full_pipeline" : "unreal_only";
    try {
      const saved = await api.saveProfile(updated);
      replaceProfile(saved);
      if (saved.id !== activeProfileId) {
        setActiveProfileId(saved.id);
      }
      setDirtyDraft(false);
      setRunningProfileId(saved.id);
      pipeline.beginRun(mode, t);
      await api.startPipeline(saved, mode, null, null);
      const platLabel = platform === "Win64" ? "Windows" : platform;
      showToast(
        t(
          `Build ${platLabel} iniciada para ${saved.name} (${saved.unrealConfig.configuration}).`,
          `${platLabel} build started for ${saved.name} (${saved.unrealConfig.configuration}).`
        )
      );
    } catch (e) {
      setIsRunning(false);
      setRunningProfileId(null);
      showToast(t(`Não foi possível iniciar: ${String(e)}`, `Unable to start: ${String(e)}`));
    }
  };

  const startPipeline = async (
    mode: PipelineActionMode,
    overrideDir: string | null = null,
    profileOverride?: BuildProfile,
    runOverrides?: ScheduleBuildOverrides
  ) => {
    const target = profileOverride ?? activeProfile;
    if (!target) return;
    try {
      const saved = await api.saveProfile(target);
      replaceProfile(saved);
      setDirtyDraft(false);
      setRunningProfileId(saved.id);
      pipeline.beginRun(mode, t);
      setScreen("run");
      await api.startPipeline(saved, mode, overrideDir, runOverrides ?? null);
    } catch (e) {
      setIsRunning(false);
      setRunningProfileId(null);
      showToast(t(`Não foi possível iniciar: ${String(e)}`, `Unable to start: ${String(e)}`));
    }
  };

  const importProfileJson = async () => {
    const file = await api.pickFile(
      t("Importar configuração de build (.json)", "Import build configuration (.json)"),
      [{ name: "Build Config JSON", extensions: ["json"] }]
    );
    if (!file) return;
    try {
      const raw = await api.readTextFile(file);
      const imported = await api.importProfileJson(raw);
      const cleanName = imported.name.replace(/\s*\(Importado\)\s*$/i, "").trim();
      const target =
        activeProfile && activeProfile.uprojectPath.trim()
          ? {
              ...activeProfile,
              gitConfig: imported.gitConfig,
              versionConfig: mergeImportedVersionConfig(
                activeProfile,
                imported.versionConfig,
                history
              ),
              unrealConfig: {
                ...imported.unrealConfig,
                signPakKeyFile: activeProfile.unrealConfig.signPakKeyFile,
                packageEncryptionKeyFile:
                  activeProfile.unrealConfig.packageEncryptionKeyFile,
              },
              outputConfig: {
                ...imported.outputConfig,
                outputRootDir:
                  activeProfile.outputConfig.outputRootDir ||
                  imported.outputConfig.outputRootDir,
                zipOutputDir: activeProfile.outputConfig.zipOutputDir,
              },
              steamConfig: {
                ...imported.steamConfig,
                steamSdkPathOverride:
                  activeProfile.steamConfig.steamSdkPathOverride,
              },
              automation: imported.automation,
              notificationConfig: imported.notificationConfig,
            }
          : { ...imported, name: cleanName || imported.name };
      const saved = await api.saveProfile(target);
      const nextList = profiles.some((p) => p.id === saved.id)
        ? profiles.map((p) => (p.id === saved.id ? saved : p))
        : [saved, ...profiles];
      await activateProfile(saved, nextList);
      showToast(
        t(
          `Configuração aplicada a "${saved.name}"!`,
          `Configuration applied to "${saved.name}"!`
        )
      );
    } catch (e) {
      showToast(t(`Falha importando JSON: ${String(e)}`, `Failed importing JSON: ${String(e)}`));
    }
  };

  const resetProjectToRepo = async (
    targetProfile: BuildProfile,
    presetName: string | null = null
  ): Promise<BuildProfile | null> => {
    try {
      const updated = await api.resetProjectToRepoConfig(targetProfile, presetName);
      replaceProfile(updated);
      if (updated.id === activeProfileId) {
        setDirtyDraft(false);
        void refreshProjectAndGit(updated, true);
      }
      showToast(
        presetName
          ? t(
              `Configuração redefinida para o padrão '${presetName}' do repositório.`,
              `Configuration reset to repository '${presetName}' default.`
            )
          : t(
              "Configuração redefinida para o padrão do repositório.",
              "Configuration reset to repository default."
            )
      );
      return updated;
    } catch (e) {
      showToast(String(e));
      return null;
    }
  };

  const saveProjectToRepo = async (targetProfile: BuildProfile) => {
    try {
      const status = await api.saveProjectRepoConfig(targetProfile, true);
      showToast(
        t(
          `Padrão salvo no repositório (${status.fileName}) para ${targetProfile.unrealConfig.configuration}.`,
          `Saved repository default (${status.fileName}) for ${targetProfile.unrealConfig.configuration}.`
        )
      );
      return status;
    } catch (e) {
      showToast(String(e));
      return null;
    }
  };

  const deleteProfile = async (profile: BuildProfile) => {
    if (profiles.length <= 1) {
      // Clear uproject binding cleanly instead of refusing removal on the only project
      const cleared: BuildProfile = {
        ...profile,
        uprojectPath: "",
        name: t("Novo Projeto", "New Project"),
      };
      await saveSpecificProfile(cleared);
      showToast(t(`Projeto "${profile.name}" removido do Hub.`, `Project "${profile.name}" removed from Hub.`));
      return;
    }
    await api.deleteProfile(profile.id);
    const remaining = profiles.filter((x) => x.id !== profile.id);
    setProfiles(remaining);
    if (activeProfileId === profile.id && remaining[0]) {
      await selectProfile(remaining[0].id);
    }
    showToast(t(`Projeto "${profile.name}" removido do Hub.`, `Project "${profile.name}" removed from Hub.`));
  };

  const openExportProfile = async (target: BuildProfile) => {
    setExportedProfileTarget(target);
    setExportedJson("");
    setScreen("export_config");
    try {
      setExportedJson(await api.exportProfileJson(target.id));
    } catch (e) {
      setExportedJson(
        t(`Erro gerando prévia: ${String(e)}`, `Error generating preview: ${String(e)}`)
      );
    }
  };

  const exportLogsTxt = async () => {
    const defaultName = `unreal-build-log-${activeProfile?.versionConfig.buildNumber || "run"}.txt`;
    const path = await api.saveJsonFile(defaultName);
    if (!path) return;
    const outPath = path.replace(/\.json$/i, ".txt");
    await api.writeTextFile(outPath, formatLogsAsText(pipeline.logs));
    showToast(t(`Log exportado para ${outPath}`, `Log exported to ${outPath}`));
  };

  const exportHistoryCsv = async () => {
    const path = await api.saveJsonFile(t("historico-builds.csv", "build-history.csv"));
    if (!path) return;
    const outPath = path.replace(/\.json$/i, ".csv");
    await api.writeTextFile(outPath, formatHistoryAsCsv(history, language));
    showToast(t(`Histórico exportado para ${outPath}`, `History exported to ${outPath}`));
  };

  const openBuildDetails = useCallback(
    (entry: BuildHistoryEntry | null) => {
      setSelectedHistoryEntry(entry);
      setScreen("build_details");
    },
    [setScreen]
  );

  const toggleSidebarMode = () => {
    if (!settings) return;
    const nextMode = (settings.sidebarMode ?? "expanded") === "expanded" ? "compact" : "expanded";
    void persistSettings({ ...settings, sidebarMode: nextMode });
  };

  const completeWelcome = () => {
    if (!settings || !activeProfile) return;
    void persistSettings({
      ...settings,
      hasCompletedWelcome: true,
      lastSeenAppVersion: updates.currentAppVersion,
    });
    setScreen(pipeline.isRunning ? "run" : "overview");
  };

  const dismissPatchNotes = () => {
    setPatchNotesOpen(false);
    if (settings && (settings.lastSeenAppVersion || "") !== updates.currentAppVersion) {
      void persistSettings({ ...settings, lastSeenAppVersion: updates.currentAppVersion });
    }
  };

  const handlePipelineFinished = async (payload: PipelineFinishedEvent) => {
    const stageAtEnd = pipeline.progress?.stage || "build";
    pipeline.markStopped();
    setRunningProfileId(null);
    setCancelModalOpen(false);
    closeFlow.dismissActiveTaskExit();

    const [updatedProfiles, updatedHist] = await Promise.all([
      api.listProfiles().catch(() => null),
      api.listBuildHistory().catch(() => null),
    ]);
    if (updatedProfiles) setProfiles(updatedProfiles);
    if (updatedHist) setHistory(updatedHist);

    const refreshedActive = updatedProfiles?.find((p) => p.id === activeProfileId) ?? null;
    if (refreshedActive) {
      void refreshDiskAndSdk(refreshedActive, settings);
    }

    const mode = pipeline.lastRunActionMode;
    const profName =
      payload.historyEntry?.profileName ||
      refreshedActive?.name ||
      profiles.find((p) => p.id === activeProfileId)?.name ||
      "Unreal Build Studio";
    const buildNum =
      payload.historyEntry?.buildNumber ?? refreshedActive?.versionConfig.buildNumber ?? 1;
    const steamBranch =
      payload.historyEntry?.steamBranch ||
      refreshedActive?.steamConfig.setLiveBranch?.trim() ||
      "default";
    const bannerBase = {
      subtitle: `${profName} · Build #${buildNum}`,
      theme: normalizeThemeMode(settings?.theme),
      accentColor: settings?.appAccent || "mint",
      language,
    };

    if (payload.ok) {
      pipeline.markSucceeded(mode);
      if (payload.historyEntry) {
        openBuildDetails(payload.historyEntry);
      } else {
        showToast(t("Ação concluída com sucesso!", "Action completed successfully!"));
      }
      const { title, body } = describePipelineSuccess(mode, steamBranch, t);
      await notifyPipelineSucceeded(settings, {
        ...bannerBase,
        kind: "success",
        title,
        body,
        screenTarget: payload.historyEntry ? "build_details" : "history",
      });
      return;
    }

    const err = payload.error || t("Execução encerrada.", "Execution ended.");
    if (payload.historyEntry) {
      setSelectedHistoryEntry(payload.historyEntry);
    }
    if (isCancellation(err, payload.historyEntry)) {
      pipeline.markCancelled();
      setScreen("cancelled");
      return;
    }

    pipeline.markFailed(err, stageAtEnd);
    if (opensFailureScreen(mode)) {
      setScreen("failure");
    } else {
      showToast(err);
    }
    await notifyPipelineFailed(settings, {
      ...bannerBase,
      kind: "failed",
      title: t(`Falha na etapa de ${stageAtEnd}`, `Failed during ${stageAtEnd}`),
      body: err,
      screenTarget: "failure",
    });
  };

  const handleTrayCommand = async ({ action, profileId }: TrayCommandEvent) => {
    let chosenProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

    if (profileId && profileId !== activeProfileId) {
      const found = profiles.find((p) => p.id === profileId);
      if (found) {
        chosenProfile = found;
        await selectProfile(found.id);
      }
    }

    if (action === "switch_profile") return;
    if (action === "cancel") {
      await api.cancelPipeline().catch(() => {});
      return;
    }
    if (!chosenProfile) return;

    if (action === "build") {
      await startPipeline("unreal_only", null, chosenProfile);
    } else if (action === "full") {
      await startPipeline("full_pipeline", null, chosenProfile);
    } else if (action === "upload") {
      const dir = resolveUploadSourceDir(
        existingUploadDir,
        history,
        chosenProfile.id,
        previews.previewOutDir
      );
      await startPipeline("steam_only", dir, chosenProfile);
    }
  };

  const handleTrayNavigate = (target: string) => {
    if (target === "settings:updates") {
      navigation.openSettings("updates");
      return;
    }
    if (target === "settings") {
      navigation.openSettings("tray");
      return;
    }
    setScreen(target as ScreenId);
  };

  useAutomationRunEvents({
    onAutomatedRunStarted: (ev) => {
      pipeline.beginAutomatedRun(ev.mode);
      showToast(
        t(
          `Build automática iniciada: ${ev.profileName}`,
          `Automated build started: ${ev.profileName}`
        )
      );
    },
    onDispatchFailed: (ev) => {
      showToast(
        t(
          `Não foi possível iniciar ${ev.profileName} pela fila: ${ev.error}`,
          `Could not start ${ev.profileName} from the queue: ${ev.error}`
        )
      );
    },
  });

  useTauriEvent<PipelineFinishedEvent>("pipeline-finished", handlePipelineFinished);
  useTauriEvent<PipelineStageCompletedEvent>("pipeline-stage-completed", () =>
    notifyStageCompleted(settings)
  );
  useTauriEvent<McpProfilesChangedEvent>("mcp-profiles-changed", async (event) => {
    const refreshed = await api.listProfiles().catch(() => null);
    if (refreshed) setProfiles(refreshed);
    const name = refreshed?.find((p) => p.id === event.profileId)?.name ?? event.profileId;
    showToast(describeMcpProfileChange(event, name, t));
  });
  useTauriEvent<GlobalSettings>("mcp-settings-changed", (next) => {
    setSettings(next);
    showToast(t("Configurações alteradas via MCP.", "Settings changed through MCP."));
  });
  useTauriEvent<string>("tray-navigate", handleTrayNavigate);
  useTauriEvent<TrayCommandEvent>("tray-command", handleTrayCommand);
  useTauriEvent<CppCompileProgressEvent>("cpp-compile-progress", (evt) => {
    setCppCompileByProfile((prev) => ({ ...prev, [evt.profileId]: evt }));
    if (evt.done) {
      if (evt.ok) {
        showToast(evt.message);
        window.setTimeout(() => {
          setCppCompileByProfile((prev) => {
            const cur = prev[evt.profileId];
            if (!cur || !cur.done || !cur.ok) return prev;
            const next = { ...prev };
            delete next[evt.profileId];
            return next;
          });
        }, 5000);
      } else {
        showToast(evt.error || evt.message);
      }
    }
  });

  return {
    booting,
    startup,
    toast,
    showToast,
    t,
    language,
    navigation,
    settingsState,
    appearance,
    profilesState,
    project,
    projectOverlay,
    runningProfileId,
    cppCompileByProfile,
    autoDetect: {
      open: autoDetectOpen,
      firstRun: autoDetectFirstRun,
      scanning: autoDetectScanning,
      applying: autoDetectApplying,
      discoveredProjects,
      openModal: openAutoDetectModal,
      rescan: runAutoDetectScan,
      dismiss: dismissAutoDetectModal,
      apply: applyAutoDetectSelection,
    },
    environment,
    updates,
    pipeline,
    previews,
    closeFlow,
    traySnapshot,
    history,
    setHistory,
    selectedHistoryEntry,
    setSelectedHistoryEntry,
    existingUploadDir,
    setExistingUploadDir,
    exportedProfileTarget,
    exportedJson,
    fetchingGit,
    pullingBranch,
    aura: {
      state: auraState,
      progressPercent: auraProgressPercent,
      previewState: previewAuraState,
      setPreviewState: setPreviewAuraState,
      particlesEnabled: settings?.ambientParticles !== false,
    },
    modals: {
      cancelModalOpen,
      setCancelModalOpen,
      cleanupModalOpen,
      setCleanupModalOpen,
      patchNotesOpen,
      setPatchNotesOpen,
    },
    actions: {
      selectProfile,
      changeTheme,
      changeAppAccent,
      saveSettingsNow,
      browseUproject,
      rescanEnvironment,
      fetchRemote,
      pullBranch,
      checkoutActiveBranch,
      startPipeline,
      importProfileJson,
      deleteProfile,
      openExportProfile,
      exportLogsTxt,
      exportHistoryCsv,
      openBuildDetails,
      toggleSidebarMode,
      completeWelcome,
      dismissPatchNotes,
      saveSpecificProfile,
      openPlatformBuild,
      openProjectOverlay,
      quickStartPlatformBuild,
      compileProjectCpp,
      dismissCppCompileStatus,
      openAutoDetectModal,
      createHubGameProfile,
      resetProjectToRepo,
      saveProjectToRepo,
    },
  };
}

export type AppController = ReturnType<typeof useAppController>;

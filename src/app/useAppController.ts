import { useCallback, useEffect, useState } from "react";
import type React from "react";
import { api } from "../api/tauri";
import { tx } from "../i18n";
import type { ScreenId } from "../components/ForgeUI";
import type {
  BuildHistoryEntry,
  BuildProfile,
  GlobalSettings,
  PipelineActionMode,
  PipelineStageCompletedEvent,
  ThemeMode,
} from "../types/models";
import { normalizeThemeMode } from "../utils/format";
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
import { useScreenNavigation } from "./hooks/useScreenNavigation";
import { useSettingsState } from "./hooks/useSettingsState";
import { useTraySnapshotSync } from "./hooks/useTraySnapshotSync";
import { formatHistoryAsCsv, formatLogsAsText } from "./services/exporters";
import {
  describePipelineSuccess,
  notifyPipelineFailed,
  notifyPipelineSucceeded,
  notifyStageCompleted,
} from "./services/pipelineNotifications";
import { runThemeRevealTransition } from "./services/themeTransition";
import { loadWorkspaceSnapshot, resolveInitialRoute } from "./services/workspaceBootstrap";

export type ProfileNameRequest =
  | { kind: "create"; initialName: string }
  | { kind: "duplicate"; source: BuildProfile; initialName: string };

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
  const environment = useEnvironmentStatus();
  const { refreshDiskAndSdk } = environment;
  const updates = useAppUpdates();
  const pipeline = usePipelineRun(setScreen);

  const [history, setHistory] = useState<BuildHistoryEntry[]>([]);
  const [selectedHistoryEntry, setSelectedHistoryEntry] = useState<BuildHistoryEntry | null>(null);
  const [existingUploadDir, setExistingUploadDir] = useState<string | null>(null);
  const [exportedProfileTarget, setExportedProfileTarget] = useState<BuildProfile | null>(null);
  const [exportedJson, setExportedJson] = useState("");
  const [fetchingGit, setFetchingGit] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [patchNotesOpen, setPatchNotesOpen] = useState(false);
  const [profileNameRequest, setProfileNameRequest] = useState<ProfileNameRequest | null>(null);

  const previews = useLivePreviews(
    activeProfile,
    project.inspection,
    project.gitStatus,
    project.ghSummary,
    navigation.screen
  );

  const closeFlow = useAppCloseFlow(settings, pipeline.isRunning, persistSettings);

  const traySnapshot = useTraySnapshotSync(
    {
      theme: settings?.theme,
      language: settings?.language,
      profiles,
      activeProfile,
      engines: environment.engines,
      engineAssociation: project.inspection?.engineAssociation || "",
      gitStatus: project.gitStatus,
      ghSummary: project.ghSummary,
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

  useEffect(() => {
    const theme: ThemeMode = normalizeThemeMode(settings?.theme);
    const accent = activeProfile?.accentColor || "mint";
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-accent", accent);
  }, [settings?.theme, activeProfile?.accentColor]);

  const { setUpdateStatus, setUpdaterSnapshot } = updates;
  const { setGlobalSecrets } = settingsState;
  const { setIsRunning } = pipeline;
  const { discoverEnvironment } = environment;

  useEffect(() => {
    let alive = true;
    const isAlive = () => alive;

    async function bootstrap() {
      try {
        const snapshot = await loadWorkspaceSnapshot();
        if (!alive) return;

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
        setBooting(false);

        const initial = route.profile;
        void Promise.allSettled([
          discoverEnvironment(isAlive),
          initial
            ? api
                .getProfileSecretsStatus(initial.id)
                .then((s) => alive && setProfileSecrets(s))
            : Promise.resolve(),
          refreshProjectAndGit(initial, true),
          refreshDiskAndSdk(initial, snapshot.settings),
        ]);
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

  const activateProfile = async (profile: BuildProfile, nextList: BuildProfile[]) => {
    setProfiles(nextList);
    setActiveProfileId(profile.id);
    if (settings) {
      void persistSettings({ ...settings, activeProfileId: profile.id });
    }
    await refreshProjectAndGit(profile, true);
    await refreshDiskAndSdk(profile, settings);
    setScreen(profile.uprojectPath.trim() ? "overview" : "onboarding");
  };

  const selectProfile = async (id: string) => {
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
      void refreshProjectAndGit(target, true);
      void refreshDiskAndSdk(target, settings);
      if (!target.uprojectPath.trim()) {
        setScreen("onboarding");
      }
    }
  };

  const changeTheme = async (theme: ThemeMode, ev?: React.MouseEvent<HTMLButtonElement>) => {
    if (!settings || normalizeThemeMode(settings.theme) === theme) return;
    const next = { ...settings, theme };
    await runThemeRevealTransition(theme, ev?.currentTarget, () => setSettings(next));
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

  const fetchRemote = async () => {
    if (!activeProfile || !project.gitStatus?.repoRoot) return;
    setFetchingGit(true);
    try {
      await api.gitFetch(project.gitStatus.repoRoot);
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

  const startPipeline = async (
    mode: PipelineActionMode,
    overrideDir: string | null = null,
    profileOverride?: BuildProfile
  ) => {
    const target = profileOverride ?? activeProfile;
    if (!target) return;
    try {
      const saved = await api.saveProfile(target);
      replaceProfile(saved);
      setDirtyDraft(false);
      pipeline.beginRun(mode, t);
      setScreen("run");
      await api.startPipeline(saved, mode, overrideDir);
    } catch (e) {
      setIsRunning(false);
      showToast(t(`Não foi possível iniciar: ${String(e)}`, `Unable to start: ${String(e)}`));
    }
  };

  const importProfileJson = async () => {
    const file = await api.pickFile(
      t("Importar perfil JSON (.buildprofile.json)", "Import profile JSON (.buildprofile.json)"),
      [{ name: "JSON Profile", extensions: ["json"] }]
    );
    if (!file) return;
    try {
      const raw = await api.readTextFile(file);
      const imported = await api.importProfileJson(raw);
      await activateProfile(imported, [imported, ...profiles]);
      setProfileSecrets(EMPTY_PROFILE_SECRETS);
      showToast(
        t(
          `Perfil "${imported.name}" importado! Revise os caminhos locais e credenciais.`,
          `Profile "${imported.name}" imported! Review local paths and credentials.`
        )
      );
    } catch (e) {
      showToast(t(`Falha importando JSON: ${String(e)}`, `Failed importing JSON: ${String(e)}`));
    }
  };

  const submitProfileName = async (name: string) => {
    const request = profileNameRequest;
    const cleanName = name.trim();
    if (!cleanName || !request) return;
    try {
      const created =
        request.kind === "duplicate"
          ? await api.duplicateProfile(request.source.id, cleanName)
          : await api.createProfile(cleanName);
      setProfileNameRequest(null);
      await activateProfile(created, [created, ...profiles]);
      showToast(t(`Perfil "${created.name}" pronto!`, `Profile "${created.name}" ready!`));
    } catch (err) {
      showToast(
        t(`Erro criando perfil: ${String(err)}`, `Error creating profile: ${String(err)}`)
      );
    }
  };

  const deleteProfile = async (profile: BuildProfile) => {
    if (profiles.length <= 1) return;
    await api.deleteProfile(profile.id);
    const remaining = profiles.filter((x) => x.id !== profile.id);
    setProfiles(remaining);
    if (activeProfileId === profile.id && remaining[0]) {
      await selectProfile(remaining[0].id);
    }
    showToast(t(`Perfil "${profile.name}" removido.`, `Profile "${profile.name}" deleted.`));
  };

  const openExportProfile = async (target: BuildProfile) => {
    setExportedProfileTarget(target);
    try {
      setExportedJson(await api.exportProfileJson(target.id));
    } catch (e) {
      setExportedJson(
        t(`Erro gerando prévia: ${String(e)}`, `Error generating preview: ${String(e)}`)
      );
    }
    setScreen("export_profile");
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
    setScreen(
      !activeProfile.uprojectPath.trim() ? "onboarding" : pipeline.isRunning ? "run" : "overview"
    );
  };

  const dismissPatchNotes = () => {
    setPatchNotesOpen(false);
    if (settings && (settings.lastSeenAppVersion || "") !== updates.currentAppVersion) {
      void persistSettings({ ...settings, lastSeenAppVersion: updates.currentAppVersion });
    }
  };

  const requestNewProfile = () => setProfileNameRequest({ kind: "create", initialName: "" });

  const requestDuplicateProfile = (source: BuildProfile) =>
    setProfileNameRequest({
      kind: "duplicate",
      source,
      initialName: `${source.name} (${t("Cópia", "Copy")})`,
    });

  const handlePipelineFinished = async (payload: PipelineFinishedEvent) => {
    const stageAtEnd = pipeline.progress?.stage || "build";
    pipeline.markStopped();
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
      accentColor: refreshedActive?.accentColor || "mint",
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

    if (action === "sync") {
      await startPipeline("git_only", null, chosenProfile);
    } else if (action === "build") {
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
  useTauriEvent<string>("tray-navigate", handleTrayNavigate);
  useTauriEvent<TrayCommandEvent>("tray-command", handleTrayCommand);

  return {
    booting,
    toast,
    showToast,
    t,
    language,
    navigation,
    settingsState,
    appearance,
    profilesState,
    project,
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
    modals: {
      cancelModalOpen,
      setCancelModalOpen,
      cleanupModalOpen,
      setCleanupModalOpen,
      patchNotesOpen,
      setPatchNotesOpen,
      profileNameRequest,
      setProfileNameRequest,
    },
    actions: {
      selectProfile,
      changeTheme,
      saveSettingsNow,
      browseUproject,
      rescanEnvironment,
      fetchRemote,
      startPipeline,
      importProfileJson,
      submitProfileName,
      deleteProfile,
      openExportProfile,
      exportLogsTxt,
      exportHistoryCsv,
      openBuildDetails,
      toggleSidebarMode,
      completeWelcome,
      dismissPatchNotes,
      requestNewProfile,
      requestDuplicateProfile,
    },
  };
}

export type AppController = ReturnType<typeof useAppController>;

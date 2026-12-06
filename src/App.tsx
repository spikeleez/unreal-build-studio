import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { listen } from "@tauri-apps/api/event";
import {
  MODAL_SPRING,
  PREMIUM_EASE,
  SCREEN_VARIANTS,
} from "./components/MotionPrimitives";
import type {
  AppLanguage,
  AppUpdaterSnapshot,
  ArtifactCleanupResult,
  BuildHistoryEntry,
  BuildProfile,
  CloseBehavior,
  DiskVolumeInfo,
  EngineInstallation,
  GitCommitInfo,
  GitHubRepoSummary,
  GitRepoStatus,
  GlobalSecretsStatus,
  GlobalSettings,
  IdeInstallation,
  LogLineEvent,
  NotificationMode,
  PipelineActionMode,
  PipelineProgressEvent,
  PipelineStageCompletedEvent,
  ProfileAccentColor,
  ProfileSecretsStatus,
  ProjectInspection,
  SteamGuardPromptEvent,
  SteamSdkInfo,
  ThemeMode,
  TrayProfileSummary,
  TraySnapshot,
  VdfPreview,
} from "./types/models";
import { api, type AppUpdateStatus } from "./api/tauri";
import { I18nProvider, tx } from "./i18n";
import {
  ForgeButton,
  ForgeFieldLabel,
  ForgeModal,
  ForgeSidebar,
  ForgeTextField,
  ForgeTitleBar,
  type ScreenId,
} from "./components/ForgeUI";
import {
  ActiveTaskExitModal,
  CloseAppModal,
} from "./components/TrayUI";
import {
  buildSteamRecommendedUnrealConfig,
  formatBytes,
  normalizeThemeMode,
  resolveEngineForProfile,
  resolveTargetBranchDisplay,
  resolveTargetCommitDisplay,
} from "./utils/format";
import {
  OnboardingView,
  OverviewView,
} from "./views/OnboardingAndOverviewView";
import { SourceView, VersionView } from "./views/SourceAndVersionView";
import {
  AdvancedUnrealView,
  MapsPickerView,
  UnrealView,
} from "./views/UnrealMapsAdvancedView";
import {
  CleanupConfirmModal,
  OutputDiskView,
} from "./views/OutputDiskView";
import {
  DepotsView,
  SteamGuardView,
  SteamView,
} from "./views/SteamAndDepotsView";
import {
  CancelConfirmModal,
  CancelledView,
  ExecutionLogsView,
  FailureResumeView,
  ReviewView,
  type ReviewScope,
} from "./views/PipelineExecutionViews";
import {
  BuildDetailsView,
  HistoryView,
} from "./views/HistoryAndDetailsView";
import {
  ExportProfileView,
  ProfilesView,
} from "./views/ProfilesAndExportView";
import { SettingsView, type SettingsTab } from "./views/SettingsView";
import { AutomationView } from "./views/AutomationView";
import { useAutomationRunEvents } from "./hooks/useAutomationRunEvents";
import {
  PatchNotesModal,
  WelcomeView,
} from "./views/WelcomeAndPatchNotesView";
import { UserProfileView } from "./views/UserProfileView";
import { NotificationsView } from "./views/NotificationsView";
import { playNotificationSound } from "./utils/sound";

const EMPTY_SECRETS: ProfileSecretsStatus = {
  hasSteamUsername: false,
  steamUsernameMasked: "",
  hasSteamPassword: false,
  hasPakSignPassword: false,
};

const SCREEN_ORDER: ScreenId[] = [
  "welcome",
  "onboarding",
  "overview",
  "source",
  "version",
  "unreal",
  "maps",
  "advanced",
  "output",
  "steam",
  "depots",
  "steam_guard",
  "notifications",
  "review",
  "run",
  "failure",
  "cancelled",
  "history",
  "build_details",
  "automation",
  "profiles",
  "export_profile",
  "user_profile",
  "settings",
];

export const App: React.FC = () => {
  const [booting, setBooting] = useState(true);
  const [screen, setScreen] = useState<ScreenId>("overview");
  const prevScreenRef = useRef<ScreenId>("overview");
  const navDirRef = useRef<number>(1);
  if (screen !== prevScreenRef.current) {
    const prevIdx = SCREEN_ORDER.indexOf(prevScreenRef.current);
    const nextIdx = SCREEN_ORDER.indexOf(screen);
    navDirRef.current = nextIdx >= prevIdx ? 1 : -1;
    prevScreenRef.current = screen;
  }
  const navDir = navDirRef.current;
  const [reviewScope, setReviewScope] = useState<ReviewScope>("full");

  const [settings, setSettings] = useState<GlobalSettings | null>(null);
  const [globalSecrets, setGlobalSecrets] = useState<GlobalSecretsStatus>({
    hasGithubPat: false,
  });
  const [profiles, setProfiles] = useState<BuildProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>("");
  const [profileSecrets, setProfileSecrets] =
    useState<ProfileSecretsStatus>(EMPTY_SECRETS);

  const [engines, setEngines] = useState<EngineInstallation[]>([]);
  const [ides, setIdes] = useState<IdeInstallation[]>([]);
  const [inspection, setInspection] = useState<ProjectInspection | null>(null);
  const [gitStatus, setGitStatus] = useState<GitRepoStatus | null>(null);
  const [commits, setCommits] = useState<GitCommitInfo[]>([]);
  const [ghSummary, setGhSummary] = useState<GitHubRepoSummary | null>(null);
  const [sdkInfo, setSdkInfo] = useState<SteamSdkInfo | null>(null);
  const [diskInfo, setDiskInfo] = useState<DiskVolumeInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null);
  const [updaterSnapshot, setUpdaterSnapshot] = useState<AppUpdaterSnapshot | null>(null);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null);

  const [history, setHistory] = useState<BuildHistoryEntry[]>([]);
  const [selectedHistoryEntry, setSelectedHistoryEntry] =
    useState<BuildHistoryEntry | null>(null);

  const [previewOutDir, setPreviewOutDir] = useState("");
  const [previewZipPath, setPreviewZipPath] = useState("");
  const [uatPreviewCmd, setUatPreviewCmd] = useState("");
  const [vdfPreview, setVdfPreview] = useState<VdfPreview | null>(null);
  const [existingUploadDir, setExistingUploadDir] = useState<string | null>(null);

  const [exportedProfileTarget, setExportedProfileTarget] =
    useState<BuildProfile | null>(null);
  const [exportedJson, setExportedJson] = useState("");

  // Execution state
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<PipelineProgressEvent | null>(null);
  const [logs, setLogs] = useState<LogLineEvent[]>([]);
  const [elapsedSecs, setElapsedSecs] = useState(0);
  const [steamGuardPrompt, setSteamGuardPrompt] =
    useState<SteamGuardPromptEvent | null>(null);
  const [lastRunError, setLastRunError] = useState<string | null>(null);
  const [lastRunErrorStage, setLastRunErrorStage] = useState<string | null>(null);
  const [lastRunActionMode, setLastRunActionMode] =
    useState<PipelineActionMode>("full_pipeline");
  const [trayStageTrack, setTrayStageTrack] = useState({
    gitSyncDone: false,
    buildStageDone: false,
    steamStageDone: false,
  });

  // UI flags & modals
  const [dirtyDraft, setDirtyDraft] = useState(false);
  const [fetchingGit, setFetchingGit] = useState(false);
  const [rescanningEnv, setRescanningEnv] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const [activeTaskExitOpen, setActiveTaskExitOpen] = useState(false);
  const [patchNotesOpen, setPatchNotesOpen] = useState(false);
  const [settingsRequestedTab, setSettingsRequestedTab] =
    useState<SettingsTab | null>(null);

  const [nameModalMode, setNameModalMode] = useState<
    null | { kind: "create" } | { kind: "duplicate"; source: BuildProfile }
  >(null);
  const [nameModalValue, setNameModalValue] = useState("");

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null,
    [profiles, activeProfileId]
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply theme & profile accent to root CSS variables
  useEffect(() => {
    const theme: ThemeMode = normalizeThemeMode(settings?.theme);
    const accent = activeProfile?.accentColor || "mint";
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-accent", accent);
  }, [settings?.theme, activeProfile?.accentColor]);

  const activeProfileIdRef = useRef(activeProfileId);
  activeProfileIdRef.current = activeProfileId;
  const lastModeRef = useRef(lastRunActionMode);
  lastModeRef.current = lastRunActionMode;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const elapsedSecsRef = useRef(elapsedSecs);
  elapsedSecsRef.current = elapsedSecs;
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;
  const historyRef = useRef(history);
  historyRef.current = history;
  const previewOutDirRef = useRef(previewOutDir);
  previewOutDirRef.current = previewOutDir;
  const existingUploadDirRef = useRef(existingUploadDir);
  existingUploadDirRef.current = existingUploadDir;
  const isRunningRef = useRef(isRunning);
  isRunningRef.current = isRunning;
  const gitRefreshSeqRef = useRef(0);

  // Helpers for async non-blocking refresh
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
      try {
        const insp = await api.inspectProject(profile.uprojectPath);
        if (reqSeq !== gitRefreshSeqRef.current) return;
        setInspection(insp);
        if (insp.gitRepoRoot) {
          const gs = await api.gitInspectRepo(insp.projectDir);
          if (reqSeq !== gitRefreshSeqRef.current) return;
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
              .gitListCommits(gs.repoRoot, targetRef, 40)
              .catch(async () =>
                targetRef !== "HEAD"
                  ? api.gitListCommits(gs.repoRoot, "HEAD", 40).catch(() => [])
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
                      .gitListCommits(syncedGs.repoRoot, syncedGs.defaultBranch, 40)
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
                        .gitListCommits(gs.repoRoot, summary.defaultBranch, 40)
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
    []
  );

  const refreshDiskAndSdk = useCallback(
    async (profile: BuildProfile | null, currentSettings: GlobalSettings | null) => {
      if (profile) {
        const root =
          profile.outputConfig.outputRootDir.trim() ||
          currentSettings?.defaultBuildsRoot ||
          "";
        api
          .getDiskVolumeInfo(root)
          .then(setDiskInfo)
          .catch(() => {});

        const sdkPath =
          profile.steamConfig.steamSdkPathOverride.trim() ||
          currentSettings?.defaultSteamSdkPath ||
          "";
        if (sdkPath) {
          api
            .inspectSteamSdk(sdkPath)
            .then(setSdkInfo)
            .catch(() => {});
        } else {
          setSdkInfo(null);
        }
      }
    },
    []
  );

  // Non-blocking staged startup (Step A: instant local JSON; Step B: background discovery)
  useEffect(() => {
    let alive = true;

    async function bootstrap() {
      try {
        const [
          loadedSettings,
          loadedProfiles,
          loadedHist,
          loadedGlobalSec,
          appMeta,
          initialUpdaterSnap,
          running,
        ] =
          await Promise.all([
            api.getGlobalSettings(),
            api.listProfiles(),
            api.listBuildHistory().catch(() => [] as BuildHistoryEntry[]),
            api.getGlobalSecretsStatus().catch(() => ({ hasGithubPat: false })),
            api.getAppUpdateStatus().catch(() => null),
            api.getAppUpdaterSnapshot().catch(() => null),
            api.isPipelineRunning().catch(() => false),
          ]);

        if (!alive) return;

        setSettings(loadedSettings);
        setProfiles(loadedProfiles);
        setHistory(loadedHist);
        setGlobalSecrets(loadedGlobalSec);
        if (appMeta) setUpdateStatus(appMeta);
        if (initialUpdaterSnap) setUpdaterSnapshot(initialUpdaterSnap);
        setIsRunning(running);

        const initial =
          loadedProfiles.find(
            (p) => p.id === loadedSettings.activeProfileId
          ) ??
          loadedProfiles[0] ??
          null;

        if (initial) {
          setActiveProfileId(initial.id);
          const detectedVersion =
            appMeta?.currentVersion ||
            initialUpdaterSnap?.currentVersion ||
            "1.1.0";
          if (!loadedSettings.hasCompletedWelcome) {
            setScreen(running ? "run" : "welcome");
          } else {
            if (!initial.uprojectPath.trim()) {
              setScreen("onboarding");
            } else {
              setScreen(running ? "run" : "overview");
            }
            if ((loadedSettings.lastSeenAppVersion || "") !== detectedVersion) {
              setPatchNotesOpen(true);
            }
          }
        }
        setBooting(false);

        // Background non-blocking hydration after window paints
        Promise.allSettled([
          api.discoverEngines().then((e) => alive && setEngines(e)),
          api.discoverIdes().then((i) => alive && setIdes(i)),
          initial
            ? api
                .getProfileSecretsStatus(initial.id)
                .then((s) => alive && setProfileSecrets(s))
            : Promise.resolve(),
          refreshProjectAndGit(initial, true),
          refreshDiskAndSdk(initial, loadedSettings),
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
  }, [refreshProjectAndGit, refreshDiskAndSdk, showToast]);

  useAutomationRunEvents({
    onAutomatedRunStarted: (ev) => {
      setLogs([]);
      setElapsedSecs(0);
      setSteamGuardPrompt(null);
      setLastRunError(null);
      setLastRunErrorStage(null);
      setLastRunActionMode(ev.mode);
      setTrayStageTrack({
        gitSyncDone: false,
        buildStageDone: false,
        steamStageDone: false,
      });
      setIsRunning(true);
      showToast(
        tx(
          settingsRef.current?.language,
          `Build automática iniciada: ${ev.profileName}`,
          `Automated build started: ${ev.profileName}`
        )
      );
    },
    onDispatchFailed: (ev) => {
      showToast(
        tx(
          settingsRef.current?.language,
          `Não foi possível iniciar ${ev.profileName} pela fila: ${ev.error}`,
          `Could not start ${ev.profileName} from the queue: ${ev.error}`
        )
      );
    },
  });

  // Event listeners from Rust backend
  useEffect(() => {
    const unsubs: (() => void)[] = [];

    listen<LogLineEvent>("pipeline-log", (ev) => {
      setLogs((prev) => {
        const next = prev.length > 3500 ? prev.slice(-2500) : prev;
        return [...next, ev.payload];
      });
    }).then((u) => unsubs.push(u));

    listen<PipelineProgressEvent>("pipeline-progress", (ev) => {
      setProgress(ev.payload);
      setIsRunning(ev.payload.running);
      const stLower = ev.payload.stage.toLowerCase();
      setTrayStageTrack((prev) => ({
        gitSyncDone:
          prev.gitSyncDone ||
          stLower.includes("version") ||
          stLower.includes("unreal") ||
          stLower.includes("cook") ||
          stLower.includes("build") ||
          stLower.includes("zip") ||
          stLower.includes("steam"),
        buildStageDone:
          prev.buildStageDone ||
          stLower.includes("zip") ||
          stLower.includes("steam"),
        steamStageDone: prev.steamStageDone,
      }));
    }).then((u) => unsubs.push(u));

    listen<SteamGuardPromptEvent>("steam-guard-prompt", (ev) => {
      setSteamGuardPrompt(ev.payload);
      setScreen("steam_guard");
      void api.showMainWindow("steam_guard");
    }).then((u) => unsubs.push(u));

    listen<{ runId: string; message?: string }>("steam-guard-resolved", () => {
      setSteamGuardPrompt(null);
      setScreen((cur) => (cur === "steam_guard" ? "run" : cur));
    }).then((u) => unsubs.push(u));

    listen<PipelineStageCompletedEvent>(
      "pipeline-stage-completed",
      async () => {
        const curSettings = settingsRef.current;
        const notifMode: NotificationMode =
          curSettings?.notificationMode ??
          (curSettings?.notifyOnComplete === false ? "off" : "banner_and_sound");
        if (notifMode === "off" || curSettings?.notifyOnStageComplete === false) {
          return;
        }
        const allowSound =
          notifMode === "banner_and_sound" || notifMode === "sound_only";
        if (!allowSound) return;
        const activeNow = await api.isMainWindowActive().catch(() => true);
        if (!activeNow || (curSettings?.notifySoundWhenFocused ?? true)) {
          void playNotificationSound(
            "stage",
            curSettings?.notificationSoundPreset ?? "chime",
            curSettings?.notificationVolume ?? 75
          );
        }
      }
    ).then((u) => unsubs.push(u));

    listen<{
      runId: string;
      ok: boolean;
      error?: string;
      historyEntry?: BuildHistoryEntry | null;
    }>("pipeline-finished", async (ev) => {
      const stageAtEnd = progressRef.current?.stage || "build";
      setIsRunning(false);
      setSteamGuardPrompt(null);
      setCancelModalOpen(false);
      setActiveTaskExitOpen(false);

      const [updatedProfiles, updatedHist] = await Promise.all([
        api.listProfiles().catch(() => null),
        api.listBuildHistory().catch(() => null),
      ]);
      if (updatedProfiles) setProfiles(updatedProfiles);
      if (updatedHist) setHistory(updatedHist);

      const activeId = activeProfileIdRef.current;
      const refreshedActive =
        updatedProfiles?.find((p) => p.id === activeId) ?? null;
      if (refreshedActive) {
        void refreshDiskAndSdk(refreshedActive, settingsRef.current);
      }

      const mode = lastModeRef.current;
      const curSettings = settingsRef.current;
      const curLang: AppLanguage = curSettings?.language || "pt-BR";
      const tr = (pt: string, en: string) => tx(curLang, pt, en);
      const profName =
        ev.payload.historyEntry?.profileName ||
        refreshedActive?.name ||
        profilesRef.current.find((p) => p.id === activeId)?.name ||
        "Unreal Build Studio";
      const buildNum =
        ev.payload.historyEntry?.buildNumber ??
        refreshedActive?.versionConfig.buildNumber ??
        1;
      const steamBranch =
        ev.payload.historyEntry?.steamBranch ||
        refreshedActive?.steamConfig.setLiveBranch?.trim() ||
        "default";

      if (ev.payload.ok) {
        setLastRunError(null);
        setLastRunErrorStage(null);
        setTrayStageTrack({
          gitSyncDone: true,
          buildStageDone: mode !== "git_only",
          steamStageDone: mode === "full_pipeline" || mode === "steam_only",
        });
        if (ev.payload.historyEntry) {
          setSelectedHistoryEntry(ev.payload.historyEntry);
          setScreen("build_details");
        } else {
          showToast(tr("Ação concluída com sucesso!", "Action completed successfully!"));
        }

        const notifMode: NotificationMode =
          curSettings?.notificationMode ??
          (curSettings?.notifyOnComplete === false ? "off" : "banner_and_sound");
        if (notifMode !== "off" && curSettings?.notifyOnSuccess !== false) {
          const activeNow = await api.isMainWindowActive().catch(() => true);
          const allowSound =
            notifMode === "banner_and_sound" || notifMode === "sound_only";
          const allowBanner =
            notifMode === "banner_and_sound" || notifMode === "banner_only";

          if (
            allowSound &&
            (!activeNow || (curSettings?.notifySoundWhenFocused ?? true))
          ) {
            void playNotificationSound(
              "success",
              curSettings?.notificationSoundPreset ?? "chime",
              curSettings?.notificationVolume ?? 75
            );
          }

          if (
            allowBanner &&
            (!activeNow || Boolean(curSettings?.notifyBannerWhenFocused))
          ) {
            const title =
              mode === "git_only"
                ? tr("Git sincronizado", "Git synced")
                : mode === "unreal_only"
                ? tr("Build concluída", "Build completed")
                : mode === "steam_only"
                ? tr("Envio à Steam concluído", "Steam upload completed")
                : tr("Pipeline concluída", "Pipeline completed");
            const body =
              mode === "git_only"
                ? tr(
                    "Repositório atualizado com sucesso em segundo plano.",
                    "Repository updated successfully in the background."
                  )
                : mode === "unreal_only"
                ? tr(
                    "Build da Unreal Engine gerada e pronta localmente.",
                    "Unreal Engine build packaged and ready locally."
                  )
                : mode === "steam_only"
                ? tr(
                    `Artefato enviado para a branch ${steamBranch} na Steam.`,
                    `Artifact uploaded to Steam branch ${steamBranch}.`
                  )
                : tr(
                    `Git sincronizado, build gerada e envio para ${steamBranch} concluído.`,
                    `Git synced, build packaged, and uploaded to ${steamBranch}.`
                  );
            void api.showTrayNotification({
              kind: "success",
              title,
              subtitle: `${profName} · Build #${buildNum}`,
              body,
              screenTarget: ev.payload.historyEntry ? "build_details" : "history",
              theme: normalizeThemeMode(curSettings?.theme),
              accentColor: refreshedActive?.accentColor || "mint",
              language: curLang,
            });
          }
        }
      } else {
        const err = ev.payload.error || tr("Execução encerrada.", "Execution ended.");
        const cancelled =
          err.toLowerCase().includes("cancelad") ||
          err.toLowerCase().includes("cancel") ||
          ev.payload.historyEntry?.status === "cancelled";
        if (ev.payload.historyEntry) {
          setSelectedHistoryEntry(ev.payload.historyEntry);
        }
        if (cancelled) {
          setLastRunError(null);
          setLastRunErrorStage(null);
          setScreen("cancelled");
        } else {
          setLastRunError(err);
          setLastRunErrorStage(stageAtEnd);
          if (
            mode === "full_pipeline" ||
            mode === "unreal_only" ||
            mode === "steam_only"
          ) {
            setScreen("failure");
          } else {
            showToast(err);
          }
          const notifMode: NotificationMode =
            curSettings?.notificationMode ??
            (curSettings?.notifyOnComplete === false ? "off" : "banner_and_sound");
          if (notifMode !== "off" && curSettings?.notifyOnFailure !== false) {
            const activeNow = await api.isMainWindowActive().catch(() => true);
            const allowSound =
              notifMode === "banner_and_sound" || notifMode === "sound_only";
            const allowBanner =
              notifMode === "banner_and_sound" || notifMode === "banner_only";

            if (
              allowSound &&
              (!activeNow || (curSettings?.notifySoundWhenFocused ?? true))
            ) {
              void playNotificationSound(
                "failed",
                curSettings?.notificationSoundPreset ?? "chime",
                curSettings?.notificationVolume ?? 75
              );
            }

            if (
              allowBanner &&
              (!activeNow || Boolean(curSettings?.notifyBannerWhenFocused))
            ) {
              void api.showTrayNotification({
                kind: "failed",
                title: tr(
                  `Falha na etapa de ${stageAtEnd}`,
                  `Failed during ${stageAtEnd}`
                ),
                subtitle: `${profName} · Build #${buildNum}`,
                body: err,
                screenTarget: "failure",
                theme: normalizeThemeMode(curSettings?.theme),
                accentColor: refreshedActive?.accentColor || "mint",
                language: curLang,
              });
            }
          }
        }
      }
    }).then((u) => unsubs.push(u));

    listen<void>("app-close-requested", () => {
      void handleRequestCloseRef.current();
    }).then((u) => unsubs.push(u));

    listen<AppUpdaterSnapshot>("app-updater-changed", (ev) => {
      setUpdaterSnapshot(ev.payload);
    }).then((u) => unsubs.push(u));

    listen<string>("tray-navigate", (ev) => {
      if (ev.payload === "settings:updates") {
        setSettingsRequestedTab("updates");
        setScreen("settings");
        return;
      }
      const target = ev.payload as ScreenId;
      if (target === "settings") {
        setSettingsRequestedTab("tray");
      }
      setScreen(target);
    }).then((u) => unsubs.push(u));

    listen<{ action: string; profileId?: string | null }>(
      "tray-command",
      async (ev) => {
        const { action, profileId } = ev.payload;
        let chosenProfile =
          profilesRef.current.find((p) => p.id === activeProfileIdRef.current) ??
          profilesRef.current[0] ??
          null;

        if (profileId && profileId !== activeProfileIdRef.current) {
          const found = profilesRef.current.find((p) => p.id === profileId);
          if (found) {
            chosenProfile = found;
            await handleSelectProfileRef.current(found.id);
          }
        }

        if (action === "switch_profile") return;
        if (action === "cancel") {
          await api.cancelPipeline().catch(() => {});
          return;
        }
        if (!chosenProfile) return;

        if (action === "sync") {
          await handleStartPipelineRef.current("git_only", null, chosenProfile);
        } else if (action === "build") {
          await handleStartPipelineRef.current(
            "unreal_only",
            null,
            chosenProfile
          );
        } else if (action === "full") {
          await handleStartPipelineRef.current(
            "full_pipeline",
            null,
            chosenProfile
          );
        } else if (action === "upload") {
          const histMatch = historyRef.current.find(
            (h) =>
              h.profileId === chosenProfile!.id &&
              h.status === "success" &&
              Boolean(h.outputPath)
          )?.outputPath;
          const dir =
            existingUploadDirRef.current ||
            histMatch ||
            previewOutDirRef.current ||
            null;
          await handleStartPipelineRef.current(
            "steam_only",
            dir,
            chosenProfile
          );
        }
      }
    ).then((u) => unsubs.push(u));

    return () => {
      for (const u of unsubs) u();
    };
  }, [refreshDiskAndSdk, showToast]);

  // Live elapsed timer
  useEffect(() => {
    if (!isRunning) return;
    const t = setInterval(() => {
      setElapsedSecs((s) => s + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [isRunning]);

  // Autosave profile debounce + live path/cmd previews
  const saveTimerRef = useRef<number | null>(null);

  const handleChangeProfile = useCallback(
    (updated: BuildProfile) => {
      setProfiles((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p))
      );
      setDirtyDraft(true);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        try {
          await api.saveProfile(updated);
          setDirtyDraft(false);
        } catch (e) {
          showToast(
            tx(
              settingsRef.current?.language,
              `Erro ao salvar perfil: ${String(e)}`,
              `Failed to save profile: ${String(e)}`
            )
          );
        }
      }, 450);
    },
    [showToast]
  );

  // Live previews
  useEffect(() => {
    if (!activeProfile) return;
    const projName =
      inspection?.projectName ||
      activeProfile.uprojectPath.split(/[\\/]/).pop()?.replace(/\.uproject$/i, "") ||
      activeProfile.name ||
      "UnrealProject";
    const branch = resolveTargetBranchDisplay(activeProfile, gitStatus, ghSummary);
    const shortSha = resolveTargetCommitDisplay(activeProfile, gitStatus, ghSummary);

    const timer = setTimeout(() => {
      api
        .previewOutputPaths(activeProfile, projName, branch, shortSha)
        .then(([outDir, zipPath]) => {
          setPreviewOutDir(outDir);
          setPreviewZipPath(zipPath);
        })
        .catch(() => {});

      if (
        screen === "unreal" ||
        screen === "advanced" ||
        screen === "review"
      ) {
        api
          .previewUnrealCommand(
            activeProfile,
            inspection?.engineAssociation || "",
            projName,
            branch,
            shortSha
          )
          .then(setUatPreviewCmd)
          .catch(() => {});
      }

      if (screen === "steam" || screen === "depots") {
        api
          .previewSteamVdf(activeProfile, projName, branch, shortSha)
          .then(setVdfPreview)
          .catch(() => {});
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [activeProfile, inspection, gitStatus, ghSummary, screen]);

  // Actions
  const handleSelectProfile = async (id: string) => {
    setActiveProfileId(id);
    const target = profiles.find((p) => p.id === id) ?? null;
    if (settings) {
      const nextSettings = { ...settings, activeProfileId: id };
      setSettings(nextSettings);
      void api.saveGlobalSettings(nextSettings).catch(() => {});
    }
    if (target) {
      api
        .getProfileSecretsStatus(target.id)
        .then(setProfileSecrets)
        .catch(() => setProfileSecrets(EMPTY_SECRETS));
      void refreshProjectAndGit(target, true);
      void refreshDiskAndSdk(target, settings);
      if (!target.uprojectPath.trim()) {
        setScreen("onboarding");
      }
    }
  };

  const handleChangeTheme = async (
    theme: ThemeMode,
    ev?: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (!settings || normalizeThemeMode(settings.theme) === theme) return;
    const next = { ...settings, theme };
    const rect = ev?.currentTarget?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : 112;
    const y = rect ? rect.top + rect.height / 2 : window.innerHeight - 64;
    const maxR = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const root = document.documentElement;
    root.style.setProperty("--theme-reveal-x", `${Math.round(x)}px`);
    root.style.setProperty("--theme-reveal-y", `${Math.round(y)}px`);
    root.style.setProperty("--theme-reveal-r", `${Math.ceil(maxR)}px`);

    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (typeof doc.startViewTransition === "function" && !reduced) {
      root.classList.add("vt-theme-freeze");
      try {
        const transition = doc.startViewTransition(() => {
          root.setAttribute("data-theme", theme);
          flushSync(() => {
            setSettings(next);
          });
        });
        await transition.finished.catch(() => {});
      } finally {
        root.classList.remove("vt-theme-freeze");
      }
    } else {
      root.classList.add("theme-fade-fallback");
      setSettings(next);
      window.setTimeout(() => root.classList.remove("theme-fade-fallback"), 300);
    }

    await api.saveGlobalSettings(next).catch(() => {});
  };

  const handleSaveSettingsNow = async (next: GlobalSettings) => {
    const tr = (pt: string, en: string) => tx(next.language || settings?.language, pt, en);
    try {
      const saved = await api.saveGlobalSettings(next);
      setSettings(saved);
      showToast(tr("Configurações salvas localmente.", "Settings saved locally."));
      // Refresh cached engines/ides after settings change
      const res = await api.rescanEnvironment();
      setEngines(res.engines);
      setIdes(res.ides);
      if (activeProfile) void refreshDiskAndSdk(activeProfile, saved);
    } catch (e) {
      showToast(
        tr(`Erro ao salvar configurações: ${String(e)}`, `Failed to save settings: ${String(e)}`)
      );
    }
  };

  const handleBrowseUproject = async () => {
    if (!activeProfile) return;
    const tr = (pt: string, en: string) => tx(settings?.language, pt, en);
    const picked = await api.pickFile(
      tr("Selecionar arquivo .uproject", "Select .uproject file"),
      [{ name: "Unreal Project", extensions: ["uproject"] }]
    );
    if (!picked) return;
    try {
      const insp = await api.inspectProject(picked);
      setInspection(insp);
      const next: BuildProfile = {
        ...activeProfile,
        uprojectPath: picked,
        name:
          activeProfile.name === "Perfil Padrão" ||
          activeProfile.name === "Novo Perfil"
            ? insp.displayName
            : activeProfile.name,
        unrealConfig: {
          ...activeProfile.unrealConfig,
          targetName:
            insp.targets.find((t) => t.targetType === "Game")?.name ||
            activeProfile.unrealConfig.targetName,
        },
      };
      handleChangeProfile(next);
      await refreshProjectAndGit(next, true);
      showToast(
        tr(
          `Projeto "${insp.displayName}" carregado (${insp.maps.length} mapas).`,
          `Project "${insp.displayName}" loaded (${insp.maps.length} maps).`
        )
      );
    } catch (e) {
      showToast(
        tr(
          `Erro inspecionando .uproject: ${String(e)}`,
          `Error inspecting .uproject: ${String(e)}`
        )
      );
    }
  };

  const handleRescanEnv = async () => {
    setRescanningEnv(true);
    const tr = (pt: string, en: string) => tx(settings?.language, pt, en);
    try {
      const res = await api.rescanEnvironment();
      setEngines(res.engines);
      setIdes(res.ides);
      if (activeProfile) await refreshDiskAndSdk(activeProfile, settings);
      showToast(
        tr(
          `${res.engines.length} Unreal Engine(s) e ${res.ides.length} IDE(s) detectadas.`,
          `Detected ${res.engines.length} Unreal Engine(s) and ${res.ides.length} IDE(s).`
        )
      );
    } catch (e) {
      showToast(tr(`Falha na detecção: ${String(e)}`, `Detection failed: ${String(e)}`));
    } finally {
      setRescanningEnv(false);
    }
  };

  const handleStartPipeline = async (
    mode: PipelineActionMode,
    overrideDir: string | null = null,
    profileOverride?: BuildProfile
  ) => {
    const target = profileOverride ?? activeProfile;
    if (!target) return;
    try {
      // Save latest draft first cleanly
      const saved = await api.saveProfile(target);
      setProfiles((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
      setDirtyDraft(false);

      setLogs([]);
      setElapsedSecs(0);
      setSteamGuardPrompt(null);
      setLastRunError(null);
      setLastRunErrorStage(null);
      setLastRunActionMode(mode);
      setTrayStageTrack({
        gitSyncDone: false,
        buildStageDone: false,
        steamStageDone: false,
      });
      setProgress({
        runId: "",
        stage: tx(settings?.language, "Iniciando", "Starting"),
        stageIndex: 0,
        totalStages: 1,
        percent: 5,
        message: tx(
          settings?.language,
          "Preparando processo em segundo plano…",
          "Preparing background process…"
        ),
        running: true,
      });
      setIsRunning(true);
      setScreen("run");

      await api.startPipeline(saved, mode, overrideDir);
    } catch (e) {
      setIsRunning(false);
      showToast(
        tx(
          settings?.language,
          `Não foi possível iniciar: ${String(e)}`,
          `Unable to start: ${String(e)}`
        )
      );
    }
  };

  const handleRequestClose = async () => {
    const behavior: CloseBehavior = settingsRef.current?.closeBehavior || "ask";
    if (behavior === "tray") {
      await api.hideMainToTray().catch(() => {});
      return;
    }
    if (behavior === "exit") {
      if (
        isRunningRef.current &&
        settingsRef.current?.confirmBeforeExitWhileRunning !== false
      ) {
        setActiveTaskExitOpen(true);
        return;
      }
      await api.exitApplication(isRunningRef.current).catch(() => {});
      return;
    }
    setCloseDialogOpen(true);
  };

  const handleConfirmCloseChoice = async (
    choice: "tray" | "exit",
    remember: boolean
  ) => {
    setCloseDialogOpen(false);
    if (remember && settingsRef.current) {
      const nextSet: GlobalSettings = {
        ...settingsRef.current,
        closeBehavior: choice,
      };
      setSettings(nextSet);
      await api.saveGlobalSettings(nextSet).catch(() => {});
    }
    if (choice === "tray") {
      await api.hideMainToTray().catch(() => {});
      return;
    }
    if (
      isRunningRef.current &&
      settingsRef.current?.confirmBeforeExitWhileRunning !== false
    ) {
      setActiveTaskExitOpen(true);
      return;
    }
    await api.exitApplication(false).catch(() => {});
  };

  const handleConfirmCloseAnyway = async () => {
    setActiveTaskExitOpen(false);
    await api.exitApplication(true).catch(() => {});
  };

  const handleRequestCloseRef = useRef(handleRequestClose);
  handleRequestCloseRef.current = handleRequestClose;
  const handleStartPipelineRef = useRef(handleStartPipeline);
  handleStartPipelineRef.current = handleStartPipeline;
  const handleSelectProfileRef = useRef(handleSelectProfile);
  handleSelectProfileRef.current = handleSelectProfile;

  const traySnapshot = useMemo<TraySnapshot>(() => {
    const profSummaries: TrayProfileSummary[] = profiles.map((p) => {
      const eng = resolveEngineForProfile(
        p,
        engines,
        p.id === activeProfile?.id ? inspection?.engineAssociation || "" : ""
      );
      const branchDisp =
        p.id === activeProfile?.id
          ? resolveTargetBranchDisplay(p, gitStatus, ghSummary)
          : p.gitConfig.targetMode === "branch" && p.gitConfig.targetBranch
          ? p.gitConfig.targetBranch
          : gitStatus?.defaultBranch ||
            tx(settings?.language, "branch padrão", "default branch");
      const ver = p.versionConfig;
      return {
        id: p.id,
        name: p.name,
        accentColor: p.accentColor || "mint",
        configuration: p.unrealConfig.configuration,
        engineLabel: eng ? `UE ${eng.version}` : "UE",
        branchLabel: branchDisp,
        steamBranchLabel: p.steamConfig.setLiveBranch?.trim() || "default",
        buildNumber: ver.buildNumber,
        versionLabel: `v${ver.major}.${ver.minor}.${ver.patch}`,
      };
    });

    const activeSummary =
      profSummaries.find((s) => s.id === activeProfile?.id) ??
      profSummaries[0] ??
      null;

    const latestForProfile =
      history.find((h) => h.profileId === activeProfile?.id) ??
      history[0] ??
      null;
    const latestSuccessForProfile =
      history.find(
        (h) =>
          h.profileId === activeProfile?.id &&
          h.status === "success" &&
          Boolean(h.outputPath)
      ) ?? null;

    const canUploadSteam = Boolean(
      activeProfile &&
        activeProfile.steamConfig.appId.trim() &&
        (existingUploadDir ||
          latestSuccessForProfile?.outputPath ||
          previewOutDir)
    );

    return {
      theme: normalizeThemeMode(settings?.theme),
      language: settings?.language || "pt-BR",
      accentColor: activeProfile?.accentColor || "mint",
      isRunning,
      canRunActions: Boolean(activeProfile?.uprojectPath?.trim()),
      canUploadSteam,
      stage: progress?.stage || "",
      stageIndex: progress?.stageIndex ?? 0,
      totalStages: progress?.totalStages ?? 1,
      percent: progress?.percent ?? 0,
      elapsedSecs: elapsedSecsRef.current,
      message: progress?.message || "",
      lastError: lastRunError,
      lastErrorStage: lastRunErrorStage,
      activeProfile: activeSummary,
      profiles: profSummaries,
      latestBuildNumber: latestForProfile?.buildNumber ?? null,
      latestBuildVersion: latestForProfile?.version
        ? `v${latestForProfile.version.replace(/^v/, "")}`
        : null,
      latestBuildStatus: latestForProfile?.status ?? null,
      latestBuildBranch: latestForProfile?.gitBranch ?? null,
      latestBuildOutputPath:
        existingUploadDir || latestSuccessForProfile?.outputPath || null,
      gitSyncDone: trayStageTrack.gitSyncDone,
      buildStageDone: trayStageTrack.buildStageDone,
      steamStageDone: trayStageTrack.steamStageDone,
      activeRunMode: isRunning ? lastRunActionMode : null,
    };
  }, [
    profiles,
    activeProfile,
    engines,
    inspection?.engineAssociation,
    gitStatus,
    ghSummary,
    history,
    existingUploadDir,
    previewOutDir,
    settings?.theme,
    settings?.language,
    isRunning,
    progress,
    lastRunError,
    lastRunErrorStage,
    trayStageTrack,
    lastRunActionMode,
  ]);

  useEffect(() => {
    if (booting || !settings) return;
    void api.syncTraySnapshot(traySnapshot).catch(() => {});
  }, [booting, settings, traySnapshot]);

  const uiLang: AppLanguage = settings?.language || "pt-BR";
  const t = (pt: string, en: string) => tx(uiLang, pt, en);

  const handleImportProfileJson = async () => {
    const file = await api.pickFile(
      t(
        "Importar perfil JSON (.buildprofile.json)",
        "Import profile JSON (.buildprofile.json)"
      ),
      [{ name: "JSON Profile", extensions: ["json"] }]
    );
    if (!file) return;
    try {
      const raw = await api.readTextFile(file);
      const imported = await api.importProfileJson(raw);
      const nextList = [imported, ...profiles];
      setProfiles(nextList);
      setActiveProfileId(imported.id);
      if (settings) {
        const nextSet = { ...settings, activeProfileId: imported.id };
        setSettings(nextSet);
        void api.saveGlobalSettings(nextSet).catch(() => {});
      }
      await refreshProjectAndGit(imported, true);
      await refreshDiskAndSdk(imported, settings);
      setProfileSecrets(EMPTY_SECRETS);
      setScreen(imported.uprojectPath.trim() ? "overview" : "onboarding");
      showToast(
        t(
          `Perfil "${imported.name}" importado! Revise os caminhos locais e credenciais.`,
          `Profile "${imported.name}" imported! Review local paths and credentials.`
        )
      );
    } catch (e) {
      showToast(
        t(`Falha importando JSON: ${String(e)}`, `Failed importing JSON: ${String(e)}`)
      );
    }
  };

  const handleOpenExportProfile = async (target: BuildProfile) => {
    setExportedProfileTarget(target);
    try {
      const json = await api.exportProfileJson(target.id);
      setExportedJson(json);
    } catch (e) {
      setExportedJson(
        t(`Erro gerando prévia: ${String(e)}`, `Error generating preview: ${String(e)}`)
      );
    }
    setScreen("export_profile");
  };

  const handleExportLogsTxt = async () => {
    const defaultName = `unreal-build-log-${activeProfile?.versionConfig.buildNumber || "run"}.txt`;
    const path = await api.saveJsonFile(defaultName);
    if (!path) return;
    const outPath = path.replace(/\.json$/i, ".txt");
    const content = logs
      .map((l) => `[${l.timestamp}] [${l.stage.toUpperCase()}] [${l.level}] ${l.text}`)
      .join("\n");
    await api.writeTextFile(outPath, content);
    showToast(t(`Log exportado para ${outPath}`, `Log exported to ${outPath}`));
  };

  const handleExportHistoryCsv = async () => {
    const path = await api.saveJsonFile(
      t("historico-builds.csv", "build-history.csv")
    );
    if (!path) return;
    const outPath = path.replace(/\.json$/i, ".csv");
    const header = [
      "Build",
      uiLang === "en" ? "Version" : "Versao",
      uiLang === "en" ? "Profile" : "Perfil",
      uiLang === "en" ? "Project" : "Projeto",
      "Branch",
      "Commit",
      uiLang === "en" ? "Author" : "Autor",
      uiLang === "en" ? "StartedAt" : "Inicio",
      uiLang === "en" ? "DurationSecs" : "DuracaoSegs",
      "Status",
      "SteamUploaded",
      "SteamBranch",
      "SteamBuildID",
      "OutputPath",
    ].join(";");
    const rows = history.map((h) =>
      [
        h.buildNumber,
        h.version,
        `"${h.profileName.replace(/"/g, '""')}"`,
        `"${h.projectName.replace(/"/g, '""')}"`,
        h.gitBranch,
        h.gitCommit.slice(0, 7),
        `"${h.author.replace(/"/g, '""')}"`,
        h.startedAt,
        Math.round(h.durationSecs),
        h.status,
        h.steamUploaded ? (uiLang === "en" ? "Yes" : "Sim") : (uiLang === "en" ? "No" : "Nao"),
        h.steamBranch || "",
        h.steamBuildId || "",
        `"${h.outputPath.replace(/"/g, '""')}"`,
      ].join(";")
    );
    await api.writeTextFile(outPath, [header, ...rows].join("\r\n"));
    showToast(t(`Histórico exportado para ${outPath}`, `History exported to ${outPath}`));
  };

  if (booting || !activeProfile || !settings) {
    return (
      <I18nProvider language={uiLang}>
        <div className="h-screen w-screen bg-[var(--window-background)] text-[var(--label-primary)] flex flex-col">
          <ForgeTitleBar
            centerText={t("CARREGANDO WORKSPACE…", "LOADING WORKSPACE…")}
            isRunning={false}
            onRequestClose={() => void handleRequestClose()}
          />
          <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--label-secondary)]">
            {t("Inicializando Unreal Build Studio…", "Initializing Unreal Build Studio…")}
          </div>
        </div>
      </I18nProvider>
    );
  }

  const currentAppVersion =
    updaterSnapshot?.currentVersion || updateStatus?.currentVersion || "1.1.0";
  const themeMode: ThemeMode = normalizeThemeMode(settings.theme);
  const titlebarCenter = isRunning
    ? `${t("EM EXECUÇÃO", "RUNNING")}  ·  ${progress?.stage.toUpperCase() || "PIPELINE"} (${
        progress?.percent ?? 0
      }%)`
    : screen === "welcome"
    ? t("BOAS-VINDAS", "WELCOME")
    : activeProfile.name.toUpperCase();

  const handleToggleSidebarMode = () => {
    const nextMode =
      (settings.sidebarMode ?? "expanded") === "expanded"
        ? "compact"
        : "expanded";
    const nextSettings: GlobalSettings = {
      ...settings,
      sidebarMode: nextMode,
    };
    setSettings(nextSettings);
    void api.saveGlobalSettings(nextSettings).catch(() => {});
  };

  const handleCompleteWelcome = () => {
    const nextSettings: GlobalSettings = {
      ...settings,
      hasCompletedWelcome: true,
      lastSeenAppVersion: currentAppVersion,
    };
    setSettings(nextSettings);
    void api.saveGlobalSettings(nextSettings).catch(() => {});
    setScreen(
      !activeProfile.uprojectPath.trim()
        ? "onboarding"
        : isRunning
        ? "run"
        : "overview"
    );
  };

  const handleDismissPatchNotes = () => {
    setPatchNotesOpen(false);
    if ((settings.lastSeenAppVersion || "") !== currentAppVersion) {
      const nextSettings: GlobalSettings = {
        ...settings,
        lastSeenAppVersion: currentAppVersion,
      };
      setSettings(nextSettings);
      void api.saveGlobalSettings(nextSettings).catch(() => {});
    }
  };

  return (
    <I18nProvider language={uiLang}>
      <MotionConfig reducedMotion="user">
        <div className="h-screen w-screen overflow-hidden flex flex-col forge-ambient-window text-[var(--label-primary)]">
          <ForgeTitleBar
            centerText={titlebarCenter}
            isRunning={isRunning}
            onRequestClose={() => void handleRequestClose()}
          />

          <div className="flex-1 min-h-0 flex overflow-hidden">
            {screen !== "welcome" && (
              <ForgeSidebar
                screen={screen}
                onNavigate={(nextScreen) => {
                  if (nextScreen === "settings") {
                    setSettingsRequestedTab(null);
                  }
                  setScreen(nextScreen);
                }}
                profiles={profiles}
                activeProfile={activeProfile}
                engines={engines}
                projectAssociation={inspection?.engineAssociation || ""}
                onSelectProfile={(id) => void handleSelectProfile(id)}
                onNewProfile={() => {
                  setNameModalValue("");
                  setNameModalMode({ kind: "create" });
                }}
                theme={themeMode}
                onChangeTheme={(tMode, e) => void handleChangeTheme(tMode, e)}
                sidebarMode={settings.sidebarMode ?? "expanded"}
                onToggleSidebarMode={handleToggleSidebarMode}
                authorDisplayName={settings.authorDisplayName}
                diskInfo={diskInfo}
                appVersion={currentAppVersion}
                dirtyDraft={dirtyDraft}
                updaterSnapshot={updaterSnapshot}
                onOpenUpdates={() => {
                  setSettingsRequestedTab("updates");
                  setScreen("settings");
                }}
              />
            )}

            <main className="flex-1 min-w-0 h-full overflow-hidden flex flex-col relative">
              <AnimatePresence mode="wait" custom={navDir}>
                <motion.div
                  key={screen}
                  custom={navDir}
                  variants={SCREEN_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.19, ease: PREMIUM_EASE }}
                  className="h-full w-full flex flex-col min-h-0"
                >
          {screen === "welcome" && (
            <WelcomeView
              settings={settings}
              activeProfile={activeProfile}
              theme={themeMode}
              appVersion={currentAppVersion}
              onChangeSettings={(next) => {
                setSettings(next);
                void api.saveGlobalSettings(next).catch(() => {});
              }}
              onChangeTheme={(nextTheme, ev) =>
                void handleChangeTheme(nextTheme, ev)
              }
              onChangeAccent={(accent) => {
                handleChangeProfile({
                  ...activeProfile,
                  accentColor: accent,
                });
              }}
              onOpenPatchNotes={() => setPatchNotesOpen(true)}
              onCompleteWelcome={handleCompleteWelcome}
            />
          )}

          {screen === "onboarding" && (
            <OnboardingView
              profile={activeProfile}
              settings={settings}
              engines={engines}
              ides={ides}
              inspection={inspection}
              gitStatus={gitStatus}
              busy={rescanningEnv}
              onChangeProfile={handleChangeProfile}
              onBrowseUproject={() => void handleBrowseUproject()}
              onRescanEnv={() => void handleRescanEnv()}
              onImportProfile={() => void handleImportProfileJson()}
              onCompleteOnboarding={() => {
                void api.saveProfile(activeProfile);
                void refreshDiskAndSdk(activeProfile, settings);
                setScreen("overview");
              }}
            />
          )}

          {screen === "overview" && (
            <OverviewView
              profile={activeProfile}
              authorDisplayName={settings.authorDisplayName}
              engines={engines}
              ides={ides}
              inspection={inspection}
              gitStatus={gitStatus}
              history={history}
              diskInfo={diskInfo}
              isRunning={isRunning}
              onNavigate={setScreen}
              onOpenUnrealEditor={() => {
                api
                  .openInUnrealEditor(
                    activeProfile.uprojectPath,
                    activeProfile.engineIdOverride
                  )
                  .catch((e) =>
                    showToast(
                      t(
                        `Erro abrindo Unreal Editor: ${String(e)}`,
                        `Failed to open Unreal Editor: ${String(e)}`
                      )
                    )
                  );
              }}
              onOpenIde={(ideId) => {
                api
                  .openInIde(activeProfile.uprojectPath, ideId)
                  .catch((e) =>
                    showToast(
                      t(
                        `Erro abrindo IDE: ${String(e)}`,
                        `Failed to open IDE: ${String(e)}`
                      )
                    )
                  );
              }}
              onRunPipelineMode={(m) => void handleStartPipeline(m)}
              onSelectBuildDetails={(entry) => {
                setSelectedHistoryEntry(entry);
                setScreen("build_details");
              }}
              onOpenReviewWithScope={(sc) => {
                setReviewScope(sc);
                setScreen("review");
              }}
            />
          )}

          {screen === "source" && (
            <SourceView
              profile={activeProfile}
              inspection={inspection}
              gitStatus={gitStatus}
              commits={commits}
              ghSummary={ghSummary}
              hasGithubPat={globalSecrets.hasGithubPat}
              defaultWorktreeRoot={settings.defaultWorktreeRoot}
              fetchingGit={fetchingGit}
              isRunning={isRunning}
              onChangeProfile={handleChangeProfile}
              onBrowseUproject={() => void handleBrowseUproject()}
              onRefreshGit={() => void refreshProjectAndGit(activeProfile, true)}
              onFetchRemote={async () => {
                if (!gitStatus?.repoRoot) return;
                setFetchingGit(true);
                try {
                  await api.gitFetch(gitStatus.repoRoot);
                  await refreshProjectAndGit(activeProfile, true);
                  showToast(
                    t(
                      "Branches e tags atualizadas com sucesso.",
                      "Branches and tags updated successfully."
                    )
                  );
                } catch (e) {
                  showToast(
                    t(`Erro no git fetch: ${String(e)}`, `Git fetch error: ${String(e)}`)
                  );
                } finally {
                  setFetchingGit(false);
                }
              }}
              onSyncNow={() => void handleStartPipeline("git_only")}
              onSelectBranchOrMode={async (mode, branch) => {
                const updated: BuildProfile = {
                  ...activeProfile,
                  gitConfig: {
                    ...activeProfile.gitConfig,
                    targetMode: mode,
                    targetBranch: mode === "default_branch" ? "" : branch,
                    targetCommit:
                      mode === "commit" ? activeProfile.gitConfig.targetCommit : null,
                  },
                };
                handleChangeProfile(updated);
                if (gitStatus?.repoRoot) {
                  const refName =
                    mode === "default_branch"
                      ? ghSummary?.defaultBranch || gitStatus.defaultBranch || branch
                      : branch;
                  const list = await api
                    .gitListCommits(gitStatus.repoRoot, refName || "HEAD", 40)
                    .catch(() => []);
                  setCommits(list);
                }
              }}
              onPickWorktreeDir={async () => {
                const dir = await api.pickFolder(
                  "Pasta do Git Worktree isolado",
                  settings.defaultWorktreeRoot
                );
                if (dir) {
                  handleChangeProfile({
                    ...activeProfile,
                    gitConfig: { ...activeProfile.gitConfig, worktreePath: dir },
                  });
                }
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === "version" && (
            <VersionView
              profile={activeProfile}
              gitStatus={gitStatus}
              history={history}
              authorName={settings.authorDisplayName}
              onChangeProfile={handleChangeProfile}
              onNavigate={setScreen}
            />
          )}

          {screen === "unreal" && (
            <UnrealView
              profile={activeProfile}
              engines={engines}
              inspection={inspection}
              onChangeProfile={handleChangeProfile}
              onNavigate={setScreen}
            />
          )}

          {screen === "maps" && (
            <MapsPickerView
              profile={activeProfile}
              inspection={inspection}
              onChangeProfile={handleChangeProfile}
              onReinspectProject={() => void refreshProjectAndGit(activeProfile, false)}
              onNavigate={setScreen}
            />
          )}

          {screen === "advanced" && (
            <AdvancedUnrealView
              profile={activeProfile}
              engines={engines}
              inspection={inspection}
              gitStatus={gitStatus}
              uatPreviewCmd={uatPreviewCmd}
              secretsStatus={profileSecrets}
              onChangeProfile={handleChangeProfile}
              onUpdatePakSignPassword={async (pwd) => {
                const st = await api.updateProfileSecrets(activeProfile.id, {
                  pakSignPassword: pwd,
                });
                setProfileSecrets(st);
                showToast(
                  t(
                    "Senha da chave salva no cofre DPAPI.",
                    "Key password saved in DPAPI vault."
                  )
                );
              }}
              onPickKeyFile={async (field) => {
                const file = await api.pickFile(
                  t(
                    "Selecionar arquivo de chave Unreal",
                    "Select Unreal key file"
                  ),
                  [{ name: "Key File", extensions: ["json", "txt", "key"] }]
                );
                if (file) {
                  handleChangeProfile({
                    ...activeProfile,
                    unrealConfig: {
                      ...activeProfile.unrealConfig,
                      [field]: file,
                    },
                  });
                }
              }}
              onResetDefaults={() => {
                handleChangeProfile({
                  ...activeProfile,
                  unrealConfig: buildSteamRecommendedUnrealConfig(
                    activeProfile.unrealConfig
                  ),
                });
                showToast(
                  t(
                    "Flags restauradas para o padrão recomendado da Steam.",
                    "Flags reset to Steam recommended defaults."
                  )
                );
              }}
              onSaveAndBack={() => {
                void api.saveProfile(activeProfile);
                setScreen("unreal");
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === "output" && (
            <OutputDiskView
              profile={activeProfile}
              previewOutDir={previewOutDir}
              previewZipPath={previewZipPath}
              diskInfo={diskInfo}
              history={history}
              isRunning={isRunning}
              onChangeProfile={handleChangeProfile}
              onPickOutputRoot={async () => {
                const dir = await api.pickFolder(
                  t(
                    "Selecionar pasta raiz das builds",
                    "Select builds root folder"
                  ),
                  activeProfile.outputConfig.outputRootDir
                );
                if (dir) {
                  const next = {
                    ...activeProfile,
                    outputConfig: {
                      ...activeProfile.outputConfig,
                      outputRootDir: dir,
                    },
                  };
                  handleChangeProfile(next);
                  void refreshDiskAndSdk(next, settings);
                }
              }}
              onPickZipDir={async () => {
                const dir = await api.pickFolder(
                  t(
                    "Selecionar pasta de destino do .zip",
                    "Select .zip destination folder"
                  ),
                  activeProfile.outputConfig.outputRootDir
                );
                if (dir) {
                  handleChangeProfile({
                    ...activeProfile,
                    outputConfig: {
                      ...activeProfile.outputConfig,
                      zipOutputDir: dir,
                    },
                  });
                }
              }}
              onRunZipOnly={() =>
                void handleStartPipeline("zip_only", existingUploadDir || previewOutDir)
              }
              onOpenCleanupModal={() => setCleanupModalOpen(true)}
              onNavigate={setScreen}
            />
          )}

          {screen === "notifications" && (
            <NotificationsView
              profile={activeProfile}
              isRunning={isRunning}
              onChangeProfile={handleChangeProfile}
              onNavigate={setScreen}
            />
          )}

          {screen === "steam" && (
            <SteamView
              profile={activeProfile}
              defaultSdkPath={settings.defaultSteamSdkPath}
              sdkInfo={sdkInfo}
              secretsStatus={profileSecrets}
              existingUploadDir={existingUploadDir}
              isRunning={isRunning}
              onChangeProfile={handleChangeProfile}
              onChangeExistingUploadDir={setExistingUploadDir}
              onSaveSteamSecrets={async (username, password) => {
                const st = await api.updateProfileSecrets(activeProfile.id, {
                  steamUsername: username,
                  steamPassword: password,
                });
                setProfileSecrets(st);
                showToast(
                  t(
                    "Credenciais Steam protegidas no cofre DPAPI.",
                    "Steam credentials protected in DPAPI vault."
                  )
                );
              }}
              onPickSdkDir={async () => {
                const dir = await api.pickFolder(
                  t(
                    "Selecionar pasta raiz do Steamworks SDK",
                    "Select Steamworks SDK root folder"
                  )
                );
                if (dir) {
                  handleChangeProfile({
                    ...activeProfile,
                    steamConfig: {
                      ...activeProfile.steamConfig,
                      steamSdkPathOverride: dir,
                    },
                  });
                  api.inspectSteamSdk(dir).then(setSdkInfo).catch(() => {});
                }
              }}
              onReinspectSdk={() => {
                const p =
                  activeProfile.steamConfig.steamSdkPathOverride.trim() ||
                  settings.defaultSteamSdkPath;
                api.inspectSteamSdk(p).then(setSdkInfo).catch(() => {});
              }}
              onPickExistingArtifactDir={async () => {
                const dir = await api.pickFolder(
                  t(
                    "Selecionar pasta da build pronta para enviar",
                    "Select packaged build folder ready to upload"
                  ),
                  activeProfile.outputConfig.outputRootDir
                );
                if (dir) setExistingUploadDir(dir);
              }}
              onOpenReviewUpload={() => {
                setReviewScope("upload");
                setScreen("review");
              }}
              onOpenReviewFull={() => {
                setReviewScope("full");
                setScreen("review");
              }}
              onTestSteamLogin={() => void handleStartPipeline("steam_login_test")}
              onNavigate={setScreen}
            />
          )}

          {screen === "depots" && (
            <DepotsView
              profile={activeProfile}
              vdfPreview={vdfPreview}
              previewOutDir={previewOutDir}
              onChangeProfile={handleChangeProfile}
              onPreviewDryRunSteam={() => {
                const next: BuildProfile = {
                  ...activeProfile,
                  steamConfig: { ...activeProfile.steamConfig, previewOnly: true },
                };
                handleChangeProfile(next);
                setReviewScope("upload");
                setScreen("review");
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === "steam_guard" && (
            <SteamGuardView
              profile={activeProfile}
              secretsStatus={profileSecrets}
              promptMessage={steamGuardPrompt?.message || null}
              promptType={steamGuardPrompt?.promptType || null}
              isRunning={isRunning}
              onSubmitCode={async (code) => {
                try {
                  await api.sendSteamGuardInput(code);
                  setSteamGuardPrompt(null);
                  setScreen("run");
                } catch (e) {
                  showToast(
                    t(
                      `Erro enviando código: ${String(e)}`,
                      `Error sending code: ${String(e)}`
                    )
                  );
                }
              }}
              onTriggerLoginTest={() => void handleStartPipeline("steam_login_test")}
              onCancelPipeline={() => setCancelModalOpen(true)}
              onNavigate={setScreen}
            />
          )}

          {screen === "review" && (
            <ReviewView
              scope={reviewScope}
              onChangeScope={setReviewScope}
              profile={activeProfile}
              engines={engines}
              inspection={inspection}
              gitStatus={gitStatus}
              sdkInfo={sdkInfo}
              diskInfo={diskInfo}
              previewOutDir={previewOutDir}
              existingUploadDir={existingUploadDir}
              history={history}
              onPickExistingUploadDir={async () => {
                const dir = await api.pickFolder(
                  t(
                    "Selecionar pasta da build existente",
                    "Select existing build folder"
                  ),
                  activeProfile.outputConfig.outputRootDir
                );
                if (dir) setExistingUploadDir(dir);
              }}
              onStartExecution={() => {
                const mode: PipelineActionMode =
                  reviewScope === "build"
                    ? "unreal_only"
                    : reviewScope === "upload"
                    ? "steam_only"
                    : "full_pipeline";
                const override =
                  reviewScope === "upload"
                    ? existingUploadDir ||
                      history.find(
                        (h) => h.profileId === activeProfile.id && h.outputPath
                      )?.outputPath ||
                      previewOutDir
                    : null;
                void handleStartPipeline(mode, override);
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === "run" && (
            <ExecutionLogsView
              profile={activeProfile}
              scope={reviewScope}
              progress={progress}
              logs={logs}
              elapsedSecs={elapsedSecs}
              autoScroll={settings.autoScrollLogs}
              hasSteamGuardPrompt={Boolean(steamGuardPrompt)}
              onToggleAutoScroll={(v) => {
                const next = { ...settings, autoScrollLogs: v };
                setSettings(next);
                void api.saveGlobalSettings(next);
              }}
              onExportLogs={() => void handleExportLogsTxt()}
              onRequestCancel={() => setCancelModalOpen(true)}
              onNavigate={setScreen}
            />
          )}

          {screen === "cancelled" && (
            <CancelledView
              profile={activeProfile}
              lastCancelledEntry={selectedHistoryEntry}
              onNavigate={setScreen}
              onOpenReviewUpload={() => {
                setReviewScope("upload");
                setScreen("review");
              }}
            />
          )}

          {screen === "failure" && (
            <FailureResumeView
              profile={activeProfile}
              errorMessage={
                lastRunError ||
                t("Erro durante execução da pipeline.", "Error during pipeline execution.")
              }
              logs={logs}
              lastFailedEntry={selectedHistoryEntry}
              onExportLogs={() => void handleExportLogsTxt()}
              onRetryUploadOnly={() => {
                setReviewScope(
                  lastRunActionMode === "unreal_only" ? "build" : "upload"
                );
                setScreen("review");
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === "history" && (
            <HistoryView
              profile={activeProfile}
              profiles={profiles}
              history={history}
              diskInfo={diskInfo}
              onSelectEntry={(entry) => {
                setSelectedHistoryEntry(entry);
                setScreen("build_details");
              }}
              onExportCsv={() => void handleExportHistoryCsv()}
              onOpenCleanupModal={() => setCleanupModalOpen(true)}
              onClearHistory={async () => {
                await api.clearBuildHistory();
                setHistory([]);
                void refreshDiskAndSdk(activeProfile, settings);
                showToast(t("Histórico de builds limpo.", "Build history cleared."));
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === "automation" && (
            <AutomationView
              profiles={profiles}
              activeProfile={activeProfile}
              onNotify={showToast}
            />
          )}

          {screen === "build_details" && (selectedHistoryEntry || history[0]) && (
            <BuildDetailsView
              entry={selectedHistoryEntry || history[0]}
              profile={activeProfile}
              onTogglePin={async (entry) => {
                const nextList = await api.togglePinHistoryEntry(
                  entry.id,
                  !entry.pinned
                );
                setHistory(nextList);
                const updated = nextList.find((h) => h.id === entry.id) ?? null;
                setSelectedHistoryEntry(updated);
                void refreshDiskAndSdk(activeProfile, settings);
                showToast(
                  !entry.pinned
                    ? t(
                        "Build fixada contra limpeza automática.",
                        "Build pinned against automatic cleanup."
                      )
                    : t("Build desafixada.", "Build unpinned.")
                );
              }}
              onRepeatUploadForEntry={(entry) => {
                setExistingUploadDir(entry.outputPath);
                setReviewScope("upload");
                setScreen("review");
              }}
              onBuildFromCommit={(sha, branch) => {
                handleChangeProfile({
                  ...activeProfile,
                  gitConfig: {
                    ...activeProfile.gitConfig,
                    targetMode: "commit",
                    targetBranch: branch || activeProfile.gitConfig.targetBranch,
                    targetCommit: sha,
                  },
                });
                setScreen("source");
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === "profiles" && (
            <ProfilesView
              profiles={profiles}
              activeProfile={activeProfile}
              engines={engines}
              history={history}
              isRunning={isRunning}
              onSelectProfile={(id) => void handleSelectProfile(id)}
              onChangeProfileColor={(profileId, color: ProfileAccentColor) => {
                const target = profiles.find((p) => p.id === profileId);
                if (!target) return;
                const updated = { ...target, accentColor: color };
                handleChangeProfile(updated);
              }}
              onNewProfile={() => {
                setNameModalValue("");
                setNameModalMode({ kind: "create" });
              }}
              onDuplicateProfile={(p) => {
                setNameModalValue(
                  `${p.name} (${t("Cópia", "Copy")})`
                );
                setNameModalMode({ kind: "duplicate", source: p });
              }}
              onDeleteProfile={async (p) => {
                if (profiles.length <= 1) return;
                await api.deleteProfile(p.id);
                const remaining = profiles.filter((x) => x.id !== p.id);
                setProfiles(remaining);
                if (activeProfileId === p.id && remaining[0]) {
                  await handleSelectProfile(remaining[0].id);
                }
                showToast(t(`Perfil "${p.name}" removido.`, `Profile "${p.name}" deleted.`));
              }}
              onImportProfileJson={() => void handleImportProfileJson()}
              onOpenExportProfile={(p) => void handleOpenExportProfile(p)}
              onNavigate={setScreen}
            />
          )}

          {screen === "export_profile" && exportedProfileTarget && (
            <ExportProfileView
              profile={exportedProfileTarget}
              exportedJson={exportedJson}
              onSaveToFile={async (fileName) => {
                const path = await api.saveJsonFile(fileName);
                if (!path) return;
                await api.writeTextFile(path, exportedJson);
                showToast(
                  t(
                    `Perfil exportado com segurança para ${path}`,
                    `Profile safely exported to ${path}`
                  )
                );
              }}
              onNavigate={setScreen}
            />
          )}

          {screen === "user_profile" && (
            <UserProfileView
              settings={settings}
              profiles={profiles}
              activeProfile={activeProfile}
              history={history}
              onChangeSettings={(next) => {
                setSettings(next);
                void api.saveGlobalSettings(next).catch(() => {});
              }}
              onNavigate={setScreen}
              onReopenWelcome={() => setScreen("welcome")}
            />
          )}

          {screen === "settings" && (
            <SettingsView
              settings={settings}
              profile={activeProfile}
              engines={engines}
              ides={ides}
              globalSecretsStatus={globalSecrets}
              updateStatus={updateStatus}
              updaterSnapshot={updaterSnapshot}
              isRunning={isRunning}
              rescanning={rescanningEnv}
              onChangeSettings={(s) => setSettings(s)}
              onSaveSettingsNow={(s) => void handleSaveSettingsNow(s)}
              onRescanEnvironment={() => void handleRescanEnv()}
              onSaveGithubPat={async (pat) => {
                const st = await api.setGithubPat(pat);
                setGlobalSecrets(st);
                showToast(
                  st.hasGithubPat
                    ? t("GitHub PAT salvo no cofre DPAPI.", "GitHub PAT saved in DPAPI vault.")
                    : t("GitHub PAT removido.", "GitHub PAT removed.")
                );
              }}
              onUpdaterSnapshot={(snap) => setUpdaterSnapshot(snap)}
              onNavigate={setScreen}
              requestedTab={settingsRequestedTab}
              onOpenPatchNotes={() => setPatchNotesOpen(true)}
              onReopenWelcome={() => setScreen("welcome")}
            />
          )}
              </motion.div>
            </AnimatePresence>

          <AnimatePresence>
            {(toast ||
              (updaterSnapshot &&
                (updaterSnapshot.phase === "ready" ||
                  (updaterSnapshot.phase === "available" &&
                    settings.autoDownloadUpdates === false)) &&
                dismissedUpdateVersion !== updaterSnapshot.availableVersion)) && (
              <motion.div
                initial={{ opacity: 0, y: 14, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.97 }}
                transition={MODAL_SPRING}
                className="fixed bottom-[88px] right-[28px] z-50 flex flex-col items-end gap-[8px] max-w-[380px]"
              >
                {updaterSnapshot &&
                  (updaterSnapshot.phase === "ready" ||
                    (updaterSnapshot.phase === "available" &&
                      settings.autoDownloadUpdates === false)) &&
                  dismissedUpdateVersion !== updaterSnapshot.availableVersion && (
                    <div
                      className="w-full rounded-[12px] border border-[var(--glass-border)] bg-[var(--glass-bg)] p-[14px] shadow-[var(--shadow-popover)] flex flex-col gap-[10px]"
                      style={{ backdropFilter: "blur(20px)" }}
                    >
                      <div className="flex items-start justify-between gap-[10px]">
                        <div className="flex flex-col gap-[3px] min-w-0">
                          <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-primary)]">
                            {updaterSnapshot.phase === "ready"
                              ? t(
                                  `Atualização ${updaterSnapshot.availableVersion || ""} pronta`,
                                  `Update ${updaterSnapshot.availableVersion || ""} ready`
                                )
                              : t(
                                  `Nova versão ${updaterSnapshot.availableVersion || ""} disponível`,
                                  `New version ${updaterSnapshot.availableVersion || ""} available`
                                )}
                          </span>
                          <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
                            {updaterSnapshot.phase === "ready"
                              ? isRunning
                                ? t(
                                    "Aguardando tarefa ativa concluir para reiniciar.",
                                    "Waiting for active task to finish before restarting."
                                  )
                                : settings.autoInstallOnExit !== false
                                ? t(
                                    "Será instalada ao fechar o app, ou reinicie agora.",
                                    "Will install automatically on exit, or restart now."
                                  )
                                : t(
                                    "Clique para reiniciar e aplicar a atualização.",
                                    "Click to restart and apply the update."
                                  )
                              : t(
                                  "Clique para baixar e atualizar o aplicativo.",
                                  "Click to download and update the application."
                                )}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDismissedUpdateVersion(
                              updaterSnapshot.availableVersion || "__dismissed__"
                            )
                          }
                          className="text-[12px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] px-[4px] cursor-pointer"
                          title={t("Ocultar aviso", "Dismiss")}
                        >
                          ×
                        </button>
                      </div>
                      <div className="flex items-center justify-end gap-[8px]">
                        <ForgeButton
                          size="sm"
                          onClick={() => {
                            setSettingsRequestedTab("updates");
                            setScreen("settings");
                          }}
                        >
                          {t("Detalhes", "Details")}
                        </ForgeButton>
                        <ForgeButton
                          size="sm"
                          variant="primary"
                          disabled={updaterSnapshot.phase === "ready" && isRunning}
                          onClick={() => {
                            if (updaterSnapshot.phase === "ready") {
                              void api
                                .installPendingUpdate(true)
                                .catch((err) => showToast(String(err)));
                            } else {
                              void api
                                .checkAppUpdates(true, !isRunning)
                                .catch((err) => showToast(String(err)));
                            }
                          }}
                        >
                          {updaterSnapshot.phase === "ready"
                            ? t("Reiniciar e atualizar", "Restart & update")
                            : t("Baixar agora", "Download now")}
                        </ForgeButton>
                      </div>
                    </div>
                  )}

                {toast && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.16, ease: PREMIUM_EASE }}
                    className="rounded-[10px] border border-[var(--glass-border)] bg-[var(--glass-bg)] px-[16px] py-[10px] text-[12px] text-[var(--label-primary)] shadow-[var(--shadow-popover)]"
                  >
                    {toast}
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>

      {/* Cancel Execution Modal (19 · Confirmar cancelamento) */}
      <CancelConfirmModal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        buildNumber={activeProfile.versionConfig.buildNumber}
        onConfirmCancel={async () => {
          setCancelModalOpen(false);
          await api.cancelPipeline().catch(() => {});
        }}
      />

      {/* Storage Cleanup Modal (20 · Confirmar limpeza) */}
      <CleanupConfirmModal
        open={cleanupModalOpen}
        onClose={() => setCleanupModalOpen(false)}
        profileName={activeProfile.name}
        diskInfo={diskInfo}
        latestSuccessfulId={
          history.find((h) => h.status === "success" && h.outputSizeBytes > 0)?.id ?? null
        }
        onCleaned={(res: ArtifactCleanupResult) => {
          void refreshDiskAndSdk(activeProfile, settings);
          api.listBuildHistory().then(setHistory).catch(() => {});
          showToast(
            t(
              `Limpeza concluída: ${res.deletedCount} build(s) removida(s), ${formatBytes(
                res.freedBytes,
                uiLang
              )} liberados.`,
              `Cleanup finished: ${res.deletedCount} build(s) removed, ${formatBytes(
                res.freedBytes,
                uiLang
              )} freed.`
            )
          );
        }}
      />

      {/* Close Behavior Modal (Fechar o aplicativo) */}
      <CloseAppModal
        open={closeDialogOpen}
        onCancel={() => setCloseDialogOpen(false)}
        onConfirm={(choice, remember) =>
          void handleConfirmCloseChoice(choice, remember)
        }
      />

      {/* Active Task Exit Guard Modal (Sair com tarefa ativa) */}
      <ActiveTaskExitModal
        open={activeTaskExitOpen}
        snapshot={traySnapshot}
        elapsedSecs={elapsedSecs}
        onKeepRunning={() => setActiveTaskExitOpen(false)}
        onInterruptAndExit={() => void handleConfirmCloseAnyway()}
      />

      {/* Release Patch Notes Modal (.md) */}
      <PatchNotesModal
        open={patchNotesOpen}
        appVersion={currentAppVersion}
        repoUrl={updaterSnapshot?.repoUrl || updateStatus?.repoUrl}
        onDismiss={handleDismissPatchNotes}
      />

      {/* New / Duplicate Profile Modal */}
      <ForgeModal
        open={Boolean(nameModalMode)}
        onClose={() => setNameModalMode(null)}
        maxWidth="max-w-[440px]"
      >
        <span className="text-[10px] text-[var(--profile-ink)] uppercase">
          {t("PERFIS DE PROJETO", "PROJECT PROFILES")}
        </span>
        <h2 className="text-[20px] leading-[24px] font-bold text-[var(--label-primary)]">
          {nameModalMode?.kind === "duplicate"
            ? t("Duplicar configuração do perfil", "Duplicate profile settings")
            : t("Criar novo perfil", "Create new profile")}
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const cleanName = nameModalValue.trim();
            if (!cleanName || !nameModalMode) return;
            try {
              const created =
                nameModalMode.kind === "duplicate"
                  ? await api.duplicateProfile(nameModalMode.source.id, cleanName)
                  : await api.createProfile(cleanName);
              const nextList = [created, ...profiles];
              setProfiles(nextList);
              setActiveProfileId(created.id);
              if (settings) {
                const nextSet = { ...settings, activeProfileId: created.id };
                setSettings(nextSet);
                void api.saveGlobalSettings(nextSet);
              }
              setNameModalMode(null);
              await refreshProjectAndGit(created, true);
              await refreshDiskAndSdk(created, settings);
              setScreen(created.uprojectPath.trim() ? "overview" : "onboarding");
              showToast(
                t(`Perfil "${created.name}" pronto!`, `Profile "${created.name}" ready!`)
              );
            } catch (err) {
              showToast(
                t(`Erro criando perfil: ${String(err)}`, `Error creating profile: ${String(err)}`)
              );
            }
          }}
          className="flex flex-col gap-[14px]"
        >
          <ForgeFieldLabel label={t("Nome do perfil", "Profile name")}>
            <ForgeTextField
              value={nameModalValue}
              onChange={(e) => setNameModalValue(e.target.value)}
              placeholder={t("Ex: MeuJogo / Steam Playtest", "e.g. MyGame / Steam Playtest")}
              autoFocus
            />
          </ForgeFieldLabel>
          <div className="flex justify-end gap-[10px]">
            <ForgeButton onClick={() => setNameModalMode(null)}>
              {t("Cancelar", "Cancel")}
            </ForgeButton>
            <ForgeButton
              type="submit"
              variant="primary"
              disabled={!nameModalValue.trim()}
            >
              {nameModalMode?.kind === "duplicate"
                ? t("Duplicar perfil", "Duplicate profile")
                : t("Criar perfil", "Create profile")}
            </ForgeButton>
          </div>
        </form>
      </ForgeModal>
      </div>
      </MotionConfig>
    </I18nProvider>
  );
};

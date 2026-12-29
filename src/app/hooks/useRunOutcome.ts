import { useRef, type Dispatch, type SetStateAction } from "react";
import { api } from "../../api/tauri";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type {
  AppLanguage,
  BuildHistoryEntry,
  BuildProfile,
  GlobalSettings,
  PipelineActionMode,
  PipelineStageCompletedEvent,
} from "../../types/models";
import { normalizeThemeMode } from "../../utils/format";
import { engineSeriesLabel, isPluginRun } from "../../utils/pluginPackages";
import { describeSteamResult, getAutoLiveBranch } from "../../utils/steamBranch";
import {
  describePipelineSuccess,
  notifyPipelineFailed,
  notifyPipelineSucceeded,
  notifyStageCompleted,
} from "../services/pipelineNotifications";
import type { Translate } from "../types";
import type { PipelineRunState } from "./usePipelineRun";
import type { ProfilesState } from "./useProfilesState";

interface PipelineFinishedEvent {
  runId: string;
  ok: boolean;
  error?: string;
  historyEntry?: BuildHistoryEntry | null;
  /** Another build of the same click starts right after this one. */
  continues?: boolean;
}

export interface RunOutcomeDeps {
  settings: GlobalSettings | null;
  language: AppLanguage;
  profilesState: ProfilesState;
  pipeline: PipelineRunState;
  runningProfileId: string | null;
  setRunningProfileId: (profileId: string | null) => void;
  setHistory: Dispatch<SetStateAction<BuildHistoryEntry[]>>;
  refreshDiskAndSdk: (profile: BuildProfile | null, settings: GlobalSettings | null) => Promise<void>;
  onFinished: () => void;
  showToast: (message: string) => void;
  t: Translate;
}

/** Runs that leave a history entry show their result on the project card, so they need no toast. */
const MODES_WITHOUT_CARD_RESULT: ReadonlySet<PipelineActionMode> = new Set([
  "git_only",
  "zip_only",
  "compile_cpp",
  "generate_project_files",
  "steam_login_test",
]);

function isCancellation(error: string, entry?: BuildHistoryEntry | null): boolean {
  return entry?.status === "cancelled" || error.toLowerCase().includes("cancel");
}

/** Updates the Hub and notifies the user when a run ends. */
export function useRunOutcome({
  settings,
  language,
  profilesState,
  pipeline,
  runningProfileId,
  setRunningProfileId,
  setHistory,
  refreshDiskAndSdk,
  onFinished,
  showToast,
  t,
}: RunOutcomeDeps): void {
  const { activeProfileId, profilesRef, setProfiles } = profilesState;
  const earlierFailureRef = useRef<string | null>(null);

  const handlePipelineFinished = async (payload: PipelineFinishedEvent) => {
    const entry = payload.historyEntry ?? null;
    const mode = pipeline.lastRunActionMode;
    const stageAtEnd = pipeline.progress?.stage || "build";
    const finishedProfileId = entry?.profileId ?? runningProfileId ?? activeProfileId;

    const error = payload.ok
      ? null
      : payload.error || t("Execução encerrada.", "Execution ended.");
    const cancelled = error !== null && isCancellation(error, entry);

    // Settled before any await: the next run of the queue can start while the history is read.
    if (payload.continues) {
      if (error && !cancelled) earlierFailureRef.current = error;
    } else {
      const failure = cancelled ? null : error ?? earlierFailureRef.current;
      earlierFailureRef.current = null;
      pipeline.markStopped();
      setRunningProfileId(null);
      if (failure) pipeline.markFailed(failure, stageAtEnd);
      else if (cancelled) pipeline.markCancelled();
      else pipeline.markSucceeded(mode);
      onFinished();
    }

    const [nextProfiles, nextHistory] = await Promise.all([
      api.listProfiles().catch(() => null),
      api.listBuildHistory().catch(() => null),
    ]);
    if (nextProfiles) setProfiles(nextProfiles);
    if (nextHistory) setHistory(nextHistory);

    const profile =
      (nextProfiles ?? profilesRef.current).find((p) => p.id === finishedProfileId) ?? null;
    if (profile?.id === activeProfileId) void refreshDiskAndSdk(profile, settings);

    const describeRun = (): string =>
      entry && isPluginRun(entry)
        ? engineSeriesLabel(entry.engineVersion)
        : `#${entry?.buildNumber ?? profile?.versionConfig.buildNumber ?? 1}`;

    const bannerBase = {
      subtitle: [entry?.profileName || profile?.name || "Unreal Build Studio", describeRun()].join(
        " · "
      ),
      theme: normalizeThemeMode(settings?.theme),
      accentColor: settings?.appAccent || ("mint" as const),
      language,
    };

    if (cancelled) return;
    if (error === null) {
      const steamBranch = entry
        ? entry.steamBranch ?? ""
        : getAutoLiveBranch(profile?.steamConfig);
      const { title, body } = describePipelineSuccess(mode, steamBranch, t);
      const isWaitingToGoLive = Boolean(entry?.steamLive && entry.steamLive !== "live");
      if (MODES_WITHOUT_CARD_RESULT.has(mode)) showToast(title);
      await notifyPipelineSucceeded(settings, {
        ...bannerBase,
        kind: "success",
        title,
        body: entry && isWaitingToGoLive ? describeSteamResult(entry, t) : body,
        screenTarget: "history",
      });
      return;
    }

    if (payload.continues) {
      showToast(
        t(
          `Uma build falhou, a próxima segue: ${error}`,
          `One build failed, the next one goes on: ${error}`
        )
      );
    } else if (MODES_WITHOUT_CARD_RESULT.has(mode)) {
      showToast(error);
    }
    await notifyPipelineFailed(settings, {
      ...bannerBase,
      kind: "failed",
      title: t(`Falha na etapa ${stageAtEnd}`, `Failed during ${stageAtEnd}`),
      body: error,
      screenTarget: "failure",
    });
  };

  useTauriEvent<PipelineFinishedEvent>("pipeline-finished", handlePipelineFinished);
  useTauriEvent<PipelineStageCompletedEvent>("pipeline-stage-completed", () =>
    notifyStageCompleted(settings)
  );
}

import { useCallback, useEffect, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { api } from "../../api/tauri";
import type { ScreenId } from "../../components/ForgeUI";
import type {
  LogLineEvent,
  PipelineActionMode,
  PipelineProgressEvent,
  SteamGuardPromptEvent,
} from "../../types/models";
import { useLatestRef } from "../../hooks/useLatestRef";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type { Translate } from "../types";

const MAX_BUFFERED_LOG_LINES = 3500;
const TRIMMED_LOG_LINES = 2500;

export interface PipelineStageTrack {
  gitSyncDone: boolean;
  buildStageDone: boolean;
  steamStageDone: boolean;
}

const EMPTY_STAGE_TRACK: PipelineStageTrack = {
  gitSyncDone: false,
  buildStageDone: false,
  steamStageDone: false,
};

export interface PipelineRunState {
  isRunning: boolean;
  setIsRunning: Dispatch<SetStateAction<boolean>>;
  progress: PipelineProgressEvent | null;
  logs: LogLineEvent[];
  elapsedSecs: number;
  elapsedSecsRef: MutableRefObject<number>;
  steamGuardPrompt: SteamGuardPromptEvent | null;
  clearSteamGuardPrompt: () => void;
  lastRunError: string | null;
  lastRunErrorStage: string | null;
  lastRunActionMode: PipelineActionMode;
  stageTrack: PipelineStageTrack;
  beginRun: (mode: PipelineActionMode, t: Translate) => void;
  beginAutomatedRun: (mode: PipelineActionMode) => void;
  markStopped: () => void;
  markSucceeded: (mode: PipelineActionMode) => void;
  markCancelled: () => void;
  markFailed: (error: string, stage: string) => void;
}

function advanceStageTrack(prev: PipelineStageTrack, stage: string): PipelineStageTrack {
  const stLower = stage.toLowerCase();
  return {
    gitSyncDone:
      prev.gitSyncDone ||
      stLower.includes("version") ||
      stLower.includes("unreal") ||
      stLower.includes("cook") ||
      stLower.includes("build") ||
      stLower.includes("zip") ||
      stLower.includes("steam"),
    buildStageDone:
      prev.buildStageDone || stLower.includes("zip") || stLower.includes("steam"),
    steamStageDone: prev.steamStageDone,
  };
}

export function usePipelineRun(setScreen: Dispatch<SetStateAction<ScreenId>>): PipelineRunState {
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<PipelineProgressEvent | null>(null);
  const [logs, setLogs] = useState<LogLineEvent[]>([]);
  const [elapsedSecs, setElapsedSecs] = useState(0);
  const [steamGuardPrompt, setSteamGuardPrompt] = useState<SteamGuardPromptEvent | null>(null);
  const [lastRunError, setLastRunError] = useState<string | null>(null);
  const [lastRunErrorStage, setLastRunErrorStage] = useState<string | null>(null);
  const [lastRunActionMode, setLastRunActionMode] =
    useState<PipelineActionMode>("full_pipeline");
  const [stageTrack, setStageTrack] = useState<PipelineStageTrack>(EMPTY_STAGE_TRACK);
  const elapsedSecsRef = useLatestRef(elapsedSecs);

  useTauriEvent<LogLineEvent>("pipeline-log", (line) => {
    setLogs((prev) => {
      const next = prev.length > MAX_BUFFERED_LOG_LINES ? prev.slice(-TRIMMED_LOG_LINES) : prev;
      return [...next, line];
    });
  });

  useTauriEvent<PipelineProgressEvent>("pipeline-progress", (payload) => {
    setProgress(payload);
    setIsRunning(payload.running);
    setStageTrack((prev) => advanceStageTrack(prev, payload.stage));
  });

  useTauriEvent<SteamGuardPromptEvent>("steam-guard-prompt", (payload) => {
    setSteamGuardPrompt(payload);
    setScreen("steam_guard");
    void api.showMainWindow("steam_guard");
  });

  useTauriEvent<{ runId: string; message?: string }>("steam-guard-resolved", () => {
    setSteamGuardPrompt(null);
    setScreen((cur) => (cur === "steam_guard" ? "run" : cur));
  });

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => {
      setElapsedSecs((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRunning]);

  const clearSteamGuardPrompt = useCallback(() => setSteamGuardPrompt(null), []);

  const resetForRun = useCallback((mode: PipelineActionMode) => {
    setLogs([]);
    setElapsedSecs(0);
    setSteamGuardPrompt(null);
    setLastRunError(null);
    setLastRunErrorStage(null);
    setLastRunActionMode(mode);
    setStageTrack(EMPTY_STAGE_TRACK);
  }, []);

  const beginAutomatedRun = useCallback(
    (mode: PipelineActionMode) => {
      resetForRun(mode);
      setIsRunning(true);
    },
    [resetForRun]
  );

  const beginRun = useCallback((mode: PipelineActionMode, t: Translate) => {
    resetForRun(mode);
    setProgress({
      runId: "",
      stage: t("Iniciando", "Starting"),
      stageIndex: 0,
      totalStages: 1,
      percent: 5,
      message: t("Preparando processo em segundo plano…", "Preparing background process…"),
      running: true,
    });
    setIsRunning(true);
  }, [resetForRun]);

  const markStopped = useCallback(() => {
    setIsRunning(false);
    setSteamGuardPrompt(null);
  }, []);

  const markSucceeded = useCallback((mode: PipelineActionMode) => {
    setLastRunError(null);
    setLastRunErrorStage(null);
    setStageTrack({
      gitSyncDone: true,
      buildStageDone: mode !== "git_only",
      steamStageDone: mode === "full_pipeline" || mode === "steam_only",
    });
  }, []);

  const markCancelled = useCallback(() => {
    setLastRunError(null);
    setLastRunErrorStage(null);
  }, []);

  const markFailed = useCallback((error: string, stage: string) => {
    setLastRunError(error);
    setLastRunErrorStage(stage);
  }, []);

  return {
    isRunning,
    setIsRunning,
    progress,
    logs,
    elapsedSecs,
    elapsedSecsRef,
    steamGuardPrompt,
    clearSteamGuardPrompt,
    lastRunError,
    lastRunErrorStage,
    lastRunActionMode,
    stageTrack,
    beginRun,
    beginAutomatedRun,
    markStopped,
    markSucceeded,
    markCancelled,
    markFailed,
  };
}

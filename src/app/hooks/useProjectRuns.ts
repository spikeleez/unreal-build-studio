import { useState } from "react";
import { api } from "../../api/tauri";
import type { ScheduleBuildOverrides } from "../../types/automation";
import type { BuildHistoryEntry, BuildProfile, PipelineActionMode } from "../../types/models";
import type { Translate } from "../types";
import type { PipelineRunState } from "./usePipelineRun";
import type { ProfilesState } from "./useProfilesState";

export interface ProjectRunsDeps {
  profilesState: ProfilesState;
  pipeline: PipelineRunState;
  showToast: (message: string) => void;
  t: Translate;
}

export interface ProjectRuns {
  runningProfileId: string | null;
  setRunningProfileId: (profileId: string | null) => void;
  startPipeline: (
    mode: PipelineActionMode,
    overrideDir?: string | null,
    profileOverride?: BuildProfile,
    runOverrides?: ScheduleBuildOverrides
  ) => Promise<void>;
  /** Repeats a run that failed, skipping the Unreal stage when its package is already on disk. */
  retryRun: (profile: BuildProfile, entry: BuildHistoryEntry) => Promise<void>;
}

/** Starts runs from any project of the Hub. The running card shows the progress, nothing navigates. */
export function useProjectRuns({
  profilesState,
  pipeline,
  showToast,
  t,
}: ProjectRunsDeps): ProjectRuns {
  const { activeProfile, activeProfileId, replaceProfile, setActiveProfileId, setDirtyDraft } =
    profilesState;
  const { setIsRunning } = pipeline;
  const [runningProfileId, setRunningProfileId] = useState<string | null>(null);

  const startPipeline: ProjectRuns["startPipeline"] = async (
    mode,
    overrideDir = null,
    profileOverride,
    runOverrides
  ) => {
    const target = profileOverride ?? activeProfile;
    if (!target) return;
    if (pipeline.isRunning) {
      showToast(t("Já existe uma build em execução.", "A build is already running."));
      return;
    }
    try {
      const saved = await api.saveProfile(target);
      replaceProfile(saved);
      setDirtyDraft(false);
      if (saved.id !== activeProfileId) setActiveProfileId(saved.id);
      setRunningProfileId(saved.id);
      pipeline.beginRun(mode, t);
      await api.startPipeline(
        saved,
        mode,
        overrideDir ? { kind: "path", path: overrideDir } : null,
        runOverrides ?? null
      );
    } catch (e) {
      setIsRunning(false);
      setRunningProfileId(null);
      showToast(t(`Não foi possível iniciar: ${String(e)}`, `Unable to start: ${String(e)}`));
    }
  };

  const retryRun: ProjectRuns["retryRun"] = async (profile, entry) => {
    const packaged = entry.stagesExecuted.includes("Unreal Build") && Boolean(entry.outputPath.trim());
    const wantedSteam = pipeline.lastRunActionMode !== "unreal_only";
    if (packaged && wantedSteam) {
      await startPipeline("steam_only", entry.outputPath, profile);
      return;
    }
    await startPipeline(pipeline.lastRunActionMode, null, profile);
  };

  return { runningProfileId, setRunningProfileId, startPipeline, retryRun };
}

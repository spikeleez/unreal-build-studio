import { useCallback, useState } from "react";
import { runsApi } from "../../api/runs";
import { api } from "../../api/tauri";
import type { RunReceipt, ScheduleBuildOverrides } from "../../types/automation";
import type {
  BuildAction,
  BuildHistoryEntry,
  BuildProfile,
  BuildSequence,
  BuildStep,
  PipelineActionMode,
} from "../../types/models";
import { createStep, resolveVerb, type BuildStepChange } from "../../utils/buildSteps";
import { getVersionChoice, resetVersionChoice } from "../services/versionChoice";
import type { Translate } from "../types";
import type { PipelineRunState } from "./usePipelineRun";
import type { ProfilesState } from "./useProfilesState";

export interface ProjectRunsDeps {
  profilesState: ProfilesState;
  pipeline: PipelineRunState;
  showToast: (message: string) => void;
  t: Translate;
}

/** Why a click did not start, shown on the card it came from. */
export interface StartProblem {
  profileId: string;
  message: string;
}

export interface ProjectRuns {
  runningProfileId: string | null;
  setRunningProfileId: (profileId: string | null) => void;
  startProblem: StartProblem | null;
  dismissStartProblem: () => void;
  /** Runs the steps now, or after the build already running. */
  runSteps: (profile: BuildProfile, steps: BuildStep[], name?: string) => Promise<void>;
  /** Runs a button of the card with the choices it remembers. `change` applies to this run only. */
  runVerb: (profile: BuildProfile, action: BuildAction, change?: BuildStepChange) => Promise<void>;
  runSequence: (profile: BuildProfile, sequence: BuildSequence) => Promise<void>;
  /** Repeats a run of the history. What it already packaged is only sent to Steam. */
  retryRun: (profile: BuildProfile, entry: BuildHistoryEntry) => Promise<void>;
  /** Runs a single stage, such as the Steam sign-in. */
  startPipeline: (
    mode: PipelineActionMode,
    overrideDir?: string | null,
    profileOverride?: BuildProfile,
    runOverrides?: ScheduleBuildOverrides
  ) => Promise<void>;
}

const ACTION_MODES: Record<BuildAction, PipelineActionMode> = {
  build: "unreal_only",
  build_and_steam: "full_pipeline",
  steam_only: "steam_only",
};

/** Starts runs from any project of the Hub. The running card shows the progress, nothing navigates. */
export function useProjectRuns({
  profilesState,
  pipeline,
  showToast,
  t,
}: ProjectRunsDeps): ProjectRuns {
  const {
    activeProfile,
    activeProfileId,
    dirtyDraft,
    profilesRef,
    replaceProfile,
    setActiveProfileId,
    setDirtyDraft,
  } = profilesState;
  const [runningProfileId, setRunningProfileId] = useState<string | null>(null);
  const [startProblem, setStartProblem] = useState<StartProblem | null>(null);
  const dismissStartProblem = useCallback(() => setStartProblem(null), []);

  const saveLatest = async (profileId: string): Promise<void> => {
    const latest = profilesRef.current.find((p) => p.id === profileId);
    if (!latest || !dirtyDraft) return;
    replaceProfile(await api.saveProfile(latest));
    setDirtyDraft(false);
  };

  /** The card reacts to the click at once. The events of the run take over from there. */
  const launch = async (
    profile: BuildProfile,
    mode: PipelineActionMode,
    start: () => Promise<RunReceipt>
  ): Promise<void> => {
    const wasIdle = !pipeline.isRunning;
    setStartProblem(null);
    if (wasIdle) {
      setRunningProfileId(profile.id);
      pipeline.beginRun(mode, t);
    }
    try {
      await saveLatest(profile.id);
      const receipt = await start();
      if (receipt.queued) {
        showToast(
          receipt.total > 1
            ? t(
                `${receipt.total} builds de ${profile.name} entraram na fila.`,
                `${receipt.total} builds of ${profile.name} joined the queue.`
              )
            : t(`${profile.name} entrou na fila.`, `${profile.name} joined the queue.`)
        );
      }
    } catch (e) {
      if (wasIdle) {
        pipeline.markStopped();
        setRunningProfileId(null);
      }
      setStartProblem({ profileId: profile.id, message: String(e) });
    }
  };

  /** Only a run that builds uses up the version picked on the card. */
  const launchSteps = (
    profile: BuildProfile,
    steps: BuildStep[],
    start: (overrides: ScheduleBuildOverrides | null) => Promise<RunReceipt>
  ): Promise<void> => {
    const builds = steps.some((step) => step.action !== "steam_only");
    const version = builds ? getVersionChoice(profile.id) : null;
    return launch(profile, ACTION_MODES[steps[0]?.action ?? "build"], async () => {
      const receipt = await start(version && { version });
      if (version) resetVersionChoice(profile.id);
      return receipt;
    });
  };

  const runSteps: ProjectRuns["runSteps"] = (profile, steps, name = "") =>
    launchSteps(profile, steps, (overrides) =>
      runsApi.runSteps(profile.id, steps, name, overrides)
    );

  const runVerb: ProjectRuns["runVerb"] = (profile, action, change) =>
    runSteps(profile, [createStep(action, { ...resolveVerb(profile, action), ...change })]);

  const runSequence: ProjectRuns["runSequence"] = (profile, sequence) =>
    launchSteps(profile, sequence.steps, (overrides) =>
      runsApi.runSequence(profile.id, sequence.id, overrides)
    );

  const retryRun: ProjectRuns["retryRun"] = (profile, entry) =>
    launch(profile, entry.request?.mode ?? "full_pipeline", () => runsApi.retry(entry.id));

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
      pipeline.markStopped();
      setRunningProfileId(null);
      showToast(t(`Não foi possível iniciar: ${String(e)}`, `Unable to start: ${String(e)}`));
    }
  };

  return {
    runningProfileId,
    setRunningProfileId,
    startProblem,
    dismissStartProblem,
    runSteps,
    runVerb,
    runSequence,
    retryRun,
    startPipeline,
  };
}

import { useEffect, useMemo, useState } from "react";
import type { AppAuraState, GlobalSettings } from "../../types/models";
import { normalizeThemeMode } from "../../utils/format";
import type { PipelineRunState } from "./usePipelineRun";

const IDLE_PROGRESS: Record<AppAuraState, number> = {
  idle: 0,
  running: 68,
  warning: 68,
  steam_guard: 0,
  success: 100,
  failed: 0,
};
const STARTING_PROGRESS = 12;

export interface AuraState {
  state: AppAuraState;
  progressPercent: number;
  previewState: AppAuraState | null;
  setPreviewState: (state: AppAuraState | null) => void;
  particlesEnabled: boolean;
}

function resolveRunAura(pipeline: PipelineRunState): AppAuraState {
  if (pipeline.steamGuardPrompt) return "steam_guard";
  if (pipeline.isRunning) return pipeline.hasWarnings ? "warning" : "running";
  if (pipeline.outcomeHold && pipeline.lastRunOutcome === "failed") return "failed";
  if (pipeline.outcomeHold && pipeline.lastRunOutcome === "success") return "success";
  return "idle";
}

/** Color of the window background, driven by the run or by the preview in the settings. */
export function useAuraState(
  settings: GlobalSettings | null,
  pipeline: PipelineRunState,
  previewAllowed: boolean
): AuraState {
  const [preview, setPreviewState] = useState<AppAuraState | null>(null);
  const previewState = previewAllowed ? preview : null;
  const state = useMemo(() => previewState ?? resolveRunAura(pipeline), [previewState, pipeline]);

  useEffect(() => {
    if (!previewAllowed) setPreviewState(null);
  }, [previewAllowed]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", normalizeThemeMode(settings?.theme));
    root.setAttribute("data-accent", settings?.appAccent || "mint");
    root.setAttribute("data-aura", state);
  }, [settings?.theme, settings?.appAccent, state]);

  return {
    state,
    progressPercent:
      !previewState && pipeline.isRunning
        ? pipeline.progress?.percent ?? STARTING_PROGRESS
        : IDLE_PROGRESS[state],
    previewState,
    setPreviewState,
    particlesEnabled: settings?.ambientParticles !== false,
  };
}

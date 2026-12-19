import { useCallback } from "react";
import { useRememberedState } from "../../hooks/useRememberedState";
import type { BuildProfile } from "../../types/models";

export type BuildWorkflowMode = "full_pipeline" | "unreal_only" | "steam_only";

/**
 * Build vs. build + Steam is stored in the profile (`steamConfig.enabledInPipeline`), so the Hub,
 * the project header and the Build screen agree. "Steam only" needs a packaged folder picked on the
 * Build screen, so it is a per-project session choice instead.
 */
export function useBuildWorkflow(
  profile: BuildProfile,
  onChangeProfile: (updated: BuildProfile) => void
): [BuildWorkflowMode, (next: BuildWorkflowMode) => void] {
  const [steamOnly, setSteamOnly] = useRememberedState(
    `buildWorkflow.steamOnly.${profile.id}`,
    false
  );

  const mode: BuildWorkflowMode = steamOnly
    ? "steam_only"
    : profile.steamConfig.enabledInPipeline
      ? "full_pipeline"
      : "unreal_only";

  const selectMode = useCallback(
    (next: BuildWorkflowMode) => {
      setSteamOnly(next === "steam_only");
      const wantsSteamStage = next === "full_pipeline";
      if (next !== "steam_only" && profile.steamConfig.enabledInPipeline !== wantsSteamStage) {
        onChangeProfile({
          ...profile,
          steamConfig: { ...profile.steamConfig, enabledInPipeline: wantsSteamStage },
        });
      }
    },
    [profile, onChangeProfile, setSteamOnly]
  );

  return [mode, selectMode];
}

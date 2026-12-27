import { api } from "../../api/tauri";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type { BuildAction } from "../../types/models";
import { resolveNavigationTarget } from "../surfaces/navigationTargets";
import type { OpenSurface } from "../surfaces/surfaceTypes";
import type { ProfilesState } from "./useProfilesState";
import type { ProjectRuns } from "./useProjectRuns";

interface TrayCommandEvent {
  action: string;
  profileId?: string | null;
}

const TRAY_VERBS: Record<string, BuildAction | undefined> = {
  build: "build",
  full: "build_and_steam",
  upload: "steam_only",
};

export interface TrayBridgeDeps {
  profilesState: ProfilesState;
  selectProfile: (id: string) => void;
  runVerb: ProjectRuns["runVerb"];
  openSurface: OpenSurface;
}

/** Commands sent by the tray window and by Windows notifications. */
export function useTrayBridge({
  profilesState,
  selectProfile,
  runVerb,
  openSurface,
}: TrayBridgeDeps): void {
  const { profilesRef, activeProfileId } = profilesState;

  useTauriEvent<TrayCommandEvent>("tray-command", async ({ action, profileId }) => {
    if (profileId && profileId !== activeProfileId) selectProfile(profileId);
    if (action === "switch_profile") return;
    if (action === "cancel") {
      await api.cancelPipeline().catch(() => {});
      return;
    }

    const targetId = profileId || activeProfileId;
    const target = profilesRef.current.find((p) => p.id === targetId) ?? profilesRef.current[0];
    const verb = TRAY_VERBS[action];
    if (target && verb) await runVerb(target, verb);
  });

  useTauriEvent<string>("tray-navigate", (target) => {
    const destination = resolveNavigationTarget(target);
    if (destination) openSurface(destination.id, { params: destination.params });
  });
}

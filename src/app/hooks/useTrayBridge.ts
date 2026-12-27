import { api } from "../../api/tauri";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type { BuildHistoryEntry } from "../../types/models";
import { resolveUploadSourceDir } from "../../utils/uploadSource";
import { resolveNavigationTarget } from "../surfaces/navigationTargets";
import type { OpenSurface } from "../surfaces/surfaceTypes";
import type { ProfilesState } from "./useProfilesState";
import type { ProjectRuns } from "./useProjectRuns";

interface TrayCommandEvent {
  action: string;
  profileId?: string | null;
}

export interface TrayBridgeDeps {
  profilesState: ProfilesState;
  history: BuildHistoryEntry[];
  previewOutDir: string;
  selectProfile: (id: string) => void;
  startPipeline: ProjectRuns["startPipeline"];
  openSurface: OpenSurface;
}

/** Commands sent by the tray window and by Windows notifications. */
export function useTrayBridge({
  profilesState,
  history,
  previewOutDir,
  selectProfile,
  startPipeline,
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
    if (!target) return;

    if (action === "build") {
      await startPipeline("unreal_only", null, target);
    } else if (action === "full") {
      await startPipeline("full_pipeline", null, target);
    } else if (action === "upload") {
      const sourceDir = resolveUploadSourceDir(null, history, target.id, previewOutDir);
      await startPipeline("steam_only", sourceDir, target);
    }
  });

  useTauriEvent<string>("tray-navigate", (target) => {
    const destination = resolveNavigationTarget(target);
    if (destination) openSurface(destination.id, { params: destination.params });
  });
}

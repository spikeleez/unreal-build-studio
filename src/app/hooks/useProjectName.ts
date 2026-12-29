import { useCallback } from "react";
import { useWorkspace } from "../AppControllerContext";

/** Name shown on the card of a project or plugin, or `fallback` when it left the Hub. */
export function useProjectName(): (profileId: string, fallback: string) => string {
  const { hubPlugins, hubProjects } = useWorkspace();
  return useCallback(
    (profileId, fallback) =>
      hubProjects.find((project) => project.profile.id === profileId)?.displayName ??
      hubPlugins.find(({ plugin }) => plugin.id === profileId)?.displayName ??
      fallback,
    [hubPlugins, hubProjects]
  );
}

/** Name on the card that is running, or null when the run belongs to none of them. */
export function useRunningName(): string | null {
  const { hubPlugins, hubProjects } = useWorkspace();
  const running =
    hubProjects.find((project) => project.isRunning) ??
    hubPlugins.find((plugin) => plugin.isRunning);
  return running?.displayName ?? null;
}

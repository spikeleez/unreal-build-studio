import { useCallback } from "react";
import { useWorkspace } from "../AppControllerContext";

/** Name shown on the card of a project, or `fallback` when it left the Hub. */
export function useProjectName(): (profileId: string, fallback: string) => string {
  const { hubProjects } = useWorkspace();
  return useCallback(
    (profileId, fallback) =>
      hubProjects.find((project) => project.profile.id === profileId)?.displayName ?? fallback,
    [hubProjects]
  );
}

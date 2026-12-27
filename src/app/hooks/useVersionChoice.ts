import { useSyncExternalStore } from "react";
import type { VersionChoice } from "../../types/versions";
import { getVersionChoice, subscribeVersionChoice } from "../services/versionChoice";

/** Version picked for the next build of a project. Null builds the next one. */
export function useVersionChoice(profileId: string): VersionChoice | null {
  return useSyncExternalStore(subscribeVersionChoice, () => getVersionChoice(profileId));
}

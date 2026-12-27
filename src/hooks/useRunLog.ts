import { useSyncExternalStore } from "react";
import { runLogStore } from "../app/services/runLogStore";
import type { LogLineEvent } from "../types/models";

/** Lines of the current run, or of the last one until another starts. */
export function useRunLog(): LogLineEvent[] {
  return useSyncExternalStore(runLogStore.subscribe, runLogStore.getSnapshot);
}

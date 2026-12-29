import type { BuildQueueSnapshot, QueuedBuild } from "../types/automation";
import type { BuildHistoryEntry } from "../types/models";
import { displayVersion } from "./format";
import { engineSeriesLabel } from "./pluginPackages";

export function findRunningBuild(queue: BuildQueueSnapshot, profileId: string): QueuedBuild | null {
  return (
    queue.items.find((item) => item.status === "running" && item.profileId === profileId) ?? null
  );
}

/** Version of the package an upload sends, or an empty string when the run makes its own. */
function packageVersion({ source }: QueuedBuild, history: BuildHistoryEntry[]): string {
  if (source?.kind === "drive") return source.version;
  if (source?.kind !== "history") return "";
  return history.find((entry) => entry.id === source.entryId)?.version ?? "";
}

/** `Shipping → default`, or `0.1.0.21 → default` when the build is already made. */
export function describeQueuedBuild(item: QueuedBuild, history: BuildHistoryEntry[]): string {
  if (item.pluginTarget) return engineSeriesLabel(item.pluginTarget.engineVersion);
  const version = packageVersion(item, history);
  const made = displayVersion(version) || (item.overrides?.configuration ?? "");
  const branch = item.overrides?.steamLiveBranch;
  return branch ? `${made} → ${branch}` : made;
}

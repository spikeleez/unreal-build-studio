import type { BuildHistoryEntry } from "../types/models";

/** Mirrors `models::UNREAL_STAGE`. */
const UNREAL_STAGE = "Unreal Build";

/** Builds of the click that made `entry`, in the order they ran. */
export function resultsOfSameClick(
  history: BuildHistoryEntry[],
  entry: BuildHistoryEntry
): BuildHistoryEntry[] {
  const batch = entry.batch;
  if (!batch || batch.total < 2) return [entry];
  return history
    .filter((other) => other.batch?.id === batch.id)
    .sort((a, b) => (a.batch?.index ?? 0) - (b.batch?.index ?? 0));
}

/** The build of a click that asks for attention: what failed, then what still has to go live. */
export function findResultToShow(results: BuildHistoryEntry[]): BuildHistoryEntry {
  return (
    results.find((entry) => entry.status === "failed") ??
    results.find((entry) => entry.status === "cancelled") ??
    results.find(isWaitingToGoLive) ??
    results[results.length - 1]
  );
}

/** Uploaded, but the players of the default branch do not get it yet. */
export function isWaitingToGoLive(entry: BuildHistoryEntry): boolean {
  return entry.steamUploaded && Boolean(entry.steamLive) && entry.steamLive !== "live";
}

/** Whether running the entry again only uploads what it already built. */
export function onlyUploadIsMissing(entry: BuildHistoryEntry): boolean {
  const goesToSteam =
    Boolean(entry.steamTargetBranch) || entry.request?.overrides?.steamUpload === true;
  return goesToSteam && !entry.steamUploaded && entry.stagesExecuted.includes(UNREAL_STAGE);
}

/** `Shipping → default`: what a run made and where it goes. */
export function describeResult(entry: BuildHistoryEntry): string {
  const branch = entry.steamTargetBranch ?? entry.steamBranch;
  return branch ? `${entry.configuration} → ${branch}` : entry.configuration;
}

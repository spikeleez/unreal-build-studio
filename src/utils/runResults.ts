import type { Translate } from "../app/types";
import type { BuildHistoryEntry, BuildProfile } from "../types/models";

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

export type BuildDelivery = "drive" | "steam";

/** Where a finished build still has to go because the run stopped before it got there. */
export function findMissingDeliveries(
  entry: BuildHistoryEntry,
  profile: BuildProfile
): BuildDelivery[] {
  const hasBuild = entry.stagesExecuted.includes(UNREAL_STAGE) || Boolean(entry.sourceEntryId);
  if (!hasBuild || entry.status === "success") return [];

  const goesToDrive =
    entry.request?.mode !== "steam_only" &&
    profile.outputConfig.cloudTarget?.mode === "google_drive";
  const goesToSteam =
    Boolean(entry.steamTargetBranch) || entry.request?.overrides?.steamUpload === true;
  const missing: BuildDelivery[] = [];
  if (goesToDrive && !entry.cloudUploads?.length) missing.push("drive");
  if (goesToSteam && !entry.steamUploaded) missing.push("steam");
  return missing;
}

export function describeMissingDeliveries(missing: BuildDelivery[], t: Translate): string {
  if (missing.length > 1) {
    return t("Build pronta, faltaram o Drive e a Steam", "Build ready, Drive and Steam are missing");
  }
  return missing[0] === "drive"
    ? t("Build pronta, faltou o Drive", "Build ready, Drive is missing")
    : t("Build pronta, faltou a Steam", "Build ready, Steam is missing");
}

/** `Shipping → default`: what a run made and where it goes. */
export function describeResult(entry: BuildHistoryEntry): string {
  const branch = entry.steamTargetBranch ?? entry.steamBranch;
  return branch ? `${entry.configuration} → ${branch}` : entry.configuration;
}

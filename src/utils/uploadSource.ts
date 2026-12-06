import type { BuildHistoryEntry } from "../types/models";

export function findLatestUploadableBuild(
  history: BuildHistoryEntry[],
  profileId: string
): BuildHistoryEntry | undefined {
  return history.find(
    (h) => h.profileId === profileId && h.status === "success" && Boolean(h.outputPath.trim())
  );
}

export function resolveUploadSourceDir(
  explicitDir: string | null | undefined,
  history: BuildHistoryEntry[],
  profileId: string,
  previewOutDir: string | null | undefined
): string | null {
  return (
    explicitDir?.trim() ||
    findLatestUploadableBuild(history, profileId)?.outputPath ||
    previewOutDir?.trim() ||
    null
  );
}

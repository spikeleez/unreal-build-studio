import type { Translate } from "../app/types";
import type { BuildHistoryEntry } from "../types/models";

const DEFAULT_BRANCH = "default";

/** What happened to a run on Steam, or null when it sent nothing there. */
export function describeSteamResult(entry: BuildHistoryEntry, t: Translate): string | null {
  if (entry.steamPreview) return t("Simulação, nada foi enviado", "Dry run, nothing was uploaded");
  if (!entry.steamUploaded) return null;
  const branch = entry.steamTargetBranch || entry.steamBranch;
  switch (entry.steamLive) {
    case "awaiting_confirmation":
      return t(`Confirme no celular para entrar na ${branch}`, `Confirm on the phone to go live on ${branch}`);
    case "manual":
      return t(`Enviada, falta publicar na ${branch}`, `Uploaded, still to publish on ${branch}`);
    case "failed":
      return t(`Enviada, mas não entrou na ${branch}`, `Uploaded, but not live on ${branch}`);
    default:
      return entry.steamBranch
        ? t(`No ar na ${entry.steamBranch}`, `Live on ${entry.steamBranch}`)
        : t("Enviada, sem branch ativa", "Uploaded, not live on any branch");
  }
}

/** The upload was meant for everyone, but the default branch does not serve it yet. */
export function isWaitingForDefault(entry: BuildHistoryEntry): boolean {
  return (
    entry.steamUploaded &&
    Boolean(entry.steamBuildId) &&
    entry.steamTargetBranch?.trim().toLowerCase() === DEFAULT_BRANCH &&
    Boolean(entry.steamLive) &&
    entry.steamLive !== "live"
  );
}

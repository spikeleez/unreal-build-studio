import type { Translate } from "../app/types";
import type { BuildHistoryEntry, SteamConfig } from "../types/models";

/** The public branch of Steam. An upload never sets it live by itself: it takes the publisher key or the Steamworks site. */
export function isDefaultSteamBranch(branch: string | null | undefined): boolean {
  return branch?.trim().toLowerCase() === "default";
}

/** Branch the upload itself sets live, or an empty string when the build is only uploaded. */
export function getAutoLiveBranch(config: Pick<SteamConfig, "setLiveBranch"> | null | undefined): string {
  const branch = config?.setLiveBranch?.trim() ?? "";
  return isDefaultSteamBranch(branch) ? "" : branch;
}

/** Where an upload ended up, or an empty string when the run sent nothing to Steam. */
export function describeSteamResult(entry: BuildHistoryEntry, t: Translate): string {
  if (!entry.steamUploaded) return "";
  const branch = entry.steamTargetBranch ?? entry.steamBranch;
  if (!branch) return t("Enviada à Steam", "Uploaded to Steam");
  switch (entry.steamLive) {
    case "awaiting_confirmation":
      return t(`Falta confirmar a ${branch} no celular`, `Confirm ${branch} on your phone`);
    case "manual":
    case "failed":
      return t(`Falta publicar na ${branch}`, `Not published on ${branch} yet`);
    default:
      return t(`Steam em ${branch}`, `Steam on ${branch}`);
  }
}

export function steamBuildsUrl(appId: string): string {
  return `https://partner.steamgames.com/apps/builds/${appId.trim()}`;
}

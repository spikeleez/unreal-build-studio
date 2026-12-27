import type { SteamConfig } from "../types/models";

/** Steam only accepts a build on its public branch when it is set live on the Steamworks site. */
export function isDefaultSteamBranch(branch: string | null | undefined): boolean {
  return branch?.trim().toLowerCase() === "default";
}

/** Branch the upload itself sets live, or an empty string when the build is only uploaded. */
export function getAutoLiveBranch(config: Pick<SteamConfig, "setLiveBranch"> | null | undefined): string {
  const branch = config?.setLiveBranch?.trim() ?? "";
  return isDefaultSteamBranch(branch) ? "" : branch;
}

export function steamBuildsUrl(appId: string): string {
  return `https://partner.steamgames.com/apps/builds/${appId.trim()}`;
}

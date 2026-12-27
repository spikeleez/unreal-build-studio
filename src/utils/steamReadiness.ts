import type { SteamConfig, SteamSessionStatus } from "../types/models";

/** First thing a project still needs before it can upload to Steam. */
export type SteamReadiness =
  | "not_configured"
  | "sdk_missing"
  | "no_account"
  | "disconnected"
  | "expired"
  | "no_app_id"
  | "no_depot"
  | "ready";

export function resolveSteamReadiness(
  config: Pick<SteamConfig, "appId" | "depots">,
  session: Pick<SteamSessionStatus, "state" | "accountMasked">
): SteamReadiness {
  const hasAppId = config.appId.trim() !== "";
  // A game that never goes to Steam has nothing to fix.
  if (!hasAppId && !session.accountMasked) return "not_configured";
  if (session.state !== "connected") return session.state;
  if (!hasAppId) return "no_app_id";
  const enabledDepots = config.depots.filter((depot) => depot.enabled);
  if (enabledDepots.length === 0 || enabledDepots.some((depot) => !depot.depotId.trim())) {
    return "no_depot";
  }
  return "ready";
}

/** Steamworks numbers the first depot of an app right after the app itself. */
export function suggestDepotId(appId: string): string | null {
  const trimmed = appId.trim();
  return /^\d{1,9}$/.test(trimmed) ? String(Number(trimmed) + 1) : null;
}

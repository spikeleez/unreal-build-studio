import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceId } from "../../app/surfaces/surfaceTypes";
import type { BuildProfile, BuildStep, SteamSessionStatus } from "../../types/models";
import { resolveDepotIds } from "../../utils/buildSteps";
import { resolveSteamReadiness } from "../../utils/steamReadiness";

/** A session that is unknown or that signs in again by itself does not stop an upload. */
function effectiveSession(
  session: SteamSessionStatus | null
): Pick<SteamSessionStatus, "state" | "accountMasked"> {
  if (!session) return { state: "connected", accountMasked: "" };
  const signsInAgain =
    session.hasPassword && (session.state === "expired" || session.state === "disconnected");
  return signsInAgain ? { ...session, state: "connected" } : session;
}

function canUpload(
  profile: BuildProfile,
  step: BuildStep,
  session: SteamSessionStatus | null
): boolean {
  const depotIds = resolveDepotIds(profile, step);
  const depots = profile.steamConfig.depots.map((depot) => ({
    ...depot,
    enabled: depotIds.includes(depot.id),
  }));
  const { appId } = profile.steamConfig;
  return resolveSteamReadiness({ appId, depots }, effectiveSession(session)) === "ready";
}

/**
 * Tells whether the steps can run. When Steam still needs something it opens its surface, instead of
 * letting an hour of Unreal end in a failed upload.
 */
export function useSteamGate(
  profile: BuildProfile,
  returnTo?: SurfaceId
): (steps: BuildStep[]) => boolean {
  const { steamSessions, openSurface } = useWorkspace();
  const session = steamSessions.statusOf(profile.id);

  return (steps) => {
    const isReady = steps.every(
      (step) => step.action === "build" || canUpload(profile, step, session)
    );
    if (!isReady) openSurface("steam", { profileId: profile.id, returnTo });
    return isReady;
  };
}

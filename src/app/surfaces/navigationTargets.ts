import type { SurfaceId, SurfaceParamsMap } from "./surfaceTypes";

export interface NavigationTarget<K extends SurfaceId = SurfaceId> {
  id: K;
  params?: SurfaceParamsMap[K];
}

/** Targets sent by the tray and by Windows notifications. An unknown target just shows the Hub. */
const NAVIGATION_TARGETS: Readonly<Record<string, NavigationTarget>> = {
  run: { id: "console" },
  failure: { id: "console" },
  history: { id: "activity" },
  build_details: { id: "activity" },
  settings: { id: "settings", params: { section: "general" } },
  "settings:updates": { id: "settings", params: { section: "updates" } },
};

export function resolveNavigationTarget(target: string): NavigationTarget | null {
  return NAVIGATION_TARGETS[target] ?? null;
}

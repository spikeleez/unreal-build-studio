import type { EngineInstallation } from "../../types/models";
import { isSamePath, normalizePathKey } from "../../utils/paths";
import type { HubProject } from "./hubProject";

export interface HubGroup {
  key: string;
  /** Null for the projects whose engine is not in the Hub. */
  engine: EngineInstallation | null;
  projects: HubProject[];
}

export const NO_ENGINE_GROUP_KEY = "no-engine";

/** One group per engine, in the order of the Hub, then the projects without one. */
export function buildHubGroups(engines: EngineInstallation[], projects: HubProject[]): HubGroup[] {
  const groups: HubGroup[] = engines.map((engine) => ({
    key: normalizePathKey(engine.installDir),
    engine,
    projects: projects.filter(
      (p) => p.engine && isSamePath(p.engine.installDir, engine.installDir)
    ),
  }));
  const withoutEngine = projects.filter((p) => !p.engine);
  if (withoutEngine.length > 0) {
    groups.push({ key: NO_ENGINE_GROUP_KEY, engine: null, projects: withoutEngine });
  }
  return groups;
}

/** A project cannot leave the Hub during its own build, and neither can its engine. */
export function hasRunningProject(group: HubGroup): boolean {
  return group.projects.some((p) => p.isRunning);
}

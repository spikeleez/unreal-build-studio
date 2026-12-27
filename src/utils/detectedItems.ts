import type {
  BuildProfile,
  DiscoveredUnrealProject,
  EngineInstallation,
} from "../types/models";
import { normalizePathKey } from "./paths";

export interface DetectedEngine {
  key: string;
  engine: EngineInstallation;
  inHub: boolean;
}

export interface DetectedProject {
  key: string;
  project: DiscoveredUnrealProject;
  /** Installed engine the project uses, even when it is not in the Hub. */
  engine: DetectedEngine | null;
  inHub: boolean;
}

export interface DetectedItems {
  engines: DetectedEngine[];
  projects: DetectedProject[];
  projectsWithoutEngine: DetectedProject[];
}

/** Projects found on the PC that have no card in the Hub yet. */
export function projectsNotInHub(
  found: DiscoveredUnrealProject[],
  profiles: BuildProfile[]
): DiscoveredUnrealProject[] {
  const known = new Set(profiles.map((p) => normalizePathKey(p.uprojectPath)).filter(Boolean));
  return found.filter((project) => !known.has(normalizePathKey(project.uprojectPath)));
}

/** What can still be added comes first. */
function newestToHubFirst<T extends { inHub: boolean }>(items: T[]): T[] {
  return [...items.filter((item) => !item.inHub), ...items.filter((item) => item.inHub)];
}

export function groupDetectedItems(
  engines: EngineInstallation[],
  hiddenEngines: string[],
  found: DiscoveredUnrealProject[],
  profiles: BuildProfile[]
): DetectedItems {
  const hidden = new Set(hiddenEngines.map(normalizePathKey));
  const detectedEngines = engines.map((engine) => {
    const key = normalizePathKey(engine.installDir);
    return { key, engine, inHub: !hidden.has(key) };
  });
  const addable = new Set(projectsNotInHub(found, profiles));
  const detectedProjects = newestToHubFirst(
    found.map((project) => ({
      key: normalizePathKey(project.uprojectPath),
      project,
      engine: detectedEngines.find((item) => item.engine.id === project.matchedEngineId) ?? null,
      inHub: !addable.has(project),
    }))
  );
  return {
    engines: newestToHubFirst(detectedEngines),
    projects: detectedProjects.filter((item) => item.engine),
    projectsWithoutEngine: detectedProjects.filter((item) => !item.engine),
  };
}

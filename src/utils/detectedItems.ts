import type {
  BuildProfile,
  DiscoveredUnrealProject,
  EngineInstallation,
} from "../types/models";
import { normalizePathKey } from "./paths";

/** Projects found on the PC that have no card in the Hub yet. */
export function projectsNotInHub(
  found: DiscoveredUnrealProject[],
  profiles: BuildProfile[]
): DiscoveredUnrealProject[] {
  const known = new Set(profiles.map((p) => normalizePathKey(p.uprojectPath)).filter(Boolean));
  return found.filter((project) => !known.has(normalizePathKey(project.uprojectPath)));
}

/** Engines installed on the PC that were removed from the Hub. */
export function enginesNotInHub(
  engines: EngineInstallation[],
  hiddenEngines: string[]
): EngineInstallation[] {
  const hidden = new Set(hiddenEngines.map(normalizePathKey));
  return engines.filter((engine) => hidden.has(normalizePathKey(engine.installDir)));
}

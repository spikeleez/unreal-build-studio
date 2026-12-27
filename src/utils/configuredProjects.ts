import type { BuildProfile } from "../types/models";

/** The profile kept while no game was added has no .uproject and never counts as a project. */
export function isConfiguredProject(profile: BuildProfile): boolean {
  return profile.uprojectPath.trim().length > 0;
}

export function configuredProjects(profiles: readonly BuildProfile[]): BuildProfile[] {
  return profiles.filter(isConfiguredProject);
}

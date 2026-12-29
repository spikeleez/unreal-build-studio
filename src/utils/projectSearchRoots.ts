import type { BuildProfile } from "../types/models";
import { getParentDir } from "./paths";

/** Parent folders of known projects, so sibling projects are found by discovery. */
export function collectProjectSearchRoots(profiles: readonly BuildProfile[]): string[] {
  const roots = profiles
    .map((p) => p.uprojectPath.trim())
    .filter(Boolean)
    .map((p) => getParentDir(getParentDir(p)));
  return Array.from(new Set(roots.filter(Boolean)));
}

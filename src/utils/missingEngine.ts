import type { BuildProfile, EngineInstallation } from "../types/models";
import { classifyEngineAssociation, resolveEngineForProfile } from "./format";
import { isSameOrInsidePath } from "./paths";

/** Why a project has no engine in the Hub. */
export type MissingEngine =
  /** On this PC, but removed from the Hub. */
  | { kind: "hidden"; engine: EngineInstallation }
  | { kind: "not_installed"; version: string }
  /** Built from source, so only the user knows which folder it is. */
  | { kind: "source" };

export function describeMissingEngine(
  association: string,
  installed: EngineInstallation | null
): MissingEngine {
  if (installed) return { kind: "hidden", engine: installed };
  return classifyEngineAssociation(association) === "launcher"
    ? { kind: "not_installed", version: association.trim() }
    : { kind: "source" };
}

export function findMissingEngine(
  profile: BuildProfile,
  association: string,
  installedEngines: EngineInstallation[]
): MissingEngine {
  return describeMissingEngine(
    association,
    resolveEngineForProfile(profile, installedEngines, association)
  );
}

/** A project kept inside the folder of an engine has no association and always uses that engine. */
export function findEnclosingEngine(
  engines: readonly EngineInstallation[],
  uprojectPath: string
): EngineInstallation | null {
  return engines.find((engine) => isSameOrInsidePath(uprojectPath, engine.installDir)) ?? null;
}

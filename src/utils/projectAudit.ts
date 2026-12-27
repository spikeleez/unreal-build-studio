import type { BuildProfile, EngineInstallation } from "../types/models";
import { configuredProjects } from "./configuredProjects";
import { classifyEngineAssociation, engineMatchesAssociation } from "./format";
import { normalizePathKey } from "./paths";

export type ProjectIssueKind =
  | "missing_file"
  | "duplicate"
  | "wrong_engine"
  | "broken_engine_link"
  | "source_without_engine"
  | "engine_not_installed";

export type ProjectFix =
  | { kind: "keep" }
  | { kind: "remove" }
  | { kind: "link"; engineId: string }
  | { kind: "unlink" };

export interface ProjectIssue {
  profile: BuildProfile;
  kind: ProjectIssueKind;
  association: string;
  /** Engine the project currently shows under in the Hub, if any. */
  currentEngine: EngineInstallation | null;
  /** Engine that matches the `.uproject` EngineAssociation, if installed. */
  expectedEngine: EngineInstallation | null;
  recommendedFix: ProjectFix;
}

export interface ProjectAuditInput {
  profiles: readonly BuildProfile[];
  engines: readonly EngineInstallation[];
  /** EngineAssociation read from disk per profile id; `null` when the `.uproject` could not be read. */
  associations: ReadonlyMap<string, string | null>;
}

function findEngineByOverride(
  engines: readonly EngineInstallation[],
  override: string
): EngineInstallation | null {
  const key = override.trim().toLowerCase();
  if (!key) return null;
  return (
    engines.find(
      (e) =>
        e.id.toLowerCase() === key ||
        e.installDir.toLowerCase() === key ||
        e.version.toLowerCase() === key
    ) ?? null
  );
}

function linkOrKeep(expected: EngineInstallation | null): ProjectFix {
  return expected ? { kind: "link", engineId: expected.id } : { kind: "keep" };
}

/**
 * Finds Hub projects that are duplicated, missing on disk, or placed under an engine that does
 * not match their `.uproject`. Every issue carries the fix applied when the user accepts it.
 */
export function auditHubProjects({
  profiles,
  engines,
  associations,
}: ProjectAuditInput): ProjectIssue[] {
  const issues: ProjectIssue[] = [];
  const firstByPath = new Map<string, BuildProfile>();
  const ordered = configuredProjects(profiles).sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
  );

  for (const profile of ordered) {
    const association = associations.get(profile.id);
    const assoc = association ?? "";
    const override = profile.engineIdOverride?.trim() ?? "";
    const overrideEngine = override ? findEngineByOverride(engines, override) : null;
    const expectedEngine = engines.find((e) => engineMatchesAssociation(e, assoc)) ?? null;
    const currentEngine = overrideEngine ?? expectedEngine;
    const base = { profile, association: assoc, currentEngine, expectedEngine };

    const pathKey = normalizePathKey(profile.uprojectPath);
    if (firstByPath.has(pathKey)) {
      issues.push({ ...base, kind: "duplicate", recommendedFix: { kind: "remove" } });
      continue;
    }
    firstByPath.set(pathKey, profile);

    if (association === null) {
      issues.push({ ...base, kind: "missing_file", recommendedFix: { kind: "remove" } });
      continue;
    }

    if (override && !overrideEngine) {
      issues.push({
        ...base,
        kind: "broken_engine_link",
        recommendedFix: expectedEngine
          ? { kind: "link", engineId: expectedEngine.id }
          : { kind: "unlink" },
      });
      continue;
    }

    const isLauncher = classifyEngineAssociation(assoc) === "launcher";
    if (overrideEngine && isLauncher && expectedEngine && overrideEngine.id !== expectedEngine.id) {
      issues.push({ ...base, kind: "wrong_engine", recommendedFix: linkOrKeep(expectedEngine) });
      continue;
    }

    if (!currentEngine) {
      issues.push({
        ...base,
        kind: isLauncher ? "engine_not_installed" : "source_without_engine",
        recommendedFix: isLauncher ? { kind: "keep" } : { kind: "remove" },
      });
    }
  }

  return issues;
}

export function isSameFix(a: ProjectFix, b: ProjectFix): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind !== "link" || (b.kind === "link" && a.engineId === b.engineId);
}

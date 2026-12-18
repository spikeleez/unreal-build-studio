import type {
  BuildHistoryEntry,
  BuildProfile,
  SmartIncrementMode,
  VersionConfig,
  VersionLedger,
} from "../types/models";
import { formatVersionString } from "./format";

export interface SmartVersionSummary {
  mode: SmartIncrementMode;
  skipFailed: boolean;
  lastBuildNumber: number | null;
  lastVersion: string | null;
  lastMajor: number | null;
  lastMinor: number | null;
  lastPatch: number | null;
  lastCommitSha: string | null;
  lastAuthor: string | null;
  lastBuildAtIso: string | null;
  lastPlatform: string | null;
  lastConfiguration: string | null;
  lastSteamBuildId: string | null;
  lastFromImportedLedger: boolean;
  nextBuildNumber: number;
  nextVersion: string;
  nextMajor: number;
  nextMinor: number;
  nextPatch: number;
  recentProfileBuilds: BuildHistoryEntry[];
}

export function parseSemverTriplet(raw: string): [number, number, number] | null {
  const clean = raw.trim().replace(/^[vV]/, "").split(/[-+\s]/)[0] ?? "";
  const parts = clean
    .split(".")
    .map((p) => Number.parseInt(p, 10))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (parts.length === 0) return null;
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function resolveEffectiveIncrementMode(vc: VersionConfig): SmartIncrementMode {
  const mode = vc.smartIncrementMode ?? (vc.autoIncrementBuild ? "build_only" : "manual");
  if (mode === "manual") return "manual";
  if (mode === "build_only" && !vc.autoIncrementBuild) return "manual";
  return mode;
}

export function advanceSemverTriplet(
  major: number,
  minor: number,
  patch: number,
  mode: SmartIncrementMode
): [number, number, number] {
  switch (mode) {
    case "auto_patch":
      return [major, minor, patch + 1];
    case "auto_minor":
      return [major, minor + 1, 0];
    case "auto_major":
      return [major + 1, 0, 0];
    default:
      return [major, minor, patch];
  }
}

export function formatVersionFromParts(
  vc: VersionConfig,
  major: number,
  minor: number,
  patch: number,
  buildNumber: number
): string {
  const mockProfile = {
    versionConfig: {
      ...vc,
      major,
      minor,
      patch,
      buildNumber,
    },
  } as BuildProfile;
  return formatVersionString(mockProfile);
}

export function computeSmartVersionSummary(
  profile: BuildProfile,
  history: BuildHistoryEntry[]
): SmartVersionSummary {
  const vc = profile.versionConfig;
  const mode = resolveEffectiveIncrementMode(vc);
  const skipFailed = vc.skipFailedBuilds !== false;
  const profileBuilds = history.filter((h) => h.profileId === profile.id);

  const qualifying = profileBuilds.filter((h) => !skipFailed || h.status === "success");
  const bestHistory = qualifying.reduce<BuildHistoryEntry | null>((best, cur) => {
    if (!best) return cur;
    if (cur.buildNumber > best.buildNumber) return cur;
    if (cur.buildNumber === best.buildNumber && cur.startedAt > best.startedAt) return cur;
    return best;
  }, null);

  const ledger: VersionLedger | null = vc.versionLedger ?? null;
  const ledgerAhead =
    Boolean(ledger && ledger.lastBuildNumber > 0) &&
    (!bestHistory || (ledger?.lastBuildNumber ?? 0) > bestHistory.buildNumber);

  const nextMajor = vc.major;
  const nextMinor = vc.minor;
  const nextPatch = vc.patch;
  const nextBuildNumber = Math.max(
    1,
    vc.buildNumber,
    ledger && ledger.lastBuildNumber > 0 && mode !== "manual"
      ? ledger.lastBuildNumber + 1
      : 1,
    bestHistory && mode !== "manual" ? bestHistory.buildNumber + 1 : 1
  );
  const nextVersion = formatVersionFromParts(vc, nextMajor, nextMinor, nextPatch, nextBuildNumber);

  if (ledgerAhead && ledger) {
    const parsedLedger =
      ledger.lastMajor > 0 || ledger.lastMinor > 0 || ledger.lastPatch > 0
        ? ([ledger.lastMajor, ledger.lastMinor, ledger.lastPatch] as [number, number, number])
        : parseSemverTriplet(ledger.lastVersion) ?? [vc.major, vc.minor, vc.patch];
    return {
      mode,
      skipFailed,
      lastBuildNumber: ledger.lastBuildNumber,
      lastVersion: ledger.lastVersion || `${parsedLedger[0]}.${parsedLedger[1]}.${parsedLedger[2]}`,
      lastMajor: parsedLedger[0],
      lastMinor: parsedLedger[1],
      lastPatch: parsedLedger[2],
      lastCommitSha: ledger.lastCommitSha || null,
      lastAuthor: ledger.lastAuthor || null,
      lastBuildAtIso: ledger.lastBuildAtIso || null,
      lastPlatform: ledger.lastPlatform || null,
      lastConfiguration: ledger.lastConfiguration || null,
      lastSteamBuildId: ledger.lastSteamBuildId ?? null,
      lastFromImportedLedger: true,
      nextBuildNumber,
      nextVersion,
      nextMajor,
      nextMinor,
      nextPatch,
      recentProfileBuilds: profileBuilds.slice(0, 6),
    };
  }

  if (bestHistory) {
    const parsedHistory = parseSemverTriplet(bestHistory.version) ?? [
      vc.major,
      vc.minor,
      vc.patch,
    ];
    return {
      mode,
      skipFailed,
      lastBuildNumber: bestHistory.buildNumber,
      lastVersion: bestHistory.version,
      lastMajor: parsedHistory[0],
      lastMinor: parsedHistory[1],
      lastPatch: parsedHistory[2],
      lastCommitSha: bestHistory.gitCommit ? bestHistory.gitCommit.slice(0, 7) : null,
      lastAuthor: bestHistory.author || ledger?.lastAuthor || null,
      lastBuildAtIso: bestHistory.finishedAt || bestHistory.startedAt,
      lastPlatform: bestHistory.platform,
      lastConfiguration: bestHistory.configuration,
      lastSteamBuildId: bestHistory.steamBuildId ?? null,
      lastFromImportedLedger: false,
      nextBuildNumber,
      nextVersion,
      nextMajor,
      nextMinor,
      nextPatch,
      recentProfileBuilds: profileBuilds.slice(0, 6),
    };
  }

  return {
    mode,
    skipFailed,
    lastBuildNumber: null,
    lastVersion: null,
    lastMajor: null,
    lastMinor: null,
    lastPatch: null,
    lastCommitSha: null,
    lastAuthor: null,
    lastBuildAtIso: null,
    lastPlatform: null,
    lastConfiguration: null,
    lastSteamBuildId: null,
    lastFromImportedLedger: false,
    nextBuildNumber,
    nextVersion,
    nextMajor,
    nextMinor,
    nextPatch,
    recentProfileBuilds: profileBuilds.slice(0, 6),
  };
}

/**
 * Reconciles an imported VersionConfig onto a local profile so teammates never regress
 * or collide on build numbers when importing a shared profile JSON.
 */
export function mergeImportedVersionConfig(
  localProfile: BuildProfile,
  importedConfig: VersionConfig,
  localHistory: BuildHistoryEntry[]
): VersionConfig {
  const localSummary = computeSmartVersionSummary(localProfile, localHistory);
  const importedLedger = importedConfig.versionLedger ?? null;
  const localMax = localSummary.lastBuildNumber ?? 0;
  const importedMax = importedLedger?.lastBuildNumber ?? 0;
  const mode = resolveEffectiveIncrementMode(importedConfig);

  if (importedMax >= localMax && importedLedger && importedMax > 0) {
    const [nm, nmi, np] = advanceSemverTriplet(
      importedLedger.lastMajor,
      importedLedger.lastMinor,
      importedLedger.lastPatch,
      mode
    );
    const nextBuild = Math.max(
      importedConfig.buildNumber,
      localProfile.versionConfig.buildNumber,
      mode === "manual" ? importedMax : importedMax + 1
    );
    return {
      ...importedConfig,
      major: mode === "manual" ? importedConfig.major : nm,
      minor: mode === "manual" ? importedConfig.minor : nmi,
      patch: mode === "manual" ? importedConfig.patch : np,
      buildNumber: nextBuild,
      versionLedger: {
        ...importedLedger,
        nextSuggestedBuildNumber: nextBuild,
        nextSuggestedVersion: formatVersionFromParts(
          importedConfig,
          mode === "manual" ? importedConfig.major : nm,
          mode === "manual" ? importedConfig.minor : nmi,
          mode === "manual" ? importedConfig.patch : np,
          nextBuild
        ),
      },
    };
  }

  const nextBuild = Math.max(
    importedConfig.buildNumber,
    localProfile.versionConfig.buildNumber,
    localMax > 0 ? localMax + 1 : 1
  );
  return {
    ...importedConfig,
    major: localMax > importedMax ? localProfile.versionConfig.major : importedConfig.major,
    minor: localMax > importedMax ? localProfile.versionConfig.minor : importedConfig.minor,
    patch: localMax > importedMax ? localProfile.versionConfig.patch : importedConfig.patch,
    buildNumber: nextBuild,
    versionLedger: localMax > importedMax
      ? localProfile.versionConfig.versionLedger ?? importedLedger
      : importedLedger,
  };
}

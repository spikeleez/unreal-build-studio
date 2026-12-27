/** What a build does with the version sequence. Absent means the next version. */
export type VersionChoice =
  | { kind: "next" }
  | { kind: "repeat" }
  | { kind: "exact"; version: string };

export interface VersionNumber {
  major: number;
  minor: number;
  patch: number;
  build: number;
}

export type KnownBuildSource = "history" | "cloud" | "ledger";

/** A build that already took a version, here or on a teammate's machine. */
export interface KnownBuild {
  number: VersionNumber;
  version: string;
  stage: string | null;
  configuration: string | null;
  platform: string | null;
  source: KnownBuildSource;
  inProgress: boolean;
  author: string;
  builtAt: string;
  runId: string | null;
}

export type SharedVersionsState = "unlinked" | "synced" | "cached" | "offline";

export interface SharedVersionsStatus {
  state: SharedVersionsState;
  checkedAt: string | null;
  error: string | null;
}

export interface VersionOutlook {
  next: string;
  nextBuildNumber: number;
  last: KnownBuild | null;
  /** The newest known builds, highest version first. */
  builds: KnownBuild[];
  shared: SharedVersionsStatus;
}

export interface VersionPreview {
  version: string;
  buildNumber: number;
  /** Builds that already have this version. */
  existing: KnownBuild[];
}

/** Two machines built the same version while one of them was offline. */
export interface VersionConflictEvent {
  runId: string;
  profileId: string;
  profileName: string;
  version: string;
  build: KnownBuild;
}

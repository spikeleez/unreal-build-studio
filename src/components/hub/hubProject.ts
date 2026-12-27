import type {
  BuildHistoryEntry,
  BuildProfile,
  EngineInstallation,
  HubProjectQuickInfo,
} from "../../types/models";
import { resolveEngineForProfile } from "../../utils/format";
import { getParentDir } from "../../utils/paths";

/** Everything a card and its slots know about one project, active or not. */
export interface HubProject {
  profile: BuildProfile;
  displayName: string;
  projectDir: string;
  /** Null when the project is not inside a Git repository. */
  gitRoot: string | null;
  checkedOutBranch: string | null;
  defaultBranch: string | null;
  gitDirty: boolean;
  engine: EngineInstallation | null;
  /** What the `.uproject` says about its engine. Empty for source builds and unread projects. */
  engineAssociation: string;
  /** The `.uproject` was moved, deleted or is on a disconnected drive. */
  isMissing: boolean;
  thumbnailUrl: string | null;
  /** The repository holds a shared build configuration file. */
  hasRepoConfig: boolean;
  lastBuild: BuildHistoryEntry | null;
  isRunning: boolean;
}

export interface ProjectSlotProps {
  project: HubProject;
}

export function toHubProject(
  profile: BuildProfile,
  quick: HubProjectQuickInfo | null,
  isMissing: boolean,
  engines: EngineInstallation[],
  history: BuildHistoryEntry[],
  isRunning: boolean
): HubProject {
  return {
    profile,
    displayName: quick?.displayName || profile.name,
    projectDir: quick?.projectDir || getParentDir(profile.uprojectPath),
    gitRoot: quick?.gitRepoRoot || null,
    checkedOutBranch: quick?.gitBranch || null,
    defaultBranch: quick?.gitDefaultBranch || null,
    gitDirty: Boolean(quick?.gitDirty),
    engine: resolveEngineForProfile(profile, engines, quick?.engineAssociation || ""),
    engineAssociation: quick?.engineAssociation ?? "",
    isMissing,
    thumbnailUrl: quick?.thumbnailDataUrl || null,
    hasRepoConfig: Boolean(quick?.hasRepoConfig),
    lastBuild: history.find((entry) => entry.profileId === profile.id) ?? null,
    isRunning,
  };
}

import type { BuildBatchInfo, BuildConfiguration, BuildSource, PipelineActionMode } from "./models";
import type { PluginEngineTarget } from "./plugins";
import type { VersionChoice } from "./versions";

export type BuildTriggerKind = "manual" | "queue" | "schedule" | "git_commit" | "mcp";

export interface BuildTrigger {
  kind: BuildTriggerKind;
  label: string;
  scheduleId?: string | null;
  commit?: string | null;
}

export type QueuedBuildStatus = "pending" | "running";

export interface ScheduleBuildOverrides {
  branch?: string | null;
  configuration?: BuildConfiguration | null;
  cleanBuild?: boolean | null;
  createZip?: boolean | null;
  steamLiveBranch?: string | null;
  steamPreviewOnly?: boolean | null;
  gitPull?: boolean | null;
  onlyIfNewCommits?: boolean;
  platform?: string | null;
  /** Ids of the depots to upload, in place of the ones enabled in the project. */
  steamDepotIds?: string[] | null;
  /** Forces the Steam stage of a full pipeline on or off. */
  steamUpload?: boolean | null;
  version?: VersionChoice | null;
}

export interface ScheduleBranchCatalog {
  hasGitRepo: boolean;
  githubOwnerRepo?: string | null;
  defaultBranch?: string | null;
  branches: string[];
  profileTargetSummary: string[];
  warning?: string | null;
}

export interface QueuedBuild {
  id: string;
  profileId: string;
  profileName: string;
  mode: PipelineActionMode;
  trigger: BuildTrigger;
  overrides?: ScheduleBuildOverrides;
  enqueuedAt: string;
  status: QueuedBuildStatus;
  runId?: string | null;
  batch?: BuildBatch | null;
  source?: BuildSource | null;
  /** Started by hand, so it runs even with the queue paused. */
  immediate?: boolean;
  /** Engine of a `plugin_package`, whose `profileId` is the plugin. */
  pluginTarget?: PluginEngineTarget | null;
}

export interface BuildVersionPin {
  major: number;
  minor: number;
  patch: number;
  buildNumber: number;
  preRelease: string;
  versionTemplate: string;
}

/** Links the builds started by a single click, all built with the same version and commit. */
export interface BuildBatch extends BuildBatchInfo {
  version?: BuildVersionPin | null;
  configurations: BuildConfiguration[];
  platforms: string[];
  commit?: string | null;
}

export type QueuePausedReason = "user" | "failure" | "cancelled" | "restored";

export interface BuildQueueSnapshot {
  items: QueuedBuild[];
  paused: boolean;
  stopOnFailure: boolean;
  pausedReason?: QueuePausedReason | null;
}

export interface EnqueueBuildRequest {
  profileId: string;
  mode: PipelineActionMode;
  overrides?: ScheduleBuildOverrides;
  /** Package that `steam_only` sends. Null is the newest one. */
  source?: BuildSource | null;
  /** Saved sequence of the project to run in place of `mode`. */
  sequenceId?: string | null;
  pluginTarget?: PluginEngineTarget | null;
}

/** What a click did: started right away or joined the queue. */
export interface RunReceipt {
  queued: boolean;
  runId: string | null;
  batchId: string | null;
  total: number;
}

export type QueueMoveDirection = "up" | "down" | "top";

export type ScheduleTrigger =
  | { kind: "daily"; time: string; weekdays: number[] }
  | { kind: "interval"; everyMinutes: number }
  | { kind: "git_commit"; pollMinutes: number };

export type ScheduleTriggerKind = ScheduleTrigger["kind"];

export interface ScheduleRuntimeState {
  lastTriggeredAt?: string | null;
  lastPolledAt?: string | null;
  lastSkippedAt?: string | null;
  lastStatusNote?: string | null;
  lastSeenCommits: Record<string, string>;
  lastError?: string | null;
}

export interface BuildSchedule {
  id: string;
  name: string;
  enabled: boolean;
  profileIds: string[];
  mode: PipelineActionMode;
  trigger: ScheduleTrigger;
  overrides?: ScheduleBuildOverrides;
  /** Saved sequence to run in place of `mode`. Needs exactly one project. */
  sequenceId?: string | null;
  createdAt: string;
  updatedAt: string;
  state: ScheduleRuntimeState;
}

export interface PipelineStartedEvent {
  runId: string;
  profileId: string;
  profileName: string;
  mode: PipelineActionMode;
  trigger: BuildTrigger;
  configuration?: BuildConfiguration;
  platform?: string;
  batch?: BuildBatchInfo | null;
}

export interface QueueDispatchFailedEvent {
  itemId: string;
  profileName: string;
  error: string;
}

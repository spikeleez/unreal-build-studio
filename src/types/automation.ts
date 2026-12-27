import type { BuildConfiguration, PipelineActionMode } from "./models";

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
}

export interface BuildVersionPin {
  major: number;
  minor: number;
  patch: number;
  buildNumber: number;
  preRelease: string;
  versionTemplate: string;
}

/** Links the configurations queued by a single build request, all built with the same version. */
export interface BuildBatch {
  id: string;
  version?: BuildVersionPin | null;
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
}

export interface QueueDispatchFailedEvent {
  itemId: string;
  profileName: string;
  error: string;
}

import type { HubProject } from "../../components/hub/hubProject";
import type {
  AppLanguage,
  BuildHistoryEntry,
  BuildProfile,
  PipelineActionMode,
  PipelineProgressEvent,
  ProfileAccentColor,
  ThemeMode,
  TrayProfileSummary,
  TraySnapshot,
} from "../../types/models";
import { displayVersion, normalizeThemeMode } from "../../utils/format";
import { getAutoLiveBranch } from "../../utils/steamBranch";
import type { PipelineStageTrack } from "../hooks/usePipelineRun";

export interface TraySnapshotInput {
  theme: ThemeMode | undefined;
  appAccent?: ProfileAccentColor;
  language: AppLanguage | undefined;
  projects: readonly HubProject[];
  activeProfile: BuildProfile | null;
  history: BuildHistoryEntry[];
  previewOutDir: string;
  isRunning: boolean;
  progress: PipelineProgressEvent | null;
  elapsedSecs: number;
  lastRunError: string | null;
  lastRunErrorStage: string | null;
  stageTrack: PipelineStageTrack;
  lastRunActionMode: PipelineActionMode;
}

export function buildTraySnapshot({
  theme,
  appAccent,
  language,
  projects,
  activeProfile,
  history,
  previewOutDir,
  isRunning,
  progress,
  elapsedSecs,
  lastRunError,
  lastRunErrorStage,
  stageTrack,
  lastRunActionMode,
}: TraySnapshotInput): TraySnapshot {
  const profSummaries = projects.map(
    ({ profile, displayName, engine }): TrayProfileSummary => ({
      id: profile.id,
      name: displayName,
      accentColor: profile.accentColor || "mint",
      configuration: profile.unrealConfig.configuration,
      engineLabel: engine ? `UE ${engine.version}` : "UE",
      steamBranchLabel: getAutoLiveBranch(profile.steamConfig),
      buildNumber: profile.versionConfig.buildNumber,
    })
  );

  const activeSummary =
    profSummaries.find((s) => s.id === activeProfile?.id) ??
    profSummaries[0] ??
    null;

  const latestForProfile =
    history.find((h) => h.profileId === activeProfile?.id) ??
    history[0] ??
    null;
  const latestSuccessForProfile =
    history.find(
      (h) =>
        h.profileId === activeProfile?.id &&
        h.status === "success" &&
        Boolean(h.outputPath)
    ) ?? null;

  const canUploadSteam = Boolean(
    activeProfile &&
      activeProfile.steamConfig.appId.trim() &&
      (latestSuccessForProfile?.outputPath || previewOutDir)
  );

  return {
    theme: normalizeThemeMode(theme),
    language: language || "pt-BR",
    accentColor: appAccent || "mint",
    isRunning,
    canRunActions: Boolean(activeProfile?.uprojectPath?.trim()),
    canUploadSteam,
    stage: progress?.stage || "",
    stageIndex: progress?.stageIndex ?? 0,
    totalStages: progress?.totalStages ?? 1,
    percent: progress?.percent ?? 0,
    elapsedSecs: elapsedSecs,
    message: progress?.message || "",
    lastError: lastRunError,
    lastErrorStage: lastRunErrorStage,
    activeProfile: activeSummary,
    profiles: profSummaries,
    latestBuildNumber: latestForProfile?.buildNumber ?? null,
    readyBuildVersion: latestSuccessForProfile?.version
      ? displayVersion(latestSuccessForProfile.version)
      : null,
    latestBuildStatus: latestForProfile?.status ?? null,
    steamStageDone: stageTrack.steamStageDone,
    activeRunMode: isRunning ? lastRunActionMode : null,
  };
}

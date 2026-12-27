import type {
  AppLanguage,
  BuildHistoryEntry,
  BuildProfile,
  EngineInstallation,
  PipelineActionMode,
  PipelineProgressEvent,
  ProfileAccentColor,
  ThemeMode,
  TrayProfileSummary,
  TraySnapshot,
} from "../../types/models";
import { configuredProjects } from "../../utils/configuredProjects";
import { displayVersion, normalizeThemeMode, resolveEngineForProfile } from "../../utils/format";
import { getAutoLiveBranch } from "../../utils/steamBranch";
import type { PipelineStageTrack } from "../hooks/usePipelineRun";

export interface TraySnapshotInput {
  theme: ThemeMode | undefined;
  appAccent?: ProfileAccentColor;
  language: AppLanguage | undefined;
  profiles: BuildProfile[];
  activeProfile: BuildProfile | null;
  engines: EngineInstallation[];
  engineAssociation: string;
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
  profiles,
  activeProfile,
  engines,
  engineAssociation,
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
  const profSummaries: TrayProfileSummary[] = configuredProjects(profiles).map((p) => {
    const eng = resolveEngineForProfile(
      p,
      engines,
      p.id === activeProfile?.id ? engineAssociation : ""
    );
    return {
      id: p.id,
      name: p.name,
      accentColor: p.accentColor || "mint",
      configuration: p.unrealConfig.configuration,
      engineLabel: eng ? `UE ${eng.version}` : "UE",
      steamBranchLabel: getAutoLiveBranch(p.steamConfig),
      buildNumber: p.versionConfig.buildNumber,
    };
  });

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

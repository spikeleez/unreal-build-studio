import { tx } from "../../i18n";
import type {
  AppLanguage,
  BuildHistoryEntry,
  BuildProfile,
  EngineInstallation,
  GitHubRepoSummary,
  GitRepoStatus,
  PipelineActionMode,
  PipelineProgressEvent,
  ProfileAccentColor,
  ThemeMode,
  TrayProfileSummary,
  TraySnapshot,
} from "../../types/models";
import {
  normalizeThemeMode,
  resolveEngineForProfile,
  resolveTargetBranchDisplay,
} from "../../utils/format";
import type { PipelineStageTrack } from "../hooks/usePipelineRun";

export interface TraySnapshotInput {
  theme: ThemeMode | undefined;
  appAccent?: ProfileAccentColor;
  language: AppLanguage | undefined;
  profiles: BuildProfile[];
  activeProfile: BuildProfile | null;
  engines: EngineInstallation[];
  engineAssociation: string;
  gitStatus: GitRepoStatus | null;
  ghSummary: GitHubRepoSummary | null;
  history: BuildHistoryEntry[];
  existingUploadDir: string | null;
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
  gitStatus,
  ghSummary,
  history,
  existingUploadDir,
  previewOutDir,
  isRunning,
  progress,
  elapsedSecs,
  lastRunError,
  lastRunErrorStage,
  stageTrack,
  lastRunActionMode,
}: TraySnapshotInput): TraySnapshot {
  const profSummaries: TrayProfileSummary[] = profiles.map((p) => {
    const eng = resolveEngineForProfile(
      p,
      engines,
      p.id === activeProfile?.id ? engineAssociation : ""
    );
    const branchDisp =
      p.id === activeProfile?.id
        ? resolveTargetBranchDisplay(p, gitStatus, ghSummary)
        : p.gitConfig.targetMode === "branch" && p.gitConfig.targetBranch
        ? p.gitConfig.targetBranch
        : gitStatus?.defaultBranch ||
          tx(language, "branch padrão", "default branch");
    const ver = p.versionConfig;
    return {
      id: p.id,
      name: p.name,
      accentColor: p.accentColor || "mint",
      configuration: p.unrealConfig.configuration,
      engineLabel: eng ? `UE ${eng.version}` : "UE",
      branchLabel: branchDisp,
      steamBranchLabel: p.steamConfig.setLiveBranch?.trim() || "default",
      buildNumber: ver.buildNumber,
      versionLabel: `v${ver.major}.${ver.minor}.${ver.patch}`,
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
      (existingUploadDir ||
        latestSuccessForProfile?.outputPath ||
        previewOutDir)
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
    latestBuildVersion: latestForProfile?.version
      ? `v${latestForProfile.version.replace(/^v/, "")}`
      : null,
    latestBuildStatus: latestForProfile?.status ?? null,
    latestBuildBranch: latestForProfile?.gitBranch ?? null,
    latestBuildOutputPath:
      existingUploadDir || latestSuccessForProfile?.outputPath || null,
    gitSyncDone: stageTrack.gitSyncDone,
    buildStageDone: stageTrack.buildStageDone,
    steamStageDone: stageTrack.steamStageDone,
    activeRunMode: isRunning ? lastRunActionMode : null,
  };
}

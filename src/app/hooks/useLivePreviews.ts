import { useEffect, useState } from "react";
import { api } from "../../api/tauri";
import type {
  BuildConfiguration,
  BuildProfile,
  GitHubRepoSummary,
  GitRepoStatus,
  OutputLayoutPreview,
  ProjectInspection,
  VdfPreview,
} from "../../types/models";
import { getSelectedConfigurations } from "../../utils/buildConfigurations";
import { resolveGitTarget, resolveTargetCommit } from "../../utils/gitTarget";
import type { SurfaceId } from "../surfaces/surfaceTypes";

const PREVIEW_DEBOUNCE_MS = 65;
const UNREAL_PREVIEW_SURFACE: SurfaceId = "unreal";
const STEAM_PREVIEW_SURFACE: SurfaceId = "steam";

export interface ConfigLayoutPreview {
  configuration: BuildConfiguration;
  layout: OutputLayoutPreview;
}

export interface LivePreviews {
  previewRootDir: string;
  previewOutDir: string;
  previewConfigLayouts: ConfigLayoutPreview[];
  uatPreviewCmd: string;
  vdfPreview: VdfPreview | null;
}

export function resolveProjectName(
  profile: BuildProfile,
  inspection: ProjectInspection | null
): string {
  return (
    inspection?.projectName ||
    profile.uprojectPath.split(/[\\/]/).pop()?.replace(/\.uproject$/i, "") ||
    profile.name ||
    "UnrealProject"
  );
}

export function useLivePreviews(
  activeProfile: BuildProfile | null,
  inspection: ProjectInspection | null,
  gitStatus: GitRepoStatus | null,
  ghSummary: GitHubRepoSummary | null,
  openSurfaceId: SurfaceId | null
): LivePreviews {
  const [previewRootDir, setPreviewRootDir] = useState("");
  const [previewOutDir, setPreviewOutDir] = useState("");
  const [previewConfigLayouts, setPreviewConfigLayouts] = useState<ConfigLayoutPreview[]>([]);
  const [uatPreviewCmd, setUatPreviewCmd] = useState("");
  const [vdfPreview, setVdfPreview] = useState<VdfPreview | null>(null);

  useEffect(() => {
    if (!activeProfile) return;
    let cancelled = false;
    const projName = resolveProjectName(activeProfile, inspection);
    const target = resolveGitTarget(activeProfile.gitConfig, {
      openBranch: gitStatus?.currentBranch ?? null,
      defaultBranch: ghSummary?.defaultBranch || gitStatus?.defaultBranch || null,
    });
    const branch = target.name;
    const shortSha = resolveTargetCommit(target, gitStatus);
    const selectedConfigs = getSelectedConfigurations(activeProfile.unrealConfig);

    const timer = setTimeout(() => {
      Promise.all(
        selectedConfigs.map((cfg) => {
          const perCfgProfile: BuildProfile = {
            ...activeProfile,
            unrealConfig: {
              ...activeProfile.unrealConfig,
              configuration: cfg,
            },
          };
          return api
            .previewOutputLayout(perCfgProfile, projName, branch, shortSha)
            .then((layout): ConfigLayoutPreview => ({ configuration: cfg, layout }));
        })
      )
        .then((entries) => {
          if (cancelled || entries.length === 0) return;
          const primary = entries[0].layout;
          setPreviewRootDir(primary.rootDir);
          setPreviewOutDir(primary.outputDir);
          setPreviewConfigLayouts(entries);
        })
        .catch(() => {});

      if (openSurfaceId === UNREAL_PREVIEW_SURFACE) {
        api
          .previewUnrealCommand(
            activeProfile,
            inspection?.engineAssociation || "",
            projName,
            branch,
            shortSha
          )
          .then((cmd) => {
            if (!cancelled) setUatPreviewCmd(cmd);
          })
          .catch(() => {});
      }

      if (openSurfaceId === STEAM_PREVIEW_SURFACE) {
        api
          .previewSteamVdf(activeProfile, projName, branch, shortSha)
          .then((vdf) => {
            if (!cancelled) setVdfPreview(vdf);
          })
          .catch(() => {});
      }
    }, PREVIEW_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeProfile, inspection, gitStatus, ghSummary, openSurfaceId]);

  return {
    previewRootDir,
    previewOutDir,
    previewConfigLayouts,
    uatPreviewCmd,
    vdfPreview,
  };
}

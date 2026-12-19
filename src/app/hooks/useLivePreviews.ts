import { useEffect, useState } from "react";
import { api } from "../../api/tauri";
import type { ScreenId } from "../../components/ForgeUI";
import type { ProjectOverlayTab } from "./useProjectOverlay";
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
import { resolveTargetBranchDisplay, resolveTargetCommitDisplay } from "../../utils/format";

const PREVIEW_DEBOUNCE_MS = 65;
const UNREAL_PREVIEW_SCREENS: ReadonlySet<ScreenId> = new Set(["unreal", "advanced", "review"]);
const STEAM_PREVIEW_SCREENS: ReadonlySet<ScreenId> = new Set(["steam", "depots"]);

export interface ConfigLayoutPreview {
  configuration: BuildConfiguration;
  layout: OutputLayoutPreview;
}

export interface LivePreviews {
  previewRootDir: string;
  previewGroupDir: string | null;
  previewOutDir: string;
  previewZipPath: string;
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
  screen: ScreenId,
  overlayTab: ProjectOverlayTab | null = null
): LivePreviews {
  const [previewRootDir, setPreviewRootDir] = useState("");
  const [previewGroupDir, setPreviewGroupDir] = useState<string | null>(null);
  const [previewOutDir, setPreviewOutDir] = useState("");
  const [previewZipPath, setPreviewZipPath] = useState("");
  const [previewConfigLayouts, setPreviewConfigLayouts] = useState<ConfigLayoutPreview[]>([]);
  const [uatPreviewCmd, setUatPreviewCmd] = useState("");
  const [vdfPreview, setVdfPreview] = useState<VdfPreview | null>(null);

  useEffect(() => {
    if (!activeProfile) return;
    let cancelled = false;
    const projName = resolveProjectName(activeProfile, inspection);
    const branch = resolveTargetBranchDisplay(activeProfile, gitStatus, ghSummary);
    const shortSha = resolveTargetCommitDisplay(activeProfile, gitStatus, ghSummary);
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
          setPreviewGroupDir(primary.groupDir);
          setPreviewOutDir(primary.outputDir);
          setPreviewZipPath(primary.zipPath);
          setPreviewConfigLayouts(entries);
        })
        .catch(() => {});

      if (UNREAL_PREVIEW_SCREENS.has(screen) || overlayTab === "build") {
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

      if (STEAM_PREVIEW_SCREENS.has(screen) || overlayTab === "steam") {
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
  }, [activeProfile, inspection, gitStatus, ghSummary, screen, overlayTab]);

  return {
    previewRootDir,
    previewGroupDir,
    previewOutDir,
    previewZipPath,
    previewConfigLayouts,
    uatPreviewCmd,
    vdfPreview,
  };
}

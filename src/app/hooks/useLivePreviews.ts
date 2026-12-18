import { useEffect, useState } from "react";
import { api } from "../../api/tauri";
import type { ScreenId } from "../../components/ForgeUI";
import type { ProjectOverlayTab } from "./useProjectOverlay";
import type {
  BuildProfile,
  GitHubRepoSummary,
  GitRepoStatus,
  ProjectInspection,
  VdfPreview,
} from "../../types/models";
import { resolveTargetBranchDisplay, resolveTargetCommitDisplay } from "../../utils/format";

const PREVIEW_DEBOUNCE_MS = 65;
const UNREAL_PREVIEW_SCREENS: ReadonlySet<ScreenId> = new Set(["unreal", "advanced", "review"]);
const STEAM_PREVIEW_SCREENS: ReadonlySet<ScreenId> = new Set(["steam", "depots"]);

export interface LivePreviews {
  previewRootDir: string;
  previewGroupDir: string | null;
  previewOutDir: string;
  previewZipPath: string;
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
  const [uatPreviewCmd, setUatPreviewCmd] = useState("");
  const [vdfPreview, setVdfPreview] = useState<VdfPreview | null>(null);

  useEffect(() => {
    if (!activeProfile) return;
    const projName = resolveProjectName(activeProfile, inspection);
    const branch = resolveTargetBranchDisplay(activeProfile, gitStatus, ghSummary);
    const shortSha = resolveTargetCommitDisplay(activeProfile, gitStatus, ghSummary);

    const timer = setTimeout(() => {
      api
        .previewOutputLayout(activeProfile, projName, branch, shortSha)
        .then((layout) => {
          setPreviewRootDir(layout.rootDir);
          setPreviewGroupDir(layout.groupDir);
          setPreviewOutDir(layout.outputDir);
          setPreviewZipPath(layout.zipPath);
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
          .then(setUatPreviewCmd)
          .catch(() => {});
      }

      if (STEAM_PREVIEW_SCREENS.has(screen) || overlayTab === "steam") {
        api
          .previewSteamVdf(activeProfile, projName, branch, shortSha)
          .then(setVdfPreview)
          .catch(() => {});
      }
    }, PREVIEW_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [activeProfile, inspection, gitStatus, ghSummary, screen, overlayTab]);

  return {
    previewRootDir,
    previewGroupDir,
    previewOutDir,
    previewZipPath,
    uatPreviewCmd,
    vdfPreview,
  };
}

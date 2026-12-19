import React from "react";
import { ChevronRight } from "lucide-react";
import type { ScreenId } from "./ForgeUI";
import { ProjectBranchControl } from "./ProjectBranchControl";
import { ProjectBuildButton } from "./ProjectBuildButton";
import { ProjectCoverCard } from "./ProjectCoverCard";
import { useBuildWorkflow } from "../app/hooks/useBuildWorkflow";
import { resolveSingleProjectCoverPalette } from "../utils/projectCover";
import { useI18n } from "../i18n";
import { useWorkspace } from "../app/AppControllerContext";
import { resolveEngineForProfile, formatVersionString } from "../utils/format";
import { resolveQuickBuildPlatform } from "../utils/buildConfigurations";
import { getParentDir } from "../utils/paths";

export const ProjectConfigHeader: React.FC<{ screen: ScreenId }> = ({ screen }) => {
  const { t } = useI18n();
  const {
    changeProfile,
    checkoutActiveBranch,
    engines,
    gitStatus,
    inspection,
    isRunning,
    profile,
    profiles,
    pullBranch,
    pullingBranch,
    quickStartPlatformBuild,
    setScreen,
    showToast,
  } = useWorkspace();
  const [workflow, selectWorkflow] = useBuildWorkflow(profile, changeProfile);

  const matchedEngine = resolveEngineForProfile(
    profile,
    engines,
    inspection?.engineAssociation || ""
  );
  const displayName =
    inspection?.displayName || inspection?.projectName || profile.name;
  const versionStr = inspection?.iniProjectVersion || formatVersionString(profile);
  const thumbUrl = inspection?.thumbnailDataUrl || null;
  const palette = resolveSingleProjectCoverPalette(profile, profiles);
  const projectDir = inspection?.projectDir || getParentDir(profile.uprojectPath);

  return (
    <div className="shrink-0 h-[56px] border-b border-[var(--divider)] bg-[var(--fill-tertiary)] px-[24px] flex items-center">
      <div className="w-full flex items-center justify-between gap-[12px] min-w-0">
        <div className="flex items-center gap-[10px] min-w-0">
          <button
            type="button"
            onClick={() => setScreen("overview")}
            title={t("Voltar para a lista de projetos", "Back to the project list")}
            className="h-[28px] px-[8px] -ml-[8px] rounded-[8px] text-[12.5px] font-medium text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-primary)] transition-colors cursor-pointer shrink-0"
          >
            Hub
          </button>
          <ChevronRight className="w-[14px] h-[14px] text-[var(--label-tertiary)] shrink-0 -mx-[4px]" />

          <ProjectCoverCard
            thumbnailUrl={thumbUrl}
            projectName={displayName}
            palette={palette}
            size="xs"
          />

          <div className="flex items-center gap-[8px] min-w-0">
            <span className="text-[13.5px] leading-[17px] font-bold text-[var(--label-primary)] truncate max-w-[260px]">
              {displayName}
            </span>
            <span className="hidden sm:inline px-[7px] py-[1px] rounded-[6px] bg-[var(--fill-primary)] border border-[var(--divider)] text-[10.5px] font-mono text-[var(--label-secondary)] shrink-0">
              {matchedEngine
                ? `UE ${matchedEngine.version}`
                : t("Sem engine", "No engine")}{" "}
              · v{versionStr}
            </span>
          </div>

          {gitStatus?.isGitRepo && (
            <ProjectBranchControl
              profile={profile}
              gitStatus={gitStatus}
              projectDir={projectDir}
              isRunning={isRunning}
              pullingBranch={pullingBranch}
              onSelectBranch={checkoutActiveBranch}
              onPullBranch={(branch) => pullBranch(branch, false)}
              onOpenSourceSettings={() => setScreen("project_git")}
              onShowToast={showToast}
            />
          )}
        </div>

        {screen !== "platform_build" && (
          <ProjectBuildButton
            profile={profile}
            workflow={workflow}
            isRunning={isRunning}
            onSelectWorkflow={selectWorkflow}
            onStartBuild={() =>
              void quickStartPlatformBuild(profile, resolveQuickBuildPlatform(profile.unrealConfig))
            }
            onOpenBuildScreen={() => setScreen("platform_build")}
          />
        )}
      </div>
    </div>
  );
};

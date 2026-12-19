import React from "react";
import { ArrowLeft } from "lucide-react";
import type { ScreenId } from "./ForgeUI";
import { ProjectBranchControl } from "./ProjectBranchControl";
import { ProjectBuildButton } from "./ProjectBuildButton";
import { ProjectCoverCard } from "./ProjectCoverCard";
import { useBuildWorkflow } from "../app/hooks/useBuildWorkflow";
import {
  PROJECT_SECTIONS,
  findProjectSection,
  resolveSectionEntryScreen,
  type ProjectSectionDef,
} from "../app/projectSections";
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
    openExportProfile,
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
  const activeSection = findProjectSection(screen);

  const openScreen = (target: ScreenId) => {
    if (target === "export_config") {
      void openExportProfile(profile);
      return;
    }
    setScreen(target);
  };

  const handleSelectSection = (section: ProjectSectionDef) => {
    if (section.id === activeSection?.id) return;
    openScreen(resolveSectionEntryScreen(section));
  };

  return (
    <div className="shrink-0 border-b border-[var(--divider)] bg-[var(--fill-tertiary)] px-[24px] sm:px-[40px] py-[10px] flex flex-col gap-[10px]">
      <div className="flex items-center justify-between gap-[12px] flex-wrap">
        <div className="flex items-center gap-[10px] min-w-0 flex-wrap">
          <button
            type="button"
            onClick={() => setScreen("overview")}
            className="h-[30px] px-[10px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] text-[12px] font-medium text-[var(--label-primary)] flex items-center gap-[6px] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-[14px] h-[14px]" />
            <span>{t("Voltar ao Hub", "Back to Hub")}</span>
          </button>

          <span className="h-[18px] w-[1px] bg-[var(--divider)] shrink-0" />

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

      <nav
        aria-label={t("Seções do projeto", "Project sections")}
        className="flex items-center gap-[6px] overflow-x-auto pb-[2px] -mb-[2px]"
      >
        {PROJECT_SECTIONS.map((section) => {
          const isCurrent = section.id === activeSection?.id;
          return (
            <button
              key={section.id}
              type="button"
              aria-current={isCurrent ? "page" : undefined}
              onClick={() => handleSelectSection(section)}
              className={`h-[30px] px-[11px] rounded-[8px] text-[12px] whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                isCurrent
                  ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                  : "text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-primary)]"
              }`}
            >
              {t(section.pt, section.en)}
            </button>
          );
        })}
      </nav>

      {activeSection && activeSection.pages.length > 1 && (
        <nav
          aria-label={t(activeSection.pt, activeSection.en)}
          className="flex items-center gap-[4px] overflow-x-auto"
        >
          {activeSection.pages.map((page) => {
            const isCurrent = page.screen === screen;
            return (
              <button
                key={page.screen}
                type="button"
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => openScreen(page.screen)}
                className={`h-[26px] px-[10px] rounded-[7px] text-[11.5px] whitespace-nowrap transition-colors cursor-pointer shrink-0 border ${
                  isCurrent
                    ? "border-[var(--profile-border)] bg-[var(--fill-primary)] text-[var(--label-primary)] font-semibold"
                    : "border-transparent text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-primary)]"
                }`}
              >
                {t(page.pt, page.en)}
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};

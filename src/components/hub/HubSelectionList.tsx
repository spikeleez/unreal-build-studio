import React from "react";
import { useI18n } from "../../i18n";
import { engineTitle } from "../../utils/format";
import { countOf } from "../../utils/plural";
import { BrandIconUnreal } from "../BrandIcons";
import { ForgeCheckRow } from "../ForgeCheckRow";
import { ForgeButton } from "../ForgeUI";
import { SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";
import { hasRunningProject, type HubGroup } from "./hubGroups";
import type { HubSelection } from "./useHubSelection";

/** Takes the place of the cards while selecting, so dozens of projects fit on the screen. */
export const HubSelectionList: React.FC<{
  groups: readonly HubGroup[];
  selection: HubSelection;
}> = ({ groups, selection }) => {
  const { t } = useI18n();
  const runningTag = t("Build em andamento", "Build running");

  return (
    <>
      {groups.map((group) => {
        const { engine, projects } = group;
        const title = engine ? engineTitle(engine) : t("Sem engine", "No engine");
        const removable = projects.filter((p) => !p.isRunning);
        const allSelected = removable.every(selection.hasProject);
        return (
          <SurfaceSection
            key={group.key}
            title={title}
            action={
              removable.length > 0 && (
                <ForgeButton
                  size="sm"
                  variant="ghost"
                  onClick={() => selection.toggleProjects(group, projects, !allSelected)}
                >
                  {allSelected
                    ? t("Limpar projetos", "Clear projects")
                    : engine
                      ? t("Só os projetos", "Only the projects")
                      : t("Todos os projetos", "All projects")}
                </ForgeButton>
              )
            }
          >
            <SurfaceRows>
              {engine && (
                <ForgeCheckRow
                  title={t(`Engine ${title}`, `${title} engine`)}
                  detail={engine.installDir}
                  tag={
                    hasRunningProject(group)
                      ? runningTag
                      : projects.length > 0
                        ? t(
                            `e ${countOf(projects.length, "projeto", "projetos")}`,
                            `and ${countOf(projects.length, "project", "projects")}`
                          )
                        : undefined
                  }
                  icon={<BrandIconUnreal className="w-[15px] h-[15px]" />}
                  checked={selection.hasEngine(group)}
                  disabled={hasRunningProject(group)}
                  onChange={(checked) => selection.toggleEngine(group, checked)}
                />
              )}
              {projects.map((project) => (
                <ForgeCheckRow
                  key={project.profile.id}
                  title={project.displayName}
                  detail={project.profile.uprojectPath}
                  tag={project.isRunning ? runningTag : undefined}
                  checked={selection.hasProject(project)}
                  disabled={project.isRunning}
                  onChange={(checked) => selection.toggleProjects(group, [project], checked)}
                />
              ))}
            </SurfaceRows>
          </SurfaceSection>
        );
      })}
    </>
  );
};

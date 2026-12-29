import React, { useMemo } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { EngineInstallation } from "../../types/models";
import { engineTitle } from "../../utils/format";
import { PLUGIN_GROUP_KEY, PluginGroup } from "../plugins/PluginGroup";
import { DetectedProjectsNotice } from "./DetectedProjectsNotice";
import { EngineGroup } from "./EngineGroup";
import { EngineMenu } from "./EngineMenu";
import { HubDialogs } from "./HubDialogs";
import { HubEmptyState } from "./HubEmptyState";
import { buildHubGroups, hasRunningProject, type HubGroup } from "./hubGroups";
import type { HubProject } from "./hubProject";
import { HubSelectionBar } from "./HubSelectionBar";
import { HubSelectionList } from "./HubSelectionList";
import { NoEngineMenu } from "./NoEngineMenu";
import type { AddGameState } from "./useAddGame";
import type { CollapsedGroups } from "./useCollapsedGroups";
import type { HubDialogsState } from "./useHubDialogs";
import { useHubEngines } from "./useHubEngines";
import type { HubSelection } from "./useHubSelection";

export interface HubViewProps {
  dialogs: HubDialogsState;
  selection: HubSelection;
  collapsedGroups: CollapsedGroups;
  addGame: AddGameState["addGame"];
}

/** The page of the app: every engine with its projects, then the plugins. */
export const HubView: React.FC<HubViewProps> = ({
  dialogs,
  selection,
  collapsedGroups,
  addGame,
}) => {
  const { t } = useI18n();
  const { hubProjects, hubPlugins, visibleEngines, openAutoDetect, showToast } = useWorkspace();
  const { moveEngine, hideEngines } = useHubEngines();
  const { openDialog } = dialogs;

  const groups = useMemo(
    () => buildHubGroups(visibleEngines, hubProjects),
    [visibleEngines, hubProjects]
  );

  const removeProjects = (projects: HubProject[], engines: EngineInstallation[] = []) =>
    openDialog({ kind: "remove", profiles: projects.map((p) => p.profile), engines, plugins: [] });

  const removeEngine = (engine: EngineInstallation, projects: HubProject[]) => {
    if (projects.length === 0) void hideEngines([engine]);
    else removeProjects(projects, [engine]);
  };

  const addGameTo = (engine: EngineInstallation, group: HubGroup) => {
    collapsedGroups.setCollapsed([group.key], false);
    void addGame(engine);
  };

  const renderMenu = (group: HubGroup, index: number, title: string) => {
    const { engine, projects } = group;
    if (!engine) {
      return (
        <NoEngineMenu
          label={title}
          isRunning={hasRunningProject(group)}
          onAudit={() => openDialog({ kind: "audit" })}
          onRemoveAll={() => removeProjects(projects)}
        />
      );
    }
    return (
      <EngineMenu
        label={title}
        isRunning={hasRunningProject(group)}
        canMoveUp={index > 0}
        canMoveDown={index < visibleEngines.length - 1}
        onAddGame={() => addGameTo(engine, group)}
        onOpenFolder={() =>
          void api.openFolderInExplorer(engine.installDir).catch((e) => showToast(String(e)))
        }
        onMove={(delta) => void moveEngine(engine, delta)}
        onRemove={() => removeEngine(engine, projects)}
      />
    );
  };

  return (
    <div className="w-full px-[32px] pt-[10px] pb-[36px] flex flex-col gap-[26px]">
      <DetectedProjectsNotice />

      {groups.length === 0 && (
        <HubEmptyState
          onDetect={() => void openAutoDetect()}
          onAddEngine={() => openDialog({ kind: "add_engine" })}
        />
      )}

      {selection.active ? (
        <HubSelectionList groups={groups} plugins={hubPlugins} selection={selection} />
      ) : (
        groups.map((group, index) => {
          const { engine } = group;
          const title = engine ? engineTitle(engine) : t("Sem engine", "No engine");
          return (
            <EngineGroup
              key={group.key}
              title={title}
              detail={
                engine?.installDir ??
                t(
                  "A engine destes projetos não está no Hub",
                  "The engine of these projects is not in the Hub"
                )
              }
              projects={group.projects}
              collapsed={collapsedGroups.isCollapsed(group.key)}
              onCollapsedChange={(collapsed) =>
                collapsedGroups.setCollapsed([group.key], collapsed)
              }
              menu={renderMenu(group, index, title)}
              onAddGame={engine ? () => addGameTo(engine, group) : undefined}
              onRemoveProject={(project) => removeProjects([project])}
            />
          );
        })
      )}

      {!selection.active && (groups.length > 0 || hubPlugins.length > 0) && (
        <PluginGroup
          plugins={hubPlugins}
          collapsed={collapsedGroups.isCollapsed(PLUGIN_GROUP_KEY)}
          onCollapsedChange={(collapsed) =>
            collapsedGroups.setCollapsed([PLUGIN_GROUP_KEY], collapsed)
          }
          onAdd={() => openDialog({ kind: "add_plugin" })}
          onRemove={(plugins) =>
            openDialog({ kind: "remove", profiles: [], engines: [], plugins })
          }
        />
      )}

      <HubSelectionBar
        groups={groups}
        plugins={hubPlugins}
        selection={selection}
        openDialog={openDialog}
      />

      <HubDialogs {...dialogs} onProjectsRemoved={selection.stop} />
    </div>
  );
};

import React, { useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Trash2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { EngineInstallation } from "../../types/models";
import { getEngineFolderLabel } from "../../utils/format";
import { isSamePath } from "../../utils/paths";
import { countOf } from "../../utils/plural";
import { resolveUniqueProjectCoverMap } from "../../utils/projectCover";
import { ForgeButton } from "../ForgeUI";
import { useMotionTokens } from "../motion/MotionPreference";
import { DetectedProjectsNotice } from "./DetectedProjectsNotice";
import { EngineGroup } from "./EngineGroup";
import { EngineMenu } from "./EngineMenu";
import { HubDialogs } from "./HubDialogs";
import { HubEmptyState } from "./HubEmptyState";
import type { HubProject } from "./hubProject";
import type { AddGameState } from "./useAddGame";
import type { HubDialogsState } from "./useHubDialogs";
import { useHubEngines } from "./useHubEngines";
import { useProjectSelection } from "./useProjectSelection";

export interface HubViewProps {
  dialogs: HubDialogsState;
  addGame: AddGameState["addGame"];
}

/** The page of the app: every engine with its projects. */
export const HubView: React.FC<HubViewProps> = ({ dialogs, addGame }) => {
  const { t } = useI18n();
  const {
    hubProjects,
    visibleEngines,
    refreshHubProjects,
    rescanEnvironment,
    openAutoDetect,
    showToast,
  } = useWorkspace();
  const { moveEngine, hideEngine } = useHubEngines();
  const selection = useProjectSelection();
  const motionTokens = useMotionTokens();
  const { openDialog } = dialogs;

  const palettes = useMemo(
    () => resolveUniqueProjectCoverMap(hubProjects.map((p) => p.profile)),
    [hubProjects]
  );
  const unassigned = hubProjects.filter((p) => !p.engine);
  const projectsOf = (engine: EngineInstallation): HubProject[] =>
    hubProjects.filter((p) => p.engine && isSamePath(p.engine.installDir, engine.installDir));

  const removeProject = (project: HubProject) =>
    openDialog({ kind: "remove", profiles: [project.profile], engine: null });

  const removeEngine = (engine: EngineInstallation, projects: HubProject[]) => {
    if (projects.length === 0) void hideEngine(engine);
    else openDialog({ kind: "remove", profiles: projects.map((p) => p.profile), engine });
  };

  const selected = hubProjects.filter((p) => selection.isSelected(p.profile.id));

  return (
    <div className="mx-auto w-full max-w-[1240px] px-[24px] pt-[10px] pb-[36px] flex flex-col gap-[22px]">
      <DetectedProjectsNotice />

      {visibleEngines.length === 0 && hubProjects.length === 0 && (
        <HubEmptyState
          onDetect={() => void openAutoDetect()}
          onAddEngine={() => openDialog({ kind: "add_engine" })}
        />
      )}

      {visibleEngines.map((engine, index) => {
        const projects = projectsOf(engine);
        const title = getEngineFolderLabel(engine).replace("_", " ");
        return (
          <EngineGroup
            key={engine.installDir}
            title={title}
            detail={engine.installDir}
            projects={projects}
            palettes={palettes}
            selection={selection}
            onAddGame={() => void addGame(engine)}
            onRemoveProject={removeProject}
            menu={
              <EngineMenu
                label={title}
                hasProjects={projects.length > 0}
                canMoveUp={index > 0}
                canMoveDown={index < visibleEngines.length - 1}
                onAddGame={() => void addGame(engine)}
                onOpenFolder={() =>
                  void api
                    .openFolderInExplorer(engine.installDir)
                    .catch((e) => showToast(String(e)))
                }
                onMove={(delta) => void moveEngine(engine, delta)}
                onReload={() => {
                  void refreshHubProjects();
                  void rescanEnvironment();
                }}
                onSelectMany={selection.start}
                onAudit={() => openDialog({ kind: "audit" })}
                onRemove={() => removeEngine(engine, projects)}
              />
            }
          />
        );
      })}

      {unassigned.length > 0 && (
        <EngineGroup
          title={t("Sem engine", "No engine")}
          detail={t(
            "A engine destes projetos não está no Hub",
            "The engine of these projects is not in the Hub"
          )}
          projects={unassigned}
          palettes={palettes}
          selection={selection}
          onRemoveProject={removeProject}
        />
      )}

      <AnimatePresence>
        {selection.active && (
          <motion.div
            {...motionTokens.toast}
            className="sticky bottom-[16px] z-20 self-center rounded-[14px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] pl-[16px] pr-[8px] py-[8px] flex items-center gap-[10px]"
          >
            <span className="text-[12.5px] leading-[16px] tabular-nums text-[var(--label-primary)]">
              {t(countOf(selected.length, "selecionado", "selecionados"), `${selected.length} selected`)}
            </span>
            <ForgeButton size="sm" variant="ghost" onClick={selection.stop}>
              {t("Cancelar", "Cancel")}
            </ForgeButton>
            <ForgeButton
              size="sm"
              variant="danger"
              disabled={selected.length === 0}
              onClick={() =>
                openDialog({
                  kind: "remove",
                  profiles: selected.map((p) => p.profile),
                  engine: null,
                })
              }
            >
              <Trash2 className="w-[13px] h-[13px]" />
              {t("Remover", "Remove")}
            </ForgeButton>
          </motion.div>
        )}
      </AnimatePresence>

      <HubDialogs {...dialogs} onProjectsRemoved={selection.stop} />
    </div>
  );
};

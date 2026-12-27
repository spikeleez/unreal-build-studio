import React, { useState } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import { getEngineFolderLabel } from "../../utils/format";
import { countOf } from "../../utils/plural";
import { ForgeConfirmDialog } from "../ForgeUI";
import { AddEngineModal } from "./AddEngineModal";
import { ProjectAuditModal, type ProjectFixRequest } from "./ProjectAuditModal";
import type { HubDialog, HubDialogsState } from "./useHubDialogs";
import { useHubEngines } from "./useHubEngines";

type RemovalRequest = Extract<HubDialog, { kind: "remove" }>;

const MAX_LISTED_NAMES = 4;

function listNames(profiles: readonly BuildProfile[]): string {
  const names = profiles.slice(0, MAX_LISTED_NAMES).map((p) => p.name);
  const rest = profiles.length - names.length;
  return rest > 0 ? `${names.join(", ")} +${rest}` : names.join(", ");
}

const RemovalDialog: React.FC<{
  request: RemovalRequest | null;
  onClose: () => void;
  onRemoved: () => void;
}> = ({ request, onClose, onRemoved }) => {
  const { t } = useI18n();
  const { deleteProfiles, showToast } = useWorkspace();
  const { hideEngine } = useHubEngines();
  const [removing, setRemoving] = useState(false);
  const [shown, setShown] = useState<RemovalRequest | null>(request);
  // The text stays while the dialog fades out.
  if (request && request !== shown) setShown(request);

  const confirm = async () => {
    if (!request) return;
    setRemoving(true);
    try {
      // Settings go first: deleting the active profile saves them again with another project.
      if (request.engine) await hideEngine(request.engine);
      const removed = await deleteProfiles(request.profiles);
      showToast(
        request.engine
          ? t(
              `${getEngineFolderLabel(request.engine)} saiu do Hub.`,
              `${getEngineFolderLabel(request.engine)} left the Hub.`
            )
          : t(
              `${countOf(removed, "projeto removido", "projetos removidos")} do Hub.`,
              `${countOf(removed, "project", "projects")} removed from the Hub.`
            )
      );
      onRemoved();
    } catch (e) {
      showToast(String(e));
    } finally {
      setRemoving(false);
      onClose();
    }
  };

  const names = shown ? listNames(shown.profiles) : "";
  const engineLabel = shown?.engine ? getEngineFolderLabel(shown.engine) : null;
  const removesOne = shown?.profiles.length === 1;
  const settingsNote = removesOne
    ? t("As configurações dele neste app são apagadas.", "Its settings in this app are deleted.")
    : t("As configurações deles neste app são apagadas.", "Their settings in this app are deleted.");
  const keepNote = removesOne
    ? t(
        "Os arquivos do projeto, o histórico e as builds no disco continuam.",
        "The project files, history and builds on disk stay."
      )
    : t(
        "Os arquivos dos projetos, o histórico e as builds no disco continuam.",
        "The project files, history and builds on disk stay."
      );

  return (
    <ForgeConfirmDialog
      open={request !== null}
      busy={removing}
      title={
        engineLabel
          ? t(`Remover ${engineLabel} do Hub?`, `Remove ${engineLabel} from the Hub?`)
          : shown && shown.profiles.length > 1
            ? t(
                `Remover ${shown.profiles.length} projetos do Hub?`,
                `Remove ${shown.profiles.length} projects from the Hub?`
              )
            : t(`Remover ${names} do Hub?`, `Remove ${names} from the Hub?`)
      }
      message={
        engineLabel && names
          ? `${t(`Sai junto: ${names}.`, `Also leaves: ${names}.`)} ${settingsNote} ${keepNote}`
          : `${settingsNote} ${keepNote}`
      }
      confirmLabel={t("Remover", "Remove")}
      cancelLabel={t("Cancelar", "Cancel")}
      onCancel={onClose}
      onConfirm={() => void confirm()}
    />
  );
};

export const HubDialogs: React.FC<HubDialogsState & { onProjectsRemoved: () => void }> = ({
  dialog,
  closeDialog,
  onProjectsRemoved,
}) => {
  const { t } = useI18n();
  const {
    hubProjects,
    visibleEngines,
    saveSpecificProfile,
    deleteProfiles,
    refreshHubProjects,
    showToast,
  } = useWorkspace();

  const applyFixes = async (requests: ProjectFixRequest[]) => {
    const removals = requests.filter((r) => r.fix.kind === "remove").map((r) => r.profile);
    let relinked = 0;
    for (const { profile, fix } of requests) {
      if (fix.kind !== "link" && fix.kind !== "unlink") continue;
      await saveSpecificProfile({
        ...profile,
        engineIdOverride: fix.kind === "link" ? fix.engineId : null,
      });
      relinked += 1;
    }
    const removed = await deleteProfiles(removals);
    await refreshHubProjects();
    showToast(
      t(
        `Projetos verificados: ${countOf(relinked, "movido", "movidos")}, ${countOf(removed, "removido", "removidos")}.`,
        `Projects checked: ${relinked} moved, ${removed} removed.`
      )
    );
  };

  return (
    <>
      <AddEngineModal open={dialog?.kind === "add_engine"} onClose={closeDialog} />
      <ProjectAuditModal
        open={dialog?.kind === "audit"}
        profiles={hubProjects.map((p) => p.profile)}
        engines={visibleEngines}
        onClose={closeDialog}
        onApply={applyFixes}
      />
      <RemovalDialog
        request={dialog?.kind === "remove" ? dialog : null}
        onClose={closeDialog}
        onRemoved={onProjectsRemoved}
      />
    </>
  );
};

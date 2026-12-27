import React, { useState } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { engineTitle } from "../../utils/format";
import { countOf } from "../../utils/plural";
import { ForgeConfirmDialog } from "../ForgeUI";
import { AddEngineModal } from "./AddEngineModal";
import { ProjectAuditModal, type ProjectFixRequest } from "./ProjectAuditModal";
import type { HubDialog, HubDialogsState } from "./useHubDialogs";
import { useHubEngines } from "./useHubEngines";

type RemovalRequest = Extract<HubDialog, { kind: "remove" }>;

const MAX_LISTED_NAMES = 4;

function listNames(names: readonly string[]): string {
  const listed = names.slice(0, MAX_LISTED_NAMES).join(", ");
  const rest = names.length - MAX_LISTED_NAMES;
  return rest > 0 ? `${listed} +${rest}` : listed;
}

const RemovalDialog: React.FC<{
  request: RemovalRequest | null;
  onClose: () => void;
  onRemoved: () => void;
}> = ({ request, onClose, onRemoved }) => {
  const { t } = useI18n();
  const { deleteProfiles, showToast } = useWorkspace();
  const { hideEngines } = useHubEngines();
  const [removing, setRemoving] = useState(false);
  const [shown, setShown] = useState<RemovalRequest | null>(request);
  // The text stays while the dialog fades out.
  if (request && request !== shown) setShown(request);

  const confirm = async () => {
    if (!request) return;
    setRemoving(true);
    try {
      // Settings go first: deleting the active profile saves them again with another project.
      if (request.engines.length > 0) await hideEngines(request.engines);
      const removed = await deleteProfiles(request.profiles);
      if (removed === request.profiles.length) {
        const count = removed + request.engines.length;
        showToast(
          t(
            `${countOf(count, "item removido", "itens removidos")} do Hub.`,
            `${countOf(count, "item", "items")} removed from the Hub.`
          )
        );
      }
      onRemoved();
    } catch (e) {
      showToast(String(e));
    } finally {
      setRemoving(false);
      onClose();
    }
  };

  const profiles = shown?.profiles ?? [];
  const engines = shown?.engines ?? [];
  const projectNames = listNames(profiles.map((p) => p.name));
  const engineNames = listNames(engines.map(engineTitle));
  const projectCount = countOf(profiles.length, "projeto", "projetos");
  const projectCountEn = countOf(profiles.length, "project", "projects");

  const describeSubject = (): string => {
    if (engines.length === 0) {
      return profiles.length === 1 ? projectNames : t(projectCount, projectCountEn);
    }
    const engineText =
      engines.length === 1 ? engineNames : countOf(engines.length, "engine", "engines");
    if (profiles.length === 0) return engineText;
    return t(`${engineText} e ${projectCount}`, `${engineText} and ${projectCountEn}`);
  };

  const subject = describeSubject();
  const details = [
    engines.length > 1 && `Engines: ${engineNames}.`,
    profiles.length > 0 &&
      (profiles.length > 1 || engines.length > 0) &&
      t(`Projetos: ${projectNames}.`, `Projects: ${projectNames}.`),
    profiles.length > 0 &&
      (profiles.length === 1
        ? t("As configurações dele neste app são apagadas.", "Its settings in this app are deleted.")
        : t(
            "As configurações deles neste app são apagadas.",
            "Their settings in this app are deleted."
          )),
    profiles.length > 0
      ? t(
          "Os arquivos, o histórico e as builds no disco continuam.",
          "The files, history and builds on disk stay."
        )
      : t("Nada é apagado do disco.", "Nothing is deleted from disk."),
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <ForgeConfirmDialog
      open={request !== null}
      busy={removing}
      title={t(`Remover ${subject} do Hub?`, `Remove ${subject} from the Hub?`)}
      message={details}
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

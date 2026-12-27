import React, { useState } from "react";
import { api } from "../../api/tauri";
import type { BuildCopyState } from "../../app/hooks/useBuildCopy";
import { useI18n } from "../../i18n";
import { formatBytes } from "../../utils/format";
import { ForgeButton, ForgeConfirmDialog } from "../ForgeUI";
import { SurfaceRow, SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";

export interface BuildCopySectionProps {
  buildCopy: BuildCopyState;
  isRunning: boolean;
  onError: (message: string) => void;
}

/** Second folder of the project, where the branches that are not open are built. */
export const BuildCopySection: React.FC<BuildCopySectionProps> = ({
  buildCopy,
  isRunning,
  onError,
}) => {
  const { t, lang } = useI18n();
  const { copy, removeCopy } = buildCopy;
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);

  if (!copy) return null;

  const remove = async () => {
    setRemoving(true);
    try {
      await removeCopy();
      setConfirming(false);
    } catch (e) {
      onError(String(e));
    } finally {
      setRemoving(false);
    }
  };

  const size = formatBytes(copy.sizeBytes, lang);
  const free = formatBytes(copy.freeBytes, lang);

  return (
    <SurfaceSection
      title={t("Cópia para builds", "Copy for builds")}
      hint={t(
        "Uma branch que não está aberta é gerada aqui, sem mexer na sua pasta.",
        "A branch that is not open is built here, without touching your folder."
      )}
    >
      <SurfaceRows>
        <SurfaceRow
          label={copy.path}
          hint={
            copy.exists
              ? t(`Ocupa ${size}. ${free} livres no disco.`, `Takes ${size}. ${free} free on the disk.`)
              : copy.hasRoom
              ? t(
                  `Criada na primeira vez, com cerca de ${size}. ${free} livres no disco.`,
                  `Created the first time, about ${size}. ${free} free on the disk.`
                )
              : t(
                  `Precisa de cerca de ${size} e o disco tem ${free} livres.`,
                  `Needs about ${size} and the disk has ${free} free.`
                )
          }
        >
          {copy.exists && (
            <>
              <ForgeButton
                size="sm"
                onClick={() =>
                  void api.openFolderInExplorer(copy.path).catch((e: unknown) => onError(String(e)))
                }
              >
                {t("Abrir pasta", "Open folder")}
              </ForgeButton>
              <ForgeButton
                size="sm"
                variant="ghost"
                disabled={isRunning}
                onClick={() => setConfirming(true)}
              >
                {t("Apagar", "Delete")}
              </ForgeButton>
            </>
          )}
        </SurfaceRow>
      </SurfaceRows>
      <ForgeConfirmDialog
        open={confirming}
        title={t("Apagar a cópia para builds?", "Delete the copy for builds?")}
        message={t(
          `Libera ${size}. A sua pasta e as builds prontas continuam. A próxima build de outra branch cria a cópia de novo e demora mais.`,
          `Frees ${size}. Your folder and the finished builds stay. The next build of another branch creates the copy again and takes longer.`
        )}
        confirmLabel={t("Apagar", "Delete")}
        cancelLabel={t("Cancelar", "Cancel")}
        busy={removing}
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      />
    </SurfaceSection>
  );
};

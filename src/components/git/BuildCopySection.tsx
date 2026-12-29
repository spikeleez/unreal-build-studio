import React, { useState } from "react";
import { api } from "../../api/tauri";
import type { BuildCopyState } from "../../app/hooks/useBuildCopy";
import { useI18n } from "../../i18n";
import { formatBytes } from "../../utils/format";
import { ForgeButton, ForgeConfirmDialog } from "../ForgeUI";
import { SurfaceRow, SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";

export interface BuildCopySectionProps {
  buildCopy: BuildCopyState;
  /** The project asks for the copy to stay between builds. */
  isKept: boolean;
  isRunning: boolean;
  onError: (message: string) => void;
}

/** Separate folder of the project for the branches that are not open, while it is on the disk. */
export const BuildCopySection: React.FC<BuildCopySectionProps> = ({
  buildCopy,
  isKept,
  isRunning,
  onError,
}) => {
  const { t, lang } = useI18n();
  const { copy, removeCopy } = buildCopy;
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);

  if (!copy?.exists) return null;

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
  const hint = isKept
    ? t("Fica no disco para a próxima build ser mais rápida.", "Stays on the disk so the next build is faster.")
    : isRunning
    ? t("É apagada quando a build terminar.", "It is deleted when the build ends.")
    : t("Sobrou de uma build anterior. Apague se não precisar de nada dentro dela.", "Left by an earlier build. Delete it if you need nothing inside.");

  return (
    <SurfaceSection title={t("Cópia para builds", "Copy for builds")} hint={hint}>
      <SurfaceRows>
        <SurfaceRow
          label={copy.path}
          hint={isRunning ? undefined : t(`Ocupa ${size}.`, `Takes ${size}.`)}
        >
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
        </SurfaceRow>
      </SurfaceRows>
      <ForgeConfirmDialog
        open={confirming}
        title={t("Apagar a cópia para builds?", "Delete the copy for builds?")}
        message={t(
          `Libera ${size}. A sua pasta e as builds prontas continuam. Só se perde o que alguém mudou dentro da cópia e não commitou.`,
          `Frees ${size}. Your folder and the finished builds stay. Only what someone changed inside the copy and did not commit is lost.`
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

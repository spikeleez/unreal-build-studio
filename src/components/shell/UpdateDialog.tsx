import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import type { AppUpdaterSnapshot } from "../../types/models";
import { ForgeButton, ForgeModal } from "../ForgeUI";

export interface UpdateDialogProps {
  open: boolean;
  snapshot: AppUpdaterSnapshot | null;
  isRunning: boolean;
  onClose: () => void;
  onError: (message: string) => void;
}

export const UpdateDialog: React.FC<UpdateDialogProps> = ({
  open,
  snapshot,
  isRunning,
  onClose,
  onError,
}) => {
  const { t } = useI18n();
  const [requested, setRequested] = useState(false);

  useEffect(() => {
    if (!open) setRequested(false);
  }, [open]);

  if (!snapshot) return null;

  const version = snapshot.availableVersion ?? "";
  const isDownloading = snapshot.phase === "downloading";
  const isInstalling = snapshot.phase === "installing";
  const isWorking = requested || isDownloading || isInstalling;
  const percent = isInstalling ? 100 : snapshot.progressPercent;
  const title = t(`Atualizar para ${version}`, `Update to ${version}`);

  const update = async () => {
    setRequested(true);
    try {
      if (snapshot.phase === "ready") await api.installPendingUpdate(true);
      else await api.checkAppUpdates(true, true);
    } catch (e) {
      onError(String(e));
      setRequested(false);
    }
  };

  const describe = (): string => {
    if (isInstalling) return t("Instalando. O app reinicia sozinho.", "Installing. The app restarts by itself.");
    if (isDownloading) return t(`Baixando, ${percent}%`, `Downloading, ${percent}%`);
    if (isRunning) {
      return t(
        "O app precisa reiniciar. Espere a build terminar.",
        "The app has to restart. Wait for the build to finish."
      );
    }
    return t(
      "O app reinicia sozinho e mostra o que mudou.",
      "The app restarts by itself and shows what changed."
    );
  };

  return (
    <ForgeModal
      open={open}
      onClose={onClose}
      dismissible={!isInstalling}
      label={title}
      maxWidth="max-w-[420px]"
      footer={
        <>
          <ForgeButton variant="ghost" disabled={isInstalling} onClick={onClose}>
            {isDownloading ? t("Fechar", "Close") : t("Depois", "Later")}
          </ForgeButton>
          <ForgeButton
            variant="primary"
            disabled={isWorking || isRunning}
            onClick={() => void update()}
          >
            {isWorking && <Loader2 className="w-[14px] h-[14px] animate-spin" />}
            {t("Atualizar", "Update")}
          </ForgeButton>
        </>
      }
    >
      <h2 className="m-0 text-[16px] leading-[21px] font-bold text-[var(--label-primary)]">
        {title}
      </h2>
      <p className="m-0 text-[13px] leading-[19px] text-[var(--label-secondary)]">{describe()}</p>
      {(isDownloading || isInstalling) && (
        <div
          role="progressbar"
          aria-label={title}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-[4px] w-full rounded-full bg-[var(--fill-primary)] overflow-hidden"
        >
          <div
            className="h-full rounded-full forge-progress-gradient transition-[width] duration-200"
            style={{ width: `${Math.max(4, percent)}%` }}
          />
        </div>
      )}
    </ForgeModal>
  );
};

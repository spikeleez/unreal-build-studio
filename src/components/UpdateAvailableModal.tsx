import React, { useEffect, useState } from "react";
import { ArrowDown, Loader2, Sparkles } from "lucide-react";
import { api } from "../api/tauri";
import { useI18n } from "../i18n";
import type { AppUpdaterSnapshot } from "../types/models";
import { ForgeButton, ForgeModal, ForgeStatusBadge } from "./ForgeUI";

export interface UpdateAvailableModalProps {
  open: boolean;
  snapshot: AppUpdaterSnapshot | null;
  isRunning: boolean;
  onClose: () => void;
  onError: (msg: string) => void;
}

export const UpdateAvailableModal: React.FC<UpdateAvailableModalProps> = ({
  open,
  snapshot,
  isRunning,
  onClose,
  onError,
}) => {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) setBusy(false);
  }, [open]);

  if (!snapshot) return null;

  const versionTag = snapshot.availableVersion || "";
  const isReady = snapshot.phase === "ready";
  const isDownloading = snapshot.phase === "downloading";
  const isInstalling = snapshot.phase === "installing";
  const inProgress = busy || isDownloading || isInstalling;

  const handleUpdateNow = async () => {
    if (inProgress || isRunning) return;
    setBusy(true);
    try {
      if (isReady) {
        await api.installPendingUpdate(true);
      } else {
        await api.checkAppUpdates(true, true);
      }
    } catch (err) {
      onError(String(err));
      setBusy(false);
    }
  };

  return (
    <ForgeModal
      open={open}
      onClose={() => {
        if (!isInstalling) onClose();
      }}
      maxWidth="max-w-[490px]"
    >
      <div className="flex flex-col gap-[16px]">
        <div className="flex items-start gap-[12px]">
          <div className="w-[40px] h-[40px] rounded-[12px] bg-[#10b981]/15 border border-[#10b981]/40 text-[#22c55e] flex items-center justify-center shrink-0">
            {inProgress ? (
              <Loader2 className="w-[19px] h-[19px] animate-spin" />
            ) : (
              <ArrowDown className="w-[19px] h-[19px] stroke-[2.4]" />
            )}
          </div>

          <div className="flex flex-col gap-[5px] min-w-0 flex-1">
            <div className="flex items-center gap-[7px] flex-wrap">
              <h3 className="text-[15.5px] leading-[20px] font-bold text-[var(--label-primary)] m-0">
                {t("Nova atualização disponível", "New update available")}
              </h3>
              {versionTag && <ForgeStatusBadge tone="green">{versionTag}</ForgeStatusBadge>}
              {snapshot.isHotfix && (
                <ForgeStatusBadge tone="cyan">Hotfix</ForgeStatusBadge>
              )}
            </div>
            <p className="text-[12.5px] leading-[18px] text-[var(--label-secondary)] m-0">
              {isInstalling
                ? t(
                    `Instalando ${versionTag} e reiniciando o aplicativo…`,
                    `Installing ${versionTag} and restarting the app…`
                  )
                : isDownloading
                ? t(
                    `Baixando ${versionTag} (${snapshot.progressPercent}%)… O aplicativo será reiniciado automaticamente ao concluir.`,
                    `Downloading ${versionTag} (${snapshot.progressPercent}%)… The app will restart automatically once finished.`
                  )
                : isReady
                ? t(
                    `A atualização ${versionTag} já foi baixada e verificada. Ao aceitar, o aplicativo reinicia e abre automaticamente com as novidades.`,
                    `Update ${versionTag} is downloaded and verified. Accepting will restart the app and open the release notes automatically.`
                  )
                : t(
                    `Uma nova versão (${versionTag}) está pronta para baixar e instalar. Ao atualizar, o app reinicia e mostra as novidades automaticamente.`,
                    `A new version (${versionTag}) is ready to download and install. Updating restarts the app and opens the release notes automatically.`
                  )}
            </p>
          </div>
        </div>

        {(isDownloading || isInstalling) && (
          <div className="flex flex-col gap-[6px]">
            <div className="h-[6px] w-full rounded-full bg-[var(--fill-tertiary)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#22c55e] transition-[width] duration-200 ease-out"
                style={{ width: `${Math.max(6, isInstalling ? 100 : snapshot.progressPercent)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--label-secondary)]">
              <span>
                {isInstalling
                  ? t("Aplicando instalador…", "Applying installer…")
                  : t("Baixando atualização assinada…", "Downloading signed update…")}
              </span>
              <span className="font-semibold text-[#22c55e]">
                {isInstalling ? "100%" : `${snapshot.progressPercent}%`}
              </span>
            </div>
          </div>
        )}

        {isRunning && !isInstalling && (
          <div className="rounded-[10px] border border-[var(--yellow)]/35 bg-[var(--tint-yellow)] px-[11px] py-[8px] text-[11.5px] text-[var(--label-primary)]">
            {t(
              "Há uma build em andamento. Aguarde concluir antes de reiniciar para atualizar.",
              "A build is currently running. Wait for it to finish before restarting to update."
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-[10px] flex-wrap pt-[6px] border-t border-[var(--divider)]">
          <span className="inline-flex items-center gap-[5px] text-[11px] text-[var(--label-tertiary)]">
            <Sparkles className="w-[12px] h-[12px] text-[#22c55e]" />
            {t("Patch notes abrem ao reiniciar", "Release notes open on restart")}
          </span>
          <div className="flex items-center gap-[8px]">
            <ForgeButton
              variant="secondary"
              disabled={isInstalling}
              onClick={onClose}
            >
              {t("Deixar para depois", "Later")}
            </ForgeButton>
            <button
              type="button"
              disabled={inProgress || isRunning}
              onClick={() => void handleUpdateNow()}
              className="h-[34px] px-[14px] rounded-[9px] text-[12.5px] font-semibold text-white bg-[#16a34a] hover:bg-[#15803d] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-[6px] cursor-pointer transition-colors shadow-[0_2px_10px_rgba(22,163,74,0.3)]"
            >
              {inProgress ? (
                <Loader2 className="w-[14px] h-[14px] animate-spin" />
              ) : (
                <ArrowDown className="w-[14px] h-[14px] stroke-[2.4]" />
              )}
              {isInstalling
                ? t("Atualizando…", "Updating…")
                : isDownloading
                ? t("Baixando…", "Downloading…")
                : t("Atualizar agora", "Update now")}
            </button>
          </div>
        </div>
      </div>
    </ForgeModal>
  );
};

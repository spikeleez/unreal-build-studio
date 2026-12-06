import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../../api/tauri";
import { ForgeButton } from "../../components/ForgeUI";
import { MODAL_SPRING, PREMIUM_EASE } from "../../components/MotionPrimitives";
import { useWorkspace } from "../AppControllerContext";
import { shouldShowUpdateBanner } from "../hooks/useAppUpdates";

export const AppNotificationStack: React.FC = () => {
  const {
    dismissUpdate,
    dismissedUpdateVersion,
    isRunning,
    openSettings,
    settings,
    showToast,
    t,
    toast,
    updaterSnapshot,
  } = useWorkspace();
  const showUpdateBanner = shouldShowUpdateBanner(updaterSnapshot, settings, dismissedUpdateVersion);

  return (
    <AnimatePresence>
      {(toast || showUpdateBanner) && (
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.97 }}
          transition={MODAL_SPRING}
          className="fixed bottom-[88px] right-[28px] z-50 flex flex-col items-end gap-[8px] max-w-[380px]"
        >
          {showUpdateBanner && (
            <div
              className="w-full rounded-[12px] border border-[var(--glass-border)] bg-[var(--glass-bg)] p-[14px] shadow-[var(--shadow-popover)] flex flex-col gap-[10px]"
              style={{ backdropFilter: "blur(20px)" }}
            >
              <div className="flex items-start justify-between gap-[10px]">
                <div className="flex flex-col gap-[3px] min-w-0">
                  <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-primary)]">
                    {updaterSnapshot.phase === "ready"
                      ? t(
                          `Atualização ${updaterSnapshot.availableVersion || ""} pronta`,
                          `Update ${updaterSnapshot.availableVersion || ""} ready`
                        )
                      : t(
                          `Nova versão ${updaterSnapshot.availableVersion || ""} disponível`,
                          `New version ${updaterSnapshot.availableVersion || ""} available`
                        )}
                  </span>
                  <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
                    {updaterSnapshot.phase === "ready"
                      ? isRunning
                        ? t(
                            "Aguardando tarefa ativa concluir para reiniciar.",
                            "Waiting for active task to finish before restarting."
                          )
                        : settings.autoInstallOnExit !== false
                        ? t(
                            "Será instalada ao fechar o app, ou reinicie agora.",
                            "Will install automatically on exit, or restart now."
                          )
                        : t(
                            "Clique para reiniciar e aplicar a atualização.",
                            "Click to restart and apply the update."
                          )
                      : t(
                          "Clique para baixar e atualizar o aplicativo.",
                          "Click to download and update the application."
                        )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    dismissUpdate(updaterSnapshot.availableVersion || "__dismissed__")
                  }
                  className="text-[12px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] px-[4px] cursor-pointer"
                  title={t("Ocultar aviso", "Dismiss")}
                >
                  ×
                </button>
              </div>
              <div className="flex items-center justify-end gap-[8px]">
                <ForgeButton
                  size="sm"
                  onClick={() => openSettings("updates")}
                >
                  {t("Detalhes", "Details")}
                </ForgeButton>
                <ForgeButton
                  size="sm"
                  variant="primary"
                  disabled={updaterSnapshot.phase === "ready" && isRunning}
                  onClick={() => {
                    if (updaterSnapshot.phase === "ready") {
                      void api
                        .installPendingUpdate(true)
                        .catch((err) => showToast(String(err)));
                    } else {
                      void api
                        .checkAppUpdates(true, !isRunning)
                        .catch((err) => showToast(String(err)));
                    }
                  }}
                >
                  {updaterSnapshot.phase === "ready"
                    ? t("Reiniciar e atualizar", "Restart & update")
                    : t("Baixar agora", "Download now")}
                </ForgeButton>
              </div>
            </div>
          )}

          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.16, ease: PREMIUM_EASE }}
              className="rounded-[10px] border border-[var(--glass-border)] bg-[var(--glass-bg)] px-[16px] py-[10px] text-[12px] text-[var(--label-primary)] shadow-[var(--shadow-popover)]"
            >
              {toast}
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

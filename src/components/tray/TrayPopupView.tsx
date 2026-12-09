import React, { useEffect, useState } from "react";
import { motion, MotionConfig } from "motion/react";
import { AppWindow, Download, History, LogOut, Pin, PinOff, Settings } from "lucide-react";
import { api } from "../../api/tauri";
import { I18nProvider, tx } from "../../i18n";
import type { AppLanguage, AppUpdaterSnapshot, BuildStatus } from "../../types/models";
import { PREMIUM_EASE } from "../MotionPrimitives";
import windowIconUrl from "../../assets/window-icon.png";
import type { TrayCommandAction, TrayConfirmAction, TrayRunAction } from "./trayActions";
import { requiresConfirmation } from "./trayActions";
import { TrayConfirmPanel, TrayFailureBanner, TrayIdleActions, TrayRunningPanel } from "./TrayPanels";
import { TrayDivider, TrayIconButton, TrayMenuRow } from "./TrayPrimitives";
import { TrayProfilePicker } from "./TrayProfilePicker";
import { TrayStatusBadge, type TrayStatus } from "./TrayStatusBadge";
import { useTrayPopupModel } from "./useTrayPopupModel";
import { useWindowHeightReporter } from "./useWindowHeightReporter";

export const TRAY_CARD_WIDTH = 300;
const TRAY_WINDOW_PADDING = 8;
const PENDING_ACTION_TIMEOUT_MS = 4000;

type Translate = (pt: string, en: string) => string;

function describeLatestBuild(number: number | null, status: BuildStatus | null, t: Translate): string | null {
  if (!number) return null;
  if (status === "success") return t(`#${number} concluída`, `#${number} succeeded`);
  if (status === "failed") return t(`#${number} falhou`, `#${number} failed`);
  return t(`#${number} cancelada`, `#${number} cancelled`);
}

function describeUpdate(updater: AppUpdaterSnapshot | null, isRunning: boolean, t: Translate): string | null {
  if (!updater) return null;
  const version = updater.availableVersion || "";
  if (updater.phase === "ready") {
    return isRunning
      ? t(`${version} pronta · após a execução`, `${version} ready · after the run`)
      : t(`Reiniciar e atualizar para ${version}`, `Restart and update to ${version}`);
  }
  if (updater.phase === "downloading") {
    return t(`Baixando ${version} (${updater.progressPercent}%)`, `Downloading ${version} (${updater.progressPercent}%)`);
  }
  if (updater.phase === "available") {
    return t(`Nova versão ${version}`, `New version ${version}`);
  }
  return null;
}

export const TrayPopupView: React.FC = () => {
  const { snapshot, updater, pinned, visible, openToken, liveElapsed, togglePinned } = useTrayPopupModel();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<TrayConfirmAction | null>(null);
  const [pendingAction, setPendingAction] = useState<TrayRunAction | null>(null);
  const reportHeightRef = useWindowHeightReporter((height) => void api.resizeTrayPopup(height), {
    padding: TRAY_WINDOW_PADDING * 2,
    minHeight: 120,
  });

  const lang: AppLanguage = snapshot?.language || "pt-BR";
  const t: Translate = (pt, en) => tx(lang, pt, en);
  const isRunning = Boolean(snapshot?.isRunning);
  const profile = snapshot?.activeProfile ?? null;
  const status: TrayStatus = isRunning ? "running" : snapshot?.lastError ? "failed" : "ready";

  useEffect(() => {
    setProfileMenuOpen(false);
    setConfirmAction(null);
  }, [openToken]);

  useEffect(() => {
    setPendingAction(null);
    setConfirmAction((current) => (current === "cancel" && !isRunning ? null : current));
  }, [isRunning]);

  useEffect(() => {
    if (!pendingAction) return;
    const timer = window.setTimeout(() => setPendingAction(null), PENDING_ACTION_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [pendingAction]);

  const dispatch = (action: TrayCommandAction, profileId: string | null = profile?.id ?? null) => {
    void api.triggerTrayCommand(action, profileId);
  };

  const requestAction = (action: TrayRunAction | "cancel") => {
    setProfileMenuOpen(false);
    if (requiresConfirmation(action)) {
      setConfirmAction(action);
      return;
    }
    setPendingAction(action);
    dispatch(action);
  };

  const confirmPendingAction = () => {
    if (!confirmAction) return;
    if (confirmAction !== "cancel") {
      setPendingAction(confirmAction);
    }
    dispatch(confirmAction, confirmAction === "cancel" ? null : profile?.id ?? null);
    setConfirmAction(null);
  };

  const selectProfile = (profileId: string) => {
    setProfileMenuOpen(false);
    if (profileId !== profile?.id) {
      dispatch("switch_profile", profileId);
    }
  };

  const quit = () => {
    if (isRunning) {
      void api.openPromptWindow("confirm-exit-active", profile?.id ?? null);
    } else {
      void api.exitApplication(false);
    }
  };

  const updateLabel = describeUpdate(updater, isRunning, t);
  const openUpdate = () => {
    if (updater?.phase === "ready" && !isRunning) {
      void api.installPendingUpdate(true);
    } else {
      void api.showMainWindow("settings:updates");
    }
  };

  return (
    <I18nProvider language={lang}>
      <MotionConfig reducedMotion="user">
        <div className="select-none bg-transparent" style={{ padding: TRAY_WINDOW_PADDING }}>
          <motion.div
            key={openToken}
            ref={reportHeightRef}
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={visible ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: visible ? 0.18 : 0, ease: PREMIUM_EASE }}
            style={{ width: TRAY_CARD_WIDTH }}
            className="forge-ambient-tray border border-[var(--divider)] rounded-[12px] shadow-[0_10px_26px_rgba(0,0,0,0.32)] overflow-hidden flex flex-col"
          >
            <div className="h-[36px] px-[10px] flex items-center gap-[8px]">
              <img src={windowIconUrl} alt="" className="w-[14px] h-[14px] object-contain shrink-0" draggable={false} />
              <span className="flex-1 min-w-0 text-[12px] leading-[15px] font-semibold text-[var(--label-primary)] truncate">
                Unreal Build Studio
              </span>
              <TrayStatusBadge status={status} />
              <TrayIconButton
                label={pinned ? t("Desafixar bandeja", "Unpin tray") : t("Manter bandeja aberta", "Keep tray open")}
                active={pinned}
                onClick={togglePinned}
              >
                {pinned ? <PinOff className="w-[12px] h-[12px]" /> : <Pin className="w-[12px] h-[12px]" />}
              </TrayIconButton>
            </div>

            <div className="px-[10px] pb-[10px] flex flex-col gap-[8px]">
              <TrayProfilePicker
                activeProfile={profile}
                profiles={snapshot?.profiles ?? []}
                open={profileMenuOpen}
                locked={isRunning || confirmAction !== null}
                onToggle={() => setProfileMenuOpen((v) => !v)}
                onSelect={selectProfile}
              />

              {confirmAction ? (
                <TrayConfirmPanel
                  action={confirmAction}
                  snapshot={snapshot}
                  onCancel={() => setConfirmAction(null)}
                  onConfirm={confirmPendingAction}
                />
              ) : isRunning && snapshot ? (
                <TrayRunningPanel
                  snapshot={snapshot}
                  elapsedSecs={liveElapsed}
                  onViewLog={() => void api.showMainWindow("run")}
                  onCancel={() => requestAction("cancel")}
                />
              ) : (
                <>
                  {snapshot?.lastError && (
                    <TrayFailureBanner snapshot={snapshot} onViewLog={() => void api.showMainWindow("run")} />
                  )}
                  <TrayIdleActions snapshot={snapshot} pendingAction={pendingAction} onAction={requestAction} />
                </>
              )}
            </div>

            <TrayDivider />

            <div className="p-[4px] flex flex-col">
              <TrayMenuRow
                icon={<History className="w-[13px] h-[13px]" />}
                label={t("Histórico", "History")}
                rightText={describeLatestBuild(snapshot?.latestBuildNumber ?? null, snapshot?.latestBuildStatus ?? null, t)}
                onClick={() => void api.showMainWindow("history")}
              />
              <TrayMenuRow
                icon={<AppWindow className="w-[13px] h-[13px]" />}
                label={t("Abrir aplicativo", "Open app")}
                onClick={() => void api.showMainWindow(null)}
              />
              <TrayMenuRow
                icon={<Settings className="w-[13px] h-[13px]" />}
                label={t("Configurações", "Settings")}
                onClick={() => void api.showMainWindow("settings")}
              />
              {updateLabel && (
                <TrayMenuRow
                  icon={<Download className="w-[13px] h-[13px]" />}
                  tone="success"
                  label={updateLabel}
                  onClick={openUpdate}
                />
              )}
              <TrayMenuRow
                icon={<LogOut className="w-[13px] h-[13px]" />}
                label={t("Sair", "Quit")}
                onClick={quit}
              />
            </div>
          </motion.div>
        </div>
      </MotionConfig>
    </I18nProvider>
  );
};

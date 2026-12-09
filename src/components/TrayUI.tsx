import React, { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { MODAL_SPRING, PREMIUM_EASE } from "./MotionPrimitives";
import { Check, X } from "lucide-react";
import { api } from "../api/tauri";
import { I18nProvider, tx, useI18n } from "../i18n";
import type {
  AppLanguage,
  CloseBehavior,
  TrayNotificationPayload,
  TraySnapshot,
} from "../types/models";
import windowIconUrl from "../assets/window-icon.png";
import {
  applyRootAppearance,
  formatDurationClock,
  shortStageLabel,
} from "./tray/trayFormatting";
import { useWindowHeightReporter } from "./tray/useWindowHeightReporter";

export const TrayRadioOption: React.FC<{
  selected: boolean;
  label: string;
  description: string;
  onSelect: () => void;
}> = ({ selected, label, description, onSelect }) => (
  <button
    type="button"
    onClick={onSelect}
    className="w-full text-left flex flex-col gap-[4px] cursor-pointer group focus:outline-none"
  >
    <div className="flex items-center gap-[10px]">
      <span
        className={`w-[18px] h-[18px] rounded-full shrink-0 flex items-center justify-center transition-all border ${
          selected
            ? "forge-btn-primary border-transparent"
            : "bg-[var(--surface-input)] border-[var(--border-control)] group-hover:border-[var(--label-secondary)]"
        }`}
      >
        {selected && (
          <span className="w-[7px] h-[7px] rounded-full bg-current" />
        )}
      </span>
      <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
        {label}
      </span>
    </div>
    <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] pl-[28px] m-0">
      {description}
    </p>
  </button>
);

export const TrayCheckboxOption: React.FC<{
  checked: boolean;
  label: string;
  onToggle: () => void;
}> = ({ checked, label, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="inline-flex items-center gap-[10px] py-[4px] cursor-pointer group text-left focus:outline-none"
  >
    <span
      className={`w-[18px] h-[18px] rounded-[6px] shrink-0 flex items-center justify-center border transition-all ${
        checked
          ? "forge-btn-primary border-transparent"
          : "bg-[var(--surface-input)] border-[var(--border-control)] group-hover:border-[var(--label-secondary)]"
      }`}
    >
      {checked && <Check className="w-[12px] h-[12px] stroke-[2.8]" />}
    </span>
    <span className="text-[13px] leading-[16px] text-[var(--label-primary)]">
      {label}
    </span>
  </button>
);

const DialogWindowHeader: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between px-[26px] pt-[20px] pb-[10px] shrink-0">
      <div className="flex items-center gap-[8px]">
        <img
          src={windowIconUrl}
          alt=""
          className="w-[16px] h-[16px] object-contain"
          draggable={false}
        />
        <span className="text-[11px] leading-[14px] font-medium tracking-[0.04em] uppercase text-[var(--label-secondary)]">
          UNREAL BUILD STUDIO
        </span>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("Fechar diálogo", "Close dialog")}
        className="w-[28px] h-[28px] -mr-[6px] rounded-[8px] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors"
      >
        <X className="w-[14px] h-[14px]" />
      </button>
    </div>
  );
};

export const CloseAppDialogCard: React.FC<{
  initialChoice?: Exclude<CloseBehavior, "ask">;
  onCancel: () => void;
  onConfirm: (choice: "tray" | "exit", rememberChoice: boolean) => void;
}> = ({ initialChoice = "tray", onCancel, onConfirm }) => {
  const { t } = useI18n();
  const [choice, setChoice] = useState<"tray" | "exit">(initialChoice);
  const [remember, setRemember] = useState(false);

  return (
    <div className="w-full max-w-[576px] forge-ambient-window border border-[var(--divider)] rounded-[16px] shadow-[var(--shadow-popover)] overflow-hidden flex flex-col">
      <DialogWindowHeader onClose={onCancel} />
      <div className="px-[26px] pb-[20px] flex flex-col gap-[14px]">
        <div className="flex flex-col gap-[4px]">
          <h2 className="text-[20px] leading-[24px] font-bold text-[var(--label-primary)] m-0">
            {t(
              "O que fazer ao fechar a janela?",
              "What should happen when closing the window?"
            )}
          </h2>
          <p className="text-[13px] leading-[18px] text-[var(--label-secondary)] m-0">
            {t(
              "Você pode manter o Unreal Build Studio disponível na bandeja do Windows ou encerrar o aplicativo.",
              "You can keep Unreal Build Studio running in the Windows system tray or quit the application."
            )}
          </p>
        </div>

        <div className="bg-[var(--fill-primary)] border border-[var(--divider)] rounded-[12px] p-[18px] flex flex-col gap-[14px]">
          <TrayRadioOption
            selected={choice === "tray"}
            label={t("Minimizar para a bandeja", "Minimize to tray")}
            description={t(
              "O app continua aberto em segundo plano. Builds e envios em andamento não são interrompidos.",
              "The app keeps running in the background. Active builds and uploads are not interrupted."
            )}
            onSelect={() => setChoice("tray")}
          />
          <div className="h-px bg-[var(--divider)]" />
          <TrayRadioOption
            selected={choice === "exit"}
            label={t("Encerrar o aplicativo", "Quit application")}
            description={t(
              "Fecha o app completamente e remove o ícone da bandeja.",
              "Closes the app completely and removes the system tray icon."
            )}
            onSelect={() => setChoice("exit")}
          />
        </div>

        <TrayCheckboxOption
          checked={remember}
          label={t("Usar sempre esta escolha", "Always use this choice")}
          onToggle={() => setRemember((v) => !v)}
        />

        <p className="text-[11px] leading-[15px] text-[var(--label-secondary)] m-0">
          {t(
            "Você pode alterar isso depois em Configurações → Bandeja do Windows.",
            "You can change this later in Settings → Windows Tray."
          )}
        </p>
      </div>

      <div className="px-[26px] pb-[24px] flex items-center gap-[12px]">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 h-[40px] rounded-[12px] bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)] border border-[var(--border-control)] text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] cursor-pointer transition-all"
        >
          {t("Cancelar", "Cancel")}
        </button>
        <button
          type="button"
          onClick={() => onConfirm(choice, remember)}
          className="flex-1 h-[40px] rounded-[12px] forge-btn-primary hover:brightness-105 active:brightness-95 text-[13px] leading-[16px] font-semibold cursor-pointer transition-all"
        >
          {t("Continuar", "Continue")}
        </button>
      </div>
    </div>
  );
};

export const CloseAppModal: React.FC<{
  open: boolean;
  onCancel: () => void;
  onConfirm: (choice: "tray" | "exit", rememberChoice: boolean) => void;
}> = ({ open, onCancel, onConfirm }) => (
  <AnimatePresence>
    {open && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18, ease: PREMIUM_EASE }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-[24px]"
        style={{ backdropFilter: "blur(6px)" }}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onCancel();
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 6 }}
          transition={MODAL_SPRING}
          className="w-full max-w-[576px] max-h-[calc(100vh-48px)] overflow-y-auto overscroll-contain"
        >
          <CloseAppDialogCard onCancel={onCancel} onConfirm={onConfirm} />
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);

export const ActiveTaskExitCard: React.FC<{
  mode: "exit" | "cancel";
  snapshot: TraySnapshot | null;
  elapsedSecs: number;
  onKeepRunning: () => void;
  onInterrupt: () => void;
}> = ({ mode, snapshot, elapsedSecs, onKeepRunning, onInterrupt }) => {
  const { t, lang } = useI18n();
  const profileName =
    snapshot?.activeProfile?.name || t("Perfil ativo", "Active profile");
  const buildNum = snapshot?.activeProfile?.buildNumber ?? 1;
  const percent = Math.max(0, Math.min(100, Math.round(snapshot?.percent ?? 0)));
  const stage =
    snapshot?.stage || t("Execução em andamento", "Execution in progress");
  const steamDone = snapshot?.steamStageDone;
  const isCancelOnly = mode === "cancel";
  const steamNote =
    snapshot?.activeRunMode === "steam_only"
      ? t("Publicação na Steam em andamento.", "Steam publish in progress.")
      : steamDone
      ? t("Envio para a Steam em andamento.", "Uploading to Steam.")
      : t(
          "A publicação na Steam ainda não começou.",
          "Steam publish has not started yet."
        );

  return (
    <div className="w-full max-w-[576px] forge-ambient-window border border-[var(--divider)] rounded-[16px] shadow-[var(--shadow-popover)] overflow-hidden flex flex-col">
      <DialogWindowHeader onClose={onKeepRunning} />
      <div className="px-[26px] pb-[20px] flex flex-col gap-[14px]">
        <div className="flex flex-col gap-[4px]">
          <h2 className="text-[20px] leading-[24px] font-bold text-[var(--label-primary)] m-0">
            {isCancelOnly
              ? t(
                  "Cancelar execução em andamento?",
                  "Cancel running execution?"
                )
              : t("Há uma build em andamento", "A build is currently running")}
          </h2>
          <p className="text-[13px] leading-[18px] text-[var(--label-secondary)] m-0">
            {isCancelOnly
              ? t(
                  "Cancelar agora interrompe a etapa atual com segurança, mantendo o Unreal Build Studio aberto na bandeja.",
                  "Cancelling now safely stops the current step while keeping Unreal Build Studio open in the tray."
                )
              : t(
                  "Sair agora interrompe a execução. O resultado parcial não será tratado como uma build concluída.",
                  "Exiting now interrupts the run. Partial output will not be treated as a completed build."
                )}
          </p>
        </div>

        <div className="bg-[var(--fill-primary)] border border-[var(--divider)] rounded-[12px] p-[18px] flex flex-col gap-[10px]">
          <div className="bg-[var(--tint-yellow)] text-[var(--yellow)] border border-[var(--yellow)]/20 rounded-[8px] px-[10px] py-[5px] inline-flex items-center w-fit text-[12px] leading-[15px] font-semibold">
            {shortStageLabel(stage, lang) === "build"
              ? t(
                  `Build em execução · ${percent}%`,
                  `Build running · ${percent}%`
                )
              : `${stage} · ${percent}%`}
          </div>
          <p className="text-[16px] leading-[20px] font-bold text-[var(--label-primary)] m-0">
            {profileName} · #{buildNum}
          </p>
          <div className="text-[12px] leading-[17px] text-[var(--label-secondary)] flex flex-col gap-[2px]">
            <span>
              {stage} · {formatDurationClock(elapsedSecs)}{" "}
              {t("decorridos", "elapsed")}
            </span>
            <span>{steamNote}</span>
          </div>
        </div>

        <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
          {isCancelOnly
            ? t(
                "Se preferir aguardar a conclusão, você será avisado ao término.",
                "If you prefer to wait for completion, you will be notified when it finishes."
              )
            : t(
                "Para manter a tarefa rodando, continue na bandeja.",
                "To keep the task running, continue in the tray."
              )}
        </p>
      </div>

      <div className="px-[26px] pb-[24px] flex items-center gap-[12px]">
        <button
          type="button"
          onClick={onInterrupt}
          className="flex-1 h-[40px] rounded-[12px] bg-[#ff4245] hover:brightness-105 active:brightness-95 text-[13px] leading-[16px] font-semibold text-white cursor-pointer transition-all"
        >
          {isCancelOnly
            ? t("Cancelar execução", "Cancel execution")
            : t("Interromper e sair", "Stop and quit")}
        </button>
        <button
          type="button"
          onClick={onKeepRunning}
          className="flex-1 h-[40px] rounded-[12px] forge-btn-primary hover:brightness-105 active:brightness-95 text-[13px] leading-[16px] font-semibold cursor-pointer transition-all"
        >
          {t("Continuar na bandeja", "Continue in tray")}
        </button>
      </div>
    </div>
  );
};

export const ActiveTaskExitModal: React.FC<{
  open: boolean;
  snapshot: TraySnapshot | null;
  elapsedSecs: number;
  onKeepRunning: () => void;
  onInterruptAndExit: () => void;
}> = ({ open, snapshot, elapsedSecs, onKeepRunning, onInterruptAndExit }) => (
  <AnimatePresence>
    {open && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18, ease: PREMIUM_EASE }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-[24px]"
        style={{ backdropFilter: "blur(6px)" }}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onKeepRunning();
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 6 }}
          transition={MODAL_SPRING}
          className="w-full max-w-[576px] max-h-[calc(100vh-48px)] overflow-y-auto overscroll-contain"
        >
          <ActiveTaskExitCard
            mode="exit"
            snapshot={snapshot}
            elapsedSecs={elapsedSecs}
            onKeepRunning={onKeepRunning}
            onInterrupt={onInterruptAndExit}
          />
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);

export const TrayNotificationView: React.FC = () => {
  const [payload, setPayload] = useState<TrayNotificationPayload | null>(null);
  const [hovered, setHovered] = useState(false);
  const reportHeightRef = useWindowHeightReporter(
    (height) => void api.resizeNotifyWindow(height),
    { padding: 24, minHeight: 140 }
  );

  useEffect(() => {
    api.getTrayNotification().then((p) => {
      if (p) {
        setPayload(p);
        applyRootAppearance(p.theme, p.accentColor);
      }
    });
    const unsubPromise = listen<TrayNotificationPayload>(
      "tray-notification-updated",
      (ev) => {
        setPayload(ev.payload);
        applyRootAppearance(ev.payload.theme, ev.payload.accentColor);
      }
    );
    return () => {
      void unsubPromise.then((u) => u());
    };
  }, []);

  useEffect(() => {
    if (!payload || hovered) return;
    const timer = window.setTimeout(() => {
      void api.hideTrayNotification();
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [payload, hovered]);

  const lang: AppLanguage = payload?.language || "pt-BR";
  const t = (pt: string, en: string) => tx(lang, pt, en);

  if (!payload) {
    return <div className="w-[380px] h-[200px] bg-transparent" />;
  }

  const titleColor =
    payload.kind === "success"
      ? "text-[var(--green)]"
      : payload.kind === "failed"
      ? "text-[var(--red)]"
      : "text-[var(--yellow)]";

  return (
    <I18nProvider language={lang}>
      <MotionConfig reducedMotion="user">
        <div
          className="p-[12px] w-[380px] select-none bg-transparent"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        >
          <motion.div
            ref={reportHeightRef}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={MODAL_SPRING}
            className="w-[356px] forge-ambient-tray border border-[var(--divider)] rounded-[16px] shadow-[0_14px_34px_rgba(0,0,0,0.36)] overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-[22px] pt-[18px] pb-[10px]">
              <div className="flex items-center gap-[8px]">
                <img
                  src={windowIconUrl}
                  alt=""
                  className="w-[16px] h-[16px] object-contain"
                  draggable={false}
                />
                <span className="text-[11px] leading-[14px] font-medium tracking-[0.04em] uppercase text-[var(--label-secondary)]">
                  UNREAL BUILD STUDIO
                </span>
              </div>
              <button
                type="button"
                onClick={() => void api.hideTrayNotification()}
                aria-label={t("Fechar notificação", "Close notification")}
                className="w-[26px] h-[26px] -mr-[4px] rounded-[8px] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors"
              >
                <X className="w-[14px] h-[14px]" />
              </button>
            </div>

            <div className="px-[22px] pb-[16px] flex flex-col gap-[6px]">
              <p
                className={`text-[16px] leading-[20px] font-bold m-0 ${titleColor}`}
              >
                {payload.title}
              </p>
              <p className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] m-0">
                {payload.subtitle}
              </p>
              <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
                {payload.body}
              </p>
            </div>

            <div className="px-[22px] pb-[20px]">
              <button
                type="button"
                onClick={() => {
                  void api.hideTrayNotification();
                  void api.showMainWindow(payload.screenTarget || "history");
                }}
                className="w-full h-[40px] rounded-[12px] bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)] border border-[var(--border-control)] text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] cursor-pointer transition-all"
              >
                {t("Ver resultado", "View result")}
              </button>
            </div>
          </motion.div>
        </div>
      </MotionConfig>
    </I18nProvider>
  );
};

export const TrayPromptView: React.FC = () => {
  const [prompt, setPrompt] = useState<{
    kind: string;
    profileId?: string | null;
  } | null>(null);
  const [snapshot, setSnapshot] = useState<TraySnapshot | null>(null);
  const [liveElapsed, setLiveElapsed] = useState(0);
  const reportHeightRef = useWindowHeightReporter(
    (height) => void api.resizePromptWindow(height),
    { padding: 28, minHeight: 200 }
  );

  useEffect(() => {
    api.getTraySnapshot().then((s) => {
      if (s) {
        setSnapshot(s);
        setLiveElapsed(s.elapsedSecs || 0);
        applyRootAppearance(s.theme, s.accentColor);
      }
    });
    api.getActivePrompt().then((p) => {
      if (p) setPrompt(p);
    });

    const unsubs: Array<() => void> = [];
    listen<TraySnapshot>("tray-snapshot-updated", (ev) => {
      setSnapshot(ev.payload);
      setLiveElapsed(ev.payload.elapsedSecs || 0);
      applyRootAppearance(ev.payload.theme, ev.payload.accentColor);
    }).then((u) => unsubs.push(u));

    listen<{ kind: string; profileId?: string | null }>(
      "tray-prompt-open",
      (ev) => {
        setPrompt(ev.payload);
      }
    ).then((u) => unsubs.push(u));

    return () => unsubs.forEach((u) => u());
  }, []);

  useEffect(() => {
    if (!snapshot?.isRunning) return;
    const timer = window.setInterval(() => setLiveElapsed((v) => v + 1), 1000);
    return () => window.clearInterval(timer);
  }, [snapshot?.isRunning]);

  if (!prompt) {
    return <div className="w-[604px] h-[360px] bg-transparent" />;
  }

  return (
    <I18nProvider language={snapshot?.language || "pt-BR"}>
      <MotionConfig reducedMotion="user">
        <div className="p-[14px] w-[604px] select-none bg-transparent">
          <motion.div
            ref={reportHeightRef}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={MODAL_SPRING}
          >
            {(prompt.kind === "confirm-exit-active" ||
              prompt.kind === "confirm-cancel") && (
              <ActiveTaskExitCard
                mode={prompt.kind === "confirm-cancel" ? "cancel" : "exit"}
                snapshot={snapshot}
                elapsedSecs={liveElapsed}
                onKeepRunning={() => void api.hidePromptWindow()}
                onInterrupt={() => {
                  void api.hidePromptWindow();
                  if (prompt.kind === "confirm-cancel") {
                    void api.triggerTrayCommand("cancel", null);
                  } else {
                    void api.exitApplication(true);
                  }
                }}
              />
            )}
          </motion.div>
        </div>
      </MotionConfig>
    </I18nProvider>
  );
};

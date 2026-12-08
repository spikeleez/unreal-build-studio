import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { MODAL_SPRING, PREMIUM_EASE } from "./MotionPrimitives";
import {
  AppWindow,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  FileText,
  Hammer,
  Layers,
  LogOut,
  Play,
  RefreshCw,
  Settings,
  Upload,
  X,
} from "lucide-react";
import { api } from "../api/tauri";
import { I18nProvider, tx, useI18n } from "../i18n";
import type {
  AppLanguage,
  AppUpdaterSnapshot,
  CloseBehavior,
  ProfileAccentColor,
  ThemeMode,
  TrayNotificationPayload,
  TrayProfileSummary,
  TraySnapshot,
} from "../types/models";
import { getAccentMeta, normalizeThemeMode } from "../utils/format";
import windowIconUrl from "../assets/window-icon.png";

function applyRootAppearance(theme: ThemeMode, accent: ProfileAccentColor) {
  document.documentElement.setAttribute(
    "data-theme",
    normalizeThemeMode(theme)
  );
  document.documentElement.setAttribute("data-accent", accent);
}

function formatDurationClock(totalSecs: number): string {
  const s = Math.max(0, Math.floor(totalSecs));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(
      2,
      "0"
    )}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatCurrentTimeHM(lang: AppLanguage = "pt-BR"): string {
  const now = new Date();
  return now.toLocaleTimeString(lang === "en" ? "en-US" : "pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function shortStageLabel(stage: string, lang: AppLanguage = "pt-BR"): string {
  const low = stage.toLowerCase();
  if (low.includes("git")) return "Git";
  if (low.includes("steam") || low.includes("upload")) return "Steam";
  if (
    low.includes("unreal") ||
    low.includes("build") ||
    low.includes("cook")
  ) {
    return "build";
  }
  return stage.toLowerCase() || (lang === "en" ? "run" : "execução");
}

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

export const ConfirmSteamUploadCard: React.FC<{
  mode: "upload" | "full";
  snapshot: TraySnapshot | null;
  targetProfile?: TrayProfileSummary | null;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ mode, snapshot, targetProfile, onCancel, onConfirm }) => {
  const { t } = useI18n();
  const prof = targetProfile ?? snapshot?.activeProfile ?? null;
  const profileName = prof?.name || t("Perfil ativo", "Active profile");
  const steamBranch = prof?.steamBranchLabel?.trim() || "default";
  const buildNumber =
    mode === "upload"
      ? snapshot?.latestBuildNumber ?? prof?.buildNumber ?? 1
      : prof?.buildNumber ?? 1;
  const versionLabel =
    mode === "upload"
      ? snapshot?.latestBuildVersion || prof?.versionLabel || "v1.0.0"
      : prof?.versionLabel || "v1.0.0";
  const isPublicDefault = steamBranch.toLowerCase() === "default";

  return (
    <div className="w-full max-w-[576px] forge-ambient-window border border-[var(--divider)] rounded-[16px] shadow-[var(--shadow-popover)] overflow-hidden flex flex-col">
      <DialogWindowHeader onClose={onCancel} />
      <div className="px-[26px] pb-[20px] flex flex-col gap-[14px]">
        <div className="flex flex-col gap-[4px]">
          <h2 className="text-[20px] leading-[24px] font-bold text-[var(--label-primary)] m-0">
            {mode === "full"
              ? t("Executar pipeline completa?", "Run full pipeline?")
              : t(
                  "Enviar esta build para a Steam?",
                  "Upload this build to Steam?"
                )}
          </h2>
          <p className="text-[13px] leading-[18px] text-[var(--label-secondary)] m-0">
            {mode === "full"
              ? t(
                  "Confira o perfil e o destino antes de iniciar Git → Build → Steam pela bandeja.",
                  "Review the profile and target before starting Git → Build → Steam from the tray."
                )
              : t(
                  "Confira o artefato e o destino antes de iniciar a publicação pela bandeja.",
                  "Review the artifact and target before starting the publish from the tray."
                )}
          </p>
        </div>

        <div className="bg-[var(--fill-primary)] border border-[var(--divider)] rounded-[12px] p-[18px] flex flex-col gap-[10px] text-[13px] leading-[16px]">
          <div className="flex items-start justify-between gap-[16px]">
            <span className="text-[12px] text-[var(--label-secondary)]">
              {t("Perfil", "Profile")}
            </span>
            <span className="font-semibold text-[var(--label-primary)] text-right">
              {profileName}
            </span>
          </div>
          <div className="flex items-start justify-between gap-[16px]">
            <span className="text-[12px] text-[var(--label-secondary)]">
              {mode === "full"
                ? t("Versão alvo", "Target version")
                : t("Artefato", "Artifact")}
            </span>
            <span className="font-semibold text-[var(--label-primary)] text-right">
              Build #{buildNumber} · {versionLabel}
            </span>
          </div>
          <div className="flex items-start justify-between gap-[16px]">
            <span className="text-[12px] text-[var(--label-secondary)]">
              {t("Branch Steam", "Steam branch")}
            </span>
            <span className="font-semibold text-[var(--profile-ink)] text-right">
              {steamBranch}
            </span>
          </div>
        </div>

        <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
          {mode === "full"
            ? t(
                "Sincroniza o código-fonte no Git, gera uma nova build Unreal e envia o pacote gerado à Steam.",
                "Syncs source code via Git, compiles a new Unreal build, and uploads the generated package to Steam."
              )
            : t(
                "Usa a configuração Steam e as credenciais salvas no perfil. Envia o artefato existente, sem recompilar.",
                "Uses the saved Steam configuration and profile credentials. Uploads the existing artifact without recompiling."
              )}
        </p>
        <p className="text-[11px] leading-[15px] text-[var(--yellow)] m-0">
          {isPublicDefault
            ? t(
                "Atenção: o destino desta ação é a branch default (pública) na Steam.",
                "Warning: this action targets the default (public) branch on Steam."
              )
            : t(
                `O destino desta ação é ${steamBranch}, não a branch pública.`,
                `This action targets ${steamBranch}, not the public branch.`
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
          onClick={onConfirm}
          className="flex-1 h-[40px] rounded-[12px] forge-btn-primary hover:brightness-105 active:brightness-95 text-[13px] leading-[16px] font-semibold cursor-pointer transition-all"
        >
          {mode === "full"
            ? t(
                `Executar e enviar (${steamBranch})`,
                `Run and upload (${steamBranch})`
              )
            : t(`Enviar para ${steamBranch}`, `Upload to ${steamBranch}`)}
        </button>
      </div>
    </div>
  );
};

export const TrayMenuRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  sublabel?: string | null;
  rightText?: string | null;
  rightElement?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}> = ({
  icon,
  label,
  sublabel,
  rightText,
  rightElement,
  danger,
  disabled,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`w-full min-h-[40px] flex items-center gap-[12px] px-[10px] py-[8px] rounded-[10px] text-left transition-colors ${
      disabled
        ? "opacity-40 cursor-not-allowed"
        : "cursor-pointer hover:bg-[var(--fill-hover)] active:bg-[var(--fill-primary)]"
    }`}
  >
    <span
      className={`w-[20px] h-[20px] shrink-0 flex items-center justify-center ${
        danger ? "text-[var(--red)]" : "text-[var(--label-secondary)]"
      }`}
    >
      {icon}
    </span>
    <span className="flex-1 min-w-0 flex flex-col gap-[2px]">
      <span
        className={`text-[13px] leading-[16px] font-medium truncate ${
          danger ? "text-[var(--red)]" : "text-[var(--label-primary)]"
        }`}
      >
        {label}
      </span>
      {sublabel && (
        <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] truncate">
          {sublabel}
        </span>
      )}
    </span>
    {rightText && (
      <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] shrink-0">
        {rightText}
      </span>
    )}
    {rightElement}
  </button>
);

export const TrayPopupView: React.FC = () => {
  const [snapshot, setSnapshot] = useState<TraySnapshot | null>(null);
  const [updaterSnap, setUpdaterSnap] = useState<AppUpdaterSnapshot | null>(
    null
  );
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [clockHM, setClockHM] = useState<string>(() =>
    formatCurrentTimeHM("pt-BR")
  );
  const [liveElapsed, setLiveElapsed] = useState<number>(0);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const lang: AppLanguage = snapshot?.language || "pt-BR";
  const t = (pt: string, en: string) => tx(lang, pt, en);

  useEffect(() => {
    let alive = true;
    api.getTraySnapshot().then((snap) => {
      if (!alive || !snap) return;
      setSnapshot(snap);
      setLiveElapsed(snap.elapsedSecs || 0);
      setClockHM(formatCurrentTimeHM(snap.language || "pt-BR"));
      applyRootAppearance(snap.theme, snap.accentColor);
    });
    api
      .getAppUpdaterSnapshot()
      .then((u) => {
        if (alive) setUpdaterSnap(u);
      })
      .catch(() => {});

    const unsubs: Array<() => void> = [];
    listen<AppUpdaterSnapshot>("app-updater-changed", (ev) => {
      setUpdaterSnap(ev.payload);
    }).then((u) => unsubs.push(u));
    listen<TraySnapshot>("tray-snapshot-updated", (ev) => {
      setSnapshot(ev.payload);
      setLiveElapsed(ev.payload.elapsedSecs || 0);
      setClockHM(formatCurrentTimeHM(ev.payload.language || "pt-BR"));
      applyRootAppearance(ev.payload.theme, ev.payload.accentColor);
    }).then((u) => unsubs.push(u));

    listen<void>("tray-opened", () => {
      setProfileMenuOpen(false);
      api
        .getAppUpdaterSnapshot()
        .then((u) => setUpdaterSnap(u))
        .catch(() => {});
      api.getTraySnapshot().then((snap) => {
        if (snap) {
          setSnapshot(snap);
          setLiveElapsed(snap.elapsedSecs || 0);
          setClockHM(formatCurrentTimeHM(snap.language || "pt-BR"));
          applyRootAppearance(snap.theme, snap.accentColor);
        } else {
          setClockHM(formatCurrentTimeHM(lang));
        }
      });
    }).then((u) => unsubs.push(u));

    return () => {
      alive = false;
      unsubs.forEach((u) => u());
    };
  }, []);

  useEffect(() => {
    setClockHM(formatCurrentTimeHM(lang));
    const timer = window.setInterval(() => {
      setClockHM(formatCurrentTimeHM(lang));
    }, 15000);
    return () => window.clearInterval(timer);
  }, [lang]);

  useEffect(() => {
    if (!snapshot?.isRunning) return;
    const timer = window.setInterval(() => {
      setLiveElapsed((v) => v + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [snapshot?.isRunning]);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const reportHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height + 24);
      if (h > 180) {
        void api.resizeTrayPopup(h);
      }
    };
    reportHeight();
    const ro = new ResizeObserver(() => reportHeight());
    ro.observe(el);
    return () => ro.disconnect();
  }, [snapshot, updaterSnap, profileMenuOpen]);

  const prof = snapshot?.activeProfile ?? null;
  const isRunning = Boolean(snapshot?.isRunning);
  const isFailed = Boolean(!isRunning && snapshot?.lastError);
  const hasProfile = Boolean(prof && snapshot?.canRunActions);
  const accentMeta = getAccentMeta(
    prof?.accentColor || snapshot?.accentColor || "mint"
  );
  const steamBranch = prof?.steamBranchLabel || "default";
  const latestBuildNum = snapshot?.latestBuildNumber ?? prof?.buildNumber ?? 1;
  const latestVersion =
    snapshot?.latestBuildVersion ?? prof?.versionLabel ?? "v1.0.0";
  const canSteam = Boolean(hasProfile && snapshot?.canUploadSteam);

  const badgeConfig = isRunning
    ? {
        bg: "bg-[var(--tint-cyan)] border-[var(--cyan)]/20",
        fg: "text-[var(--cyan)]",
        label: t("Em execução", "Running"),
      }
    : isFailed
    ? {
        bg: "bg-[var(--tint-red)] border-[var(--red)]/20",
        fg: "text-[var(--red)]",
        label: snapshot?.lastErrorStage
          ? t(
              `Falha (${shortStageLabel(snapshot.lastErrorStage, lang)})`,
              `Failed (${shortStageLabel(snapshot.lastErrorStage, lang)})`
            )
          : t("Falha", "Failed"),
      }
    : {
        bg: "bg-[var(--tint-green)] border-[var(--green)]/20",
        fg: "text-[var(--green)]",
        label: t("Pronto", "Ready"),
      };

  const failStage = (snapshot?.lastErrorStage || "build").toLowerCase();
  const failTrail = failStage.includes("git")
    ? t(
        "Git falhou → Build não iniciada → Steam não executada",
        "Git failed → Build skipped → Steam skipped"
      )
    : failStage.includes("steam")
    ? t(
        "Git concluído → Build gerada → Steam falhou",
        "Git done → Build created → Steam failed"
      )
    : t(
        "Git concluído → Build falhou → Steam não executada",
        "Git done → Build failed → Steam skipped"
      );

  return (
    <I18nProvider language={lang}>
      <MotionConfig reducedMotion="user">
        <div className="p-[12px] w-[380px] select-none bg-transparent">
          <motion.div
            ref={cardRef}
            initial={{ opacity: 0, y: 8, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.2, ease: PREMIUM_EASE }}
            className="w-[356px] forge-ambient-tray border border-[var(--divider)] rounded-[16px] shadow-[0_14px_34px_rgba(0,0,0,0.36)] overflow-hidden flex flex-col"
          >
            {/* Header */}
            <div className="p-[18px] pb-[10px] flex flex-col gap-[12px]">
              <div className="flex items-center justify-between gap-[10px]">
                <div className="flex items-center gap-[9px] min-w-0">
                  <img
                    src={windowIconUrl}
                    alt=""
                    className="w-[18px] h-[18px] object-contain shrink-0"
                    draggable={false}
                  />
                  <span className="text-[15px] leading-[20px] font-bold text-[var(--label-primary)] truncate">
                    Unreal Build Studio
                  </span>
                </div>

                <span
                  className={`${badgeConfig.bg} ${badgeConfig.fg} border px-[10px] py-[4px] rounded-[8px] inline-flex items-center shrink-0 text-[12px] leading-[15px] font-semibold`}
                >
                  {badgeConfig.label}
                </span>
              </div>

              <div className="rounded-[12px] border border-solid forge-card-highlighted p-[14px] flex flex-col gap-[5px]">
                <div className="flex items-center justify-between gap-[8px]">
                  <div className="flex items-center gap-[8px] min-w-0">
                    <span
                      className="w-[9px] h-[9px] rounded-full shrink-0"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${accentMeta.hex}, ${accentMeta.hexEnd})`,
                      }}
                    />
                    <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] truncate">
                      {prof
                        ? prof.name
                        : t("Nenhum perfil selecionado", "No profile selected")}
                    </span>
                  </div>
                  {prof && (
                    <span className="text-[11px] leading-[14px] font-medium text-[var(--profile-ink)] shrink-0">
                      #{prof.buildNumber}
                    </span>
                  )}
                </div>
                <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0 truncate">
                  {prof
                    ? `${prof.configuration} · ${prof.engineLabel || "UE"} · ${
                        prof.branchLabel || "HEAD"
                      }`
                    : t(
                        "Configure um projeto no painel principal",
                        "Configure a project in the main window"
                      )}
                </p>
                {prof && (
                  <p className="text-[11px] leading-[14px] text-[var(--label-secondary)] m-0 truncate">
                    Steam → {steamBranch}
                  </p>
                )}
              </div>
            </div>

            {/* Body */}
            <div className="px-[18px] py-[8px] flex flex-col gap-[8px]">
              {isRunning ? (
                <>
                  <div className="bg-[var(--fill-primary)] border border-[var(--divider)] rounded-[12px] p-[16px] flex flex-col gap-[10px]">
                    <p className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] m-0 truncate">
                      Build #{prof?.buildNumber ?? 1} ·{" "}
                      {snapshot?.stage || t("Executando", "Running")}
                    </p>

                    <div className="flex items-center justify-between gap-[8px] text-[12px] leading-[15px]">
                      <span className="text-[var(--profile-ink)] font-medium truncate">
                        {t(
                          `${Math.round(
                            snapshot?.percent ?? 0
                          )}% da etapa de ${shortStageLabel(
                            snapshot?.stage || "",
                            lang
                          )}`,
                          `${Math.round(
                            snapshot?.percent ?? 0
                          )}% · ${shortStageLabel(
                            snapshot?.stage || "",
                            lang
                          )} stage`
                        )}
                      </span>
                      <span className="text-[var(--label-secondary)] font-mono-code tabular-nums shrink-0">
                        {formatDurationClock(liveElapsed)}
                      </span>
                    </div>

                    <div className="h-[6px] w-full rounded-full bg-[var(--fill-tertiary)] overflow-hidden">
                      <div
                        className="h-full rounded-full forge-progress-gradient transition-all duration-300"
                        style={{
                          width: `${Math.max(
                            4,
                            Math.min(100, snapshot?.percent ?? 5)
                          )}%`,
                        }}
                      />
                    </div>

                    <div className="flex flex-col gap-[6px] pt-[4px]">
                      <div className="flex items-center gap-[8px] text-[12px] leading-[16px]">
                        {snapshot?.gitSyncDone ? (
                          <>
                            <Check className="w-[14px] h-[14px] text-[var(--green)] shrink-0" />
                            <span className="text-[var(--green)]">
                              {t("Git sincronizado", "Git synced")}
                            </span>
                          </>
                        ) : snapshot?.stage.toLowerCase().includes("git") ? (
                          <>
                            <RefreshCw className="w-[14px] h-[14px] text-[var(--profile-ink)] animate-spin shrink-0" />
                            <span className="text-[var(--profile-ink)]">
                              {t("Sincronizando Git", "Syncing Git")}
                            </span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-[14px] h-[14px] text-[var(--label-secondary)] shrink-0" />
                            <span className="text-[var(--label-secondary)]">
                              {t("Git aguardando", "Git pending")}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-[8px] text-[12px] leading-[16px]">
                        {snapshot?.buildStageDone ? (
                          <>
                            <Check className="w-[14px] h-[14px] text-[var(--green)] shrink-0" />
                            <span className="text-[var(--green)]">
                              {t("Build concluída", "Build completed")}
                            </span>
                          </>
                        ) : shortStageLabel(snapshot?.stage || "", lang) ===
                          "build" ? (
                          <>
                            <Hammer className="w-[14px] h-[14px] text-[var(--profile-ink)] shrink-0" />
                            <span className="text-[var(--profile-ink)]">
                              {t("Build em execução", "Build running")}
                            </span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-[14px] h-[14px] text-[var(--label-secondary)] shrink-0" />
                            <span className="text-[var(--label-secondary)]">
                              {snapshot?.activeRunMode === "steam_only" ||
                              snapshot?.activeRunMode === "git_only"
                                ? t(
                                    "Build não incluída nesta ação",
                                    "Build not included in this action"
                                  )
                                : t("Build aguardando", "Build pending")}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-[8px] text-[12px] leading-[16px]">
                        {snapshot?.steamStageDone ? (
                          <>
                            <Check className="w-[14px] h-[14px] text-[var(--green)] shrink-0" />
                            <span className="text-[var(--green)]">
                              {t("Steam publicada", "Steam published")}
                            </span>
                          </>
                        ) : shortStageLabel(snapshot?.stage || "", lang) ===
                          "Steam" ? (
                          <>
                            <Upload className="w-[14px] h-[14px] text-[var(--profile-ink)] shrink-0" />
                            <span className="text-[var(--profile-ink)]">
                              {t("Enviando para Steam", "Uploading to Steam")}
                            </span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-[14px] h-[14px] text-[var(--label-secondary)] shrink-0" />
                            <span className="text-[var(--label-secondary)]">
                              {t("Steam aguardando", "Steam pending")}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-[2px]">
                    <TrayMenuRow
                      icon={<FileText className="w-[16px] h-[16px]" />}
                      label={t("Ver log ao vivo", "View live log")}
                      onClick={() => void api.showMainWindow("run")}
                    />
                    <TrayMenuRow
                      icon={<LogOut className="w-[16px] h-[16px]" />}
                      label={t("Cancelar execução…", "Cancel execution…")}
                      danger
                      onClick={() =>
                        void api.openPromptWindow(
                          "confirm-cancel",
                          prof?.id ?? null
                        )
                      }
                    />
                  </div>
                </>
              ) : isFailed ? (
                <>
                  <div className="bg-[var(--fill-primary)] border border-[var(--divider)] rounded-[12px] p-[16px] flex flex-col gap-[8px]">
                    <p className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] m-0">
                      {t(
                        `Build #${latestBuildNum} não foi concluída`,
                        `Build #${latestBuildNum} did not complete`
                      )}
                    </p>
                    <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 line-clamp-2">
                      {snapshot?.lastError}
                    </p>
                    <p className="text-[11px] leading-[14px] text-[var(--red)] m-0">
                      {failTrail}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!hasProfile}
                    onClick={() =>
                      void api.triggerTrayCommand("build", prof?.id ?? null)
                    }
                    className="w-full h-[40px] rounded-[12px] forge-btn-primary hover:brightness-105 active:brightness-95 text-[13px] leading-[16px] font-semibold cursor-pointer transition-all disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {t("Tentar build novamente…", "Retry build…")}
                  </button>

                  <div className="flex flex-col gap-[2px]">
                    <TrayMenuRow
                      icon={<FileText className="w-[16px] h-[16px]" />}
                      label={t("Ver log da falha", "View failure log")}
                      sublabel={t(
                        "Inspecione o erro antes de repetir",
                        "Inspect the error before retrying"
                      )}
                      onClick={() => void api.showMainWindow("run")}
                    />
                    <TrayMenuRow
                      icon={<FileText className="w-[16px] h-[16px]" />}
                      label={t(
                        "Ver status e histórico",
                        "View status and history"
                      )}
                      onClick={() => void api.showMainWindow("history")}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between px-[2px]">
                    <span className="text-[11px] leading-[14px] font-semibold tracking-[0.04em] uppercase text-[var(--label-secondary)]">
                      {t("AÇÕES RÁPIDAS", "QUICK ACTIONS")}
                    </span>
                    <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
                      Git → Build → Steam
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={!hasProfile}
                    onClick={() =>
                      void api.openPromptWindow(
                        "confirm-full",
                        prof?.id ?? null
                      )
                    }
                    className="w-full h-[40px] rounded-[12px] forge-btn-primary hover:brightness-105 active:brightness-95 text-[13px] leading-[16px] font-semibold inline-flex items-center justify-center gap-[8px] cursor-pointer transition-all disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Play className="w-[14px] h-[14px]" />
                    {t("Executar pipeline completa…", "Run full pipeline…")}
                  </button>

                  <div className="flex flex-col gap-[2px] pt-[2px]">
                    <TrayMenuRow
                      icon={<RefreshCw className="w-[16px] h-[16px]" />}
                      label={t("Sincronizar Git", "Sync Git")}
                      sublabel={
                        prof
                          ? `${
                              prof.branchLabel ||
                              t("branch padrão", "default branch")
                            } · pull fast-forward`
                          : t("Selecione um perfil", "Select a profile")
                      }
                      disabled={!hasProfile}
                      onClick={() =>
                        void api.triggerTrayCommand("sync", prof?.id ?? null)
                      }
                    />

                    <TrayMenuRow
                      icon={<Hammer className="w-[16px] h-[16px]" />}
                      label={t("Executar build", "Run build")}
                      sublabel={t(
                        "Gera artefato local sem publicar na Steam",
                        "Creates local artifact without Steam publish"
                      )}
                      disabled={!hasProfile}
                      onClick={() =>
                        void api.triggerTrayCommand("build", prof?.id ?? null)
                      }
                    />

                    <TrayMenuRow
                      icon={<Upload className="w-[16px] h-[16px]" />}
                      label={t("Enviar para Steam…", "Upload to Steam…")}
                      sublabel={
                        canSteam
                          ? `Build #${latestBuildNum} · ${latestVersion} · ${steamBranch}`
                          : t(
                              "Configure o AppID ou gere uma build primeiro",
                              "Configure AppID or generate a build first"
                            )
                      }
                      disabled={!canSteam}
                      onClick={() =>
                        void api.openPromptWindow(
                          "confirm-steam",
                          prof?.id ?? null
                        )
                      }
                    />
                  </div>

                  <div className="h-px bg-[var(--divider)] my-[2px]" />

                  <div className="flex flex-col gap-[2px]">
                    <TrayMenuRow
                      icon={<FileText className="w-[16px] h-[16px]" />}
                      label={t(
                        "Ver status e histórico",
                        "View status and history"
                      )}
                      sublabel={
                        snapshot?.latestBuildNumber
                          ? t(
                              `Última build #${snapshot.latestBuildNumber} ${
                                snapshot.latestBuildStatus === "success"
                                  ? "concluída"
                                  : snapshot.latestBuildStatus === "failed"
                                  ? "falhou"
                                  : "cancelada"
                              }`,
                              `Last build #${snapshot.latestBuildNumber} ${
                                snapshot.latestBuildStatus === "success"
                                  ? "succeeded"
                                  : snapshot.latestBuildStatus === "failed"
                                  ? "failed"
                                  : "cancelled"
                              }`
                            )
                          : t("Nenhuma build registrada", "No builds recorded")
                      }
                      onClick={() => void api.showMainWindow("history")}
                    />

                    <TrayMenuRow
                      icon={<Layers className="w-[16px] h-[16px]" />}
                      label={t("Trocar perfil", "Switch profile")}
                      rightElement={
                        profileMenuOpen ? (
                          <ChevronDown className="w-[14px] h-[14px] text-[var(--label-secondary)] shrink-0" />
                        ) : (
                          <ChevronRight className="w-[14px] h-[14px] text-[var(--label-secondary)] shrink-0" />
                        )
                      }
                      disabled={(snapshot?.profiles?.length || 0) <= 1}
                      onClick={() => setProfileMenuOpen((v) => !v)}
                    />
                  </div>

                  <AnimatePresence initial={false}>
                    {profileMenuOpen &&
                      (snapshot?.profiles?.length || 0) > 0 && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.19, ease: PREMIUM_EASE }}
                          className="overflow-hidden"
                        >
                          <div className="bg-[var(--fill-primary)] border border-[var(--divider)] rounded-[12px] p-[6px] flex flex-col gap-[2px] max-h-[150px] overflow-y-auto">
                            {snapshot!.profiles.map((p) => {
                              const active = p.id === prof?.id;
                              const pMeta = getAccentMeta(p.accentColor);
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => {
                                    setProfileMenuOpen(false);
                                    void api.triggerTrayCommand(
                                      "switch_profile",
                                      p.id
                                    );
                                  }}
                                  className={`w-full flex items-center gap-[10px] px-[10px] py-[8px] rounded-[9px] text-left cursor-pointer transition-colors ${
                                    active
                                      ? "bg-[var(--profile-tint)]"
                                      : "hover:bg-[var(--fill-hover)]"
                                  }`}
                                >
                                  <span
                                    className="w-[8px] h-[8px] rounded-full shrink-0"
                                    style={{
                                      backgroundImage: `linear-gradient(135deg, ${pMeta.hex}, ${pMeta.hexEnd})`,
                                    }}
                                  />
                                  <span className="flex-1 min-w-0">
                                    <span className="block text-[13px] leading-[16px] font-medium text-[var(--label-primary)] truncate">
                                      {p.name}
                                    </span>
                                    <span className="block text-[11px] leading-[14px] text-[var(--label-secondary)] truncate">
                                      {p.configuration} · {p.branchLabel}
                                    </span>
                                  </span>
                                  {active && (
                                    <Check className="w-[14px] h-[14px] text-[var(--profile-ink)] shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                  </AnimatePresence>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-[18px] pt-[4px] pb-[16px] flex flex-col gap-[2px]">
              <div className="h-px bg-[var(--divider)] mb-[4px]" />

              <TrayMenuRow
                icon={<AppWindow className="w-[16px] h-[16px]" />}
                label={t("Abrir aplicativo", "Open application")}
                rightText={t("Duplo clique", "Double click")}
                onClick={() => void api.showMainWindow(null)}
              />

              <TrayMenuRow
                icon={<Settings className="w-[16px] h-[16px]" />}
                label={t("Configurações", "Settings")}
                onClick={() => void api.showMainWindow("settings")}
              />

              {updaterSnap &&
                (updaterSnap.phase === "ready" ||
                  updaterSnap.phase === "available" ||
                  updaterSnap.phase === "downloading") && (
                  <TrayMenuRow
                    icon={
                      <Download className="w-[16px] h-[16px] text-[var(--green)]" />
                    }
                    label={
                      updaterSnap.phase === "ready"
                        ? t(
                            `Atualizar para ${updaterSnap.availableVersion || ""}`,
                            `Update to ${updaterSnap.availableVersion || ""}`
                          )
                        : updaterSnap.phase === "downloading"
                        ? t(
                            `Baixando ${updaterSnap.availableVersion || ""} (${
                              updaterSnap.progressPercent
                            }%)`,
                            `Downloading ${updaterSnap.availableVersion || ""} (${
                              updaterSnap.progressPercent
                            }%)`
                          )
                        : t(
                            `Nova versão ${updaterSnap.availableVersion || ""}`,
                            `New version ${updaterSnap.availableVersion || ""}`
                          )
                    }
                    sublabel={
                      updaterSnap.phase === "ready"
                        ? isRunning
                          ? t(
                              "Aguardando tarefa ativa concluir",
                              "Waiting for active task to finish"
                            )
                          : t(
                              "Pronta · Clique para reiniciar e aplicar",
                              "Ready · Click to restart & apply"
                            )
                        : t(
                            "Abrir detalhes da atualização",
                            "Open update details"
                          )
                    }
                    onClick={() => {
                      if (updaterSnap.phase === "ready" && !isRunning) {
                        void api.installPendingUpdate(true);
                      } else {
                        void api.showMainWindow("settings:updates");
                      }
                    }}
                  />
                )}

              <TrayMenuRow
                icon={<LogOut className="w-[16px] h-[16px]" />}
                label={t("Sair do aplicativo…", "Quit application…")}
                onClick={() => {
                  if (isRunning) {
                    void api.openPromptWindow(
                      "confirm-exit-active",
                      prof?.id ?? null
                    );
                  } else {
                    void api.exitApplication(false);
                  }
                }}
              />

              <div className="mt-[6px] bg-[var(--fill-primary)] border border-[var(--divider)] rounded-[10px] px-[12px] py-[8px] flex items-center justify-between text-[11px] leading-[14px] text-[var(--label-secondary)]">
                <span className="flex items-center gap-[8px]">
                  <ChevronUp className="w-[12px] h-[12px]" />
                  <span>{t("Bandeja do Windows", "Windows Tray")}</span>
                </span>
                <span className="tabular-nums">{clockHM}</span>
              </div>
            </div>
          </motion.div>
        </div>
      </MotionConfig>
    </I18nProvider>
  );
};

export const TrayNotificationView: React.FC = () => {
  const [payload, setPayload] = useState<TrayNotificationPayload | null>(null);
  const [hovered, setHovered] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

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

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const reportHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height + 24);
      if (h > 140) {
        void api.resizeNotifyWindow(h);
      }
    };
    reportHeight();
    const ro = new ResizeObserver(() => reportHeight());
    ro.observe(el);
    return () => ro.disconnect();
  }, [payload]);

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
            ref={cardRef}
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
  const cardRef = useRef<HTMLDivElement | null>(null);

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

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const reportHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height + 28);
      if (h > 200) {
        void api.resizePromptWindow(h);
      }
    };
    reportHeight();
    const ro = new ResizeObserver(() => reportHeight());
    ro.observe(el);
    return () => ro.disconnect();
  }, [prompt, snapshot]);

  if (!prompt) {
    return <div className="w-[604px] h-[360px] bg-transparent" />;
  }

  const targetProfile =
    snapshot?.profiles.find((p) => p.id === prompt.profileId) ??
    snapshot?.activeProfile ??
    null;

  return (
    <I18nProvider language={snapshot?.language || "pt-BR"}>
      <MotionConfig reducedMotion="user">
        <div className="p-[14px] w-[604px] select-none bg-transparent">
          <motion.div
            ref={cardRef}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={MODAL_SPRING}
          >
            {(prompt.kind === "confirm-steam" ||
              prompt.kind === "confirm-full") && (
              <ConfirmSteamUploadCard
                mode={prompt.kind === "confirm-full" ? "full" : "upload"}
                snapshot={snapshot}
                targetProfile={targetProfile}
                onCancel={() => void api.hidePromptWindow()}
                onConfirm={() => {
                  const action =
                    prompt.kind === "confirm-full" ? "full" : "upload";
                  void api.hidePromptWindow();
                  void api.triggerTrayCommand(
                    action,
                    targetProfile?.id ?? null
                  );
                }}
              />
            )}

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

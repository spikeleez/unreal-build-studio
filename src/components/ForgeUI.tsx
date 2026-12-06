import React, { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Check, Plus, Search, X } from "lucide-react";
import {
  MODAL_SPRING,
  POPOVER_SPRING,
  PREMIUM_EASE,
  TAB_SPRING,
} from "./MotionPrimitives";
import type {
  AppUpdaterSnapshot,
  BuildProfile,
  DiskVolumeInfo,
  EngineInstallation,
  ThemeMode,
} from "../types/models";
import { formatBytes, getAccentMeta, resolveEngineForProfile } from "../utils/format";
import { useI18n } from "../i18n";
import windowIconUrl from "../assets/window-icon.png";

export type ScreenId =
  | "onboarding"
  | "overview"
  | "source"
  | "version"
  | "unreal"
  | "maps"
  | "advanced"
  | "output"
  | "steam"
  | "depots"
  | "steam_guard"
  | "review"
  | "run"
  | "failure"
  | "cancelled"
  | "history"
  | "build_details"
  | "profiles"
  | "export_profile"
  | "settings";

export const ForgeCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  highlighted?: boolean;
}> = ({ children, className = "", highlighted = false }) => (
  <div
    className={`rounded-[12px] border border-solid px-[22px] py-[20px] transition-colors ${
      highlighted
        ? "bg-[var(--profile-tint)] border-[var(--profile-accent)]/40"
        : "bg-[var(--fill-primary)] border-[var(--divider)]"
    } ${className}`}
  >
    {children}
  </div>
);

export type BadgeTone = "accent" | "green" | "yellow" | "red" | "cyan" | "neutral";

export const ForgeStatusBadge: React.FC<{
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}> = ({ children, tone = "accent", className = "" }) => {
  const styles: Record<BadgeTone, string> = {
    accent: "bg-[var(--profile-tint)] text-[var(--profile-ink)]",
    green: "bg-[var(--tint-green)] text-[var(--green)]",
    yellow: "bg-[var(--tint-yellow)] text-[var(--yellow)]",
    red: "bg-[var(--tint-red)] text-[var(--red)]",
    cyan: "bg-[var(--tint-cyan)] text-[var(--cyan)]",
    neutral: "bg-[var(--window-background)] border border-[var(--divider)] text-[var(--label-secondary)]",
  };
  return (
    <span
      className={`inline-flex items-center gap-[6px] rounded-[5px] px-[9px] py-[4px] text-[10px] leading-[13px] font-normal whitespace-nowrap ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

export const ForgeCallout: React.FC<{
  children: React.ReactNode;
  tone?: "accent" | "yellow" | "red" | "green";
  className?: string;
}> = ({ children, tone = "accent", className = "" }) => {
  const styles: Record<string, string> = {
    accent: "bg-[var(--profile-tint)] text-[var(--profile-ink)]",
    yellow: "bg-[var(--tint-yellow)] text-[var(--yellow)]",
    red: "bg-[var(--tint-red)] text-[var(--red)]",
    green: "bg-[var(--tint-green)] text-[var(--green)]",
  };
  return (
    <div
      className={`w-full rounded-[7px] px-[16px] py-[12px] text-[12px] leading-[15px] ${styles[tone]} ${className}`}
    >
      {children}
    </div>
  );
};

export const ForgeButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: "primary" | "secondary" | "danger" | "ghost";
    size?: "md" | "sm";
  }
> = ({
  variant = "secondary",
  size = "md",
  className = "",
  children,
  disabled,
  type = "button",
  ...rest
}) => {
  const sizeCls =
    size === "sm"
      ? "h-[28px] px-[12px] rounded-[7px] text-[12px] leading-[15px]"
      : "h-[36px] px-[16px] rounded-[9px] text-[12px] leading-[15px]";

  const variantCls =
    variant === "primary"
      ? "bg-[var(--profile-accent)] text-[var(--profile-on-accent)] hover:brightness-105 active:brightness-95 border border-transparent font-semibold"
      : variant === "danger"
      ? "bg-[#ff4245] text-white hover:brightness-105 active:brightness-95 border border-transparent font-semibold"
      : variant === "ghost"
      ? "bg-transparent hover:bg-[var(--fill-tertiary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)] border border-transparent font-medium"
      : "bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)] text-[var(--label-primary)] border border-[var(--border-control)] shadow-[var(--shadow-control)] font-semibold";

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-[6px] whitespace-nowrap cursor-pointer transition-[transform,filter,background-color,border-color,box-shadow] duration-150 ease-out active:scale-[0.975] disabled:active:scale-100 disabled:opacity-45 disabled:cursor-not-allowed ${sizeCls} ${variantCls} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

export const ForgeFieldLabel: React.FC<{
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ label, hint, children, className = "" }) => (
  <div className={`flex flex-col gap-[7px] w-full ${className}`}>
    <label className="text-[11px] leading-[14px] font-semibold text-[var(--label-secondary)]">
      {label}
    </label>
    {children}
    {hint && (
      <p className="text-[10px] leading-[13px] font-normal text-[var(--label-secondary)]">
        {hint}
      </p>
    )}
  </div>
);

export const ForgeTextField: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & {
    actionLabel?: string;
    onAction?: () => void;
    actionDisabled?: boolean;
  }
> = ({ actionLabel, onAction, actionDisabled, className = "", ...props }) => (
  <div
    className={`flex h-[36px] w-full items-center gap-[8px] rounded-[9px] border border-[var(--border-control)] bg-[var(--surface-input)] px-[14px] shadow-[var(--shadow-control)] focus-within:border-[var(--profile-accent)] transition-colors ${className}`}
  >
    <input
      {...props}
      className="flex-1 min-w-0 bg-transparent text-[12px] leading-[15px] text-[var(--label-primary)] placeholder:text-[var(--label-secondary)]/70 outline-none"
    />
    {actionLabel && onAction && (
      <button
        type="button"
        disabled={actionDisabled}
        onClick={onAction}
        className="shrink-0 text-[12px] leading-[15px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer disabled:opacity-40"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const ForgeSearchField: React.FC<{
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}> = ({ value, onChange, placeholder, className = "" }) => {
  const { t } = useI18n();
  return (
    <div
      className={`flex h-[36px] w-full items-center gap-[8px] rounded-[9px] border border-[var(--border-control)] bg-[var(--surface-input)] px-[12px] shadow-[var(--shadow-control)] focus-within:border-[var(--profile-accent)] transition-colors ${className}`}
    >
      <Search className="w-[14px] h-[14px] text-[var(--label-secondary)] shrink-0" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? t("Buscar…", "Search…")}
        className="flex-1 min-w-0 bg-transparent text-[12px] leading-[15px] text-[var(--label-primary)] placeholder:text-[var(--label-secondary)] outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer p-[2px]"
          title={t("Limpar busca", "Clear search")}
        >
          <X className="w-[12px] h-[12px]" />
        </button>
      )}
    </div>
  );
};

export const ForgeSelect: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className = "",
  children,
  ...props
}) => (
  <div className="relative w-full">
    <select
      {...props}
      className={`h-[36px] w-full appearance-none rounded-[9px] border border-[var(--border-control)] bg-[var(--surface-control)] shadow-[var(--shadow-control)] pl-[14px] pr-[34px] text-[12px] leading-[15px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-accent)] cursor-pointer transition-colors disabled:opacity-50 ${className}`}
    >
      {children}
    </select>
    <ChevronDown className="pointer-events-none absolute right-[12px] top-1/2 -translate-y-1/2 w-[14px] h-[14px] text-[var(--label-primary)]/80" />
  </div>
);

export const ForgeSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  showStateText?: boolean;
  onText?: string;
  offText?: string;
  disabled?: boolean;
}> = ({
  checked,
  onChange,
  showStateText = true,
  onText,
  offText,
  disabled = false,
}) => {
  const { t } = useI18n();
  const onLbl = onText ?? t("Ativado", "Enabled");
  const offLbl = offText ?? t("Desativado", "Disabled");
  return (
    <div className="inline-flex items-center gap-[10px] shrink-0">
      {showStateText && (
        <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-primary)]">
          {checked ? onLbl : offLbl}
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-[24px] w-[46px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-200 cursor-pointer active:scale-[0.96] disabled:opacity-45 ${
          checked ? "bg-[var(--profile-accent)]" : "bg-[var(--switch-track-off)]"
        }`}
      >
        <span
          className={`inline-block h-[20px] w-[20px] rounded-full bg-[var(--switch-knob)] shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            checked ? "translate-x-[22px]" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
};

export const ForgeCheckbox: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, disabled = false }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="inline-flex items-center gap-[10px] text-left cursor-pointer disabled:opacity-45 group"
  >
    <span
      className={`inline-flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-[5px] border transition-all duration-150 group-active:scale-90 ${
        checked
          ? "bg-[var(--profile-accent)] border-[var(--profile-accent)] text-[var(--profile-on-accent)]"
          : "bg-[var(--surface-input)] border-[var(--border-control)] group-hover:border-[var(--label-secondary)]"
      }`}
    >
      <Check
        className={`w-[11px] h-[11px] stroke-[2.8] transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          checked ? "scale-100" : "scale-0"
        }`}
      />
    </span>
    {label && (
      <span className="text-[12px] leading-[15px] text-[var(--label-primary)]">{label}</span>
    )}
  </button>
);

export const ForgeRadio: React.FC<{
  selected: boolean;
  onSelect: () => void;
  label?: string;
}> = ({ selected, onSelect, label }) => (
  <button
    type="button"
    onClick={onSelect}
    className="inline-flex items-center gap-[10px] text-left cursor-pointer group"
  >
    <span
      className={`inline-flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-full border transition-all duration-150 group-active:scale-90 ${
        selected
          ? "border-[var(--profile-accent)] bg-[var(--profile-tint)]"
          : "border-[var(--border-control)] bg-[var(--surface-input)] group-hover:border-[var(--label-secondary)]"
      }`}
    >
      <span
        className={`h-[8px] w-[8px] rounded-full bg-[var(--profile-accent)] transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          selected ? "scale-100" : "scale-0"
        }`}
      />
    </span>
    {label && (
      <span className="text-[12px] leading-[15px] text-[var(--label-primary)]">{label}</span>
    )}
  </button>
);

export const ForgeKeyValue: React.FC<{
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
}> = ({ label, value, valueClassName = "text-[var(--label-primary)]" }) => (
  <div className="flex items-start justify-between gap-[12px] w-full text-[12px] leading-[15px]">
    <span className="text-[var(--label-secondary)] font-normal shrink-0">{label}</span>
    <span className={`font-semibold text-right break-all ${valueClassName}`}>{value}</span>
  </div>
);

export const ForgeTitleBar: React.FC<{
  centerText: string;
  isRunning: boolean;
  onRequestClose: () => void;
}> = ({ centerText, isRunning, onRequestClose }) => {
  const [isMaximized, setIsMaximized] = useState(false);

  const checkMaximized = async () => {
    try {
      const win = getCurrentWindow();
      setIsMaximized(await win.isMaximized());
    } catch {
      // ignore if outside Tauri
    }
  };

  useEffect(() => {
    void checkMaximized();
  }, []);

  const handleMinimize = async () => {
    try {
      await getCurrentWindow().minimize();
    } catch {
      // ignore
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const win = getCurrentWindow();
      await win.toggleMaximize();
      setIsMaximized(await win.isMaximized());
    } catch {
      // ignore
    }
  };

  return (
    <header
      data-tauri-drag-region
      className="no-select h-[40px] w-full shrink-0 bg-[var(--fill-tertiary)] border-b border-[var(--divider)] flex items-center justify-between pl-[14px] pr-[8px] text-[var(--label-secondary)]"
    >
      <div data-tauri-drag-region className="flex items-center gap-[10px]">
        <img
          src={windowIconUrl}
          alt=""
          className="w-[20px] h-[20px] object-contain shrink-0 pointer-events-none"
          draggable={false}
        />
        <span
          data-tauri-drag-region
          className="text-[10px] leading-[13px] tracking-[0.04em] uppercase whitespace-nowrap"
        >
          UNREAL BUILD STUDIO &nbsp;/&nbsp; BUILD WORKSPACE
        </span>
      </div>

      <span
        data-tauri-drag-region
        className={`text-[10px] leading-[13px] tracking-[0.04em] uppercase whitespace-nowrap ${
          isRunning ? "text-[var(--cyan)] font-semibold" : ""
        }`}
      >
        {centerText}
      </span>

      <div className="flex items-center h-full">
        <button
          type="button"
          onClick={() => void handleMinimize()}
          title={useI18n().t("Minimizar", "Minimize")}
          className="h-full w-[40px] flex items-center justify-center text-[12px] text-[var(--label-secondary)] hover:bg-[var(--fill-primary)] hover:text-[var(--label-primary)] transition-colors cursor-pointer"
        >
          —
        </button>
        <button
          type="button"
          onClick={() => void handleToggleMaximize()}
          title={
            isMaximized
              ? useI18n().t("Restaurar", "Restore")
              : useI18n().t("Maximizar", "Maximize")
          }
          className="h-full w-[40px] flex items-center justify-center text-[12px] text-[var(--label-secondary)] hover:bg-[var(--fill-primary)] hover:text-[var(--label-primary)] transition-colors cursor-pointer"
        >
          {isMaximized ? "❐" : "□"}
        </button>
        <button
          type="button"
          onClick={onRequestClose}
          title={useI18n().t("Fechar", "Close")}
          className="h-full w-[42px] flex items-center justify-center text-[14px] text-[var(--label-secondary)] hover:bg-[#ff4245] hover:text-white transition-colors cursor-pointer"
        >
          ×
        </button>
      </div>
    </header>
  );
};

interface NavEntry {
  id: ScreenId;
  num: string;
  pt: string;
  en: string;
}

const PRIMARY_NAV: NavEntry[] = [
  { id: "overview", num: "01", pt: "Visão geral", en: "Overview" },
  { id: "source", num: "02", pt: "Código-fonte", en: "Source code" },
  { id: "version", num: "03", pt: "Versionamento", en: "Versioning" },
  { id: "unreal", num: "04", pt: "Unreal Engine", en: "Unreal Engine" },
  { id: "output", num: "05", pt: "Saída e arquivos", en: "Output & files" },
  { id: "steam", num: "06", pt: "Steam", en: "Steam" },
  { id: "history", num: "07", pt: "Histórico", en: "History" },
];

export const ForgeSidebar: React.FC<{
  screen: ScreenId;
  onNavigate: (s: ScreenId) => void;
  profiles: BuildProfile[];
  activeProfile: BuildProfile | null;
  engines: EngineInstallation[];
  projectAssociation: string;
  onSelectProfile: (id: string) => void;
  onNewProfile: () => void;
  theme: ThemeMode;
  onChangeTheme: (t: ThemeMode, ev?: React.MouseEvent<HTMLButtonElement>) => void;
  diskInfo: DiskVolumeInfo | null;
  appVersion: string;
  dirtyDraft: boolean;
  updaterSnapshot?: AppUpdaterSnapshot | null;
  onOpenUpdates?: () => void;
}> = ({
  screen,
  onNavigate,
  profiles,
  activeProfile,
  engines,
  projectAssociation,
  onSelectProfile,
  onNewProfile,
  theme,
  onChangeTheme,
  diskInfo,
  appVersion,
  dirtyDraft,
  updaterSnapshot,
  onOpenUpdates,
}) => {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuAnchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuAnchorRef.current && !menuAnchorRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpen]);

  const resolvedEngine = activeProfile
    ? resolveEngineForProfile(activeProfile, engines, projectAssociation)
    : null;
  const activeEngineLabel = resolvedEngine?.version || projectAssociation || "UE —";

  const isNavActive = (id: ScreenId): boolean => {
    if (screen === id) return true;
    if (id === "unreal" && (screen === "maps" || screen === "advanced")) return true;
    if (id === "steam" && (screen === "depots" || screen === "steam_guard")) return true;
    if (id === "history" && screen === "build_details") return true;
    if (
      id === "overview" &&
      (screen === "review" ||
        screen === "run" ||
        screen === "failure" ||
        screen === "cancelled" ||
        screen === "onboarding")
    ) {
      return true;
    }
    return false;
  };

  return (
    <aside className="no-select w-[224px] h-full shrink-0 bg-[var(--fill-tertiary)] border-r border-[var(--divider)] flex flex-col gap-[12px] pt-[18px] pb-[20px] px-[18px]">
      {/* Active Profile Card + Popover Menu (27 · Menu de perfis) */}
      <div className="relative" ref={menuAnchorRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          className="w-full rounded-[8px] bg-[var(--profile-tint)] p-[12px] flex flex-col gap-[4px] items-start text-left cursor-pointer hover:brightness-105 active:scale-[0.985] transition-[transform,filter,background-color] duration-150"
        >
          <span className="h-[8px] w-[8px] rounded-full bg-[var(--profile-accent)] shrink-0" />
          <span className="w-full truncate text-[12px] leading-[15px] font-semibold text-[var(--label-primary)]">
            {activeProfile?.name || t("Nenhum perfil ativo", "No active profile")}
          </span>
          <span className="w-full flex items-center justify-between text-[11px] leading-[14px] text-[var(--label-secondary)]">
            <span className="truncate">
              {activeProfile
                ? `${activeProfile.unrealConfig.configuration} · UE ${activeEngineLabel}`
                : t("Crie seu primeiro projeto", "Create your first project")}
            </span>
            <ChevronDown
              className={`w-[12px] h-[12px] shrink-0 transition-transform duration-200 ${
                menuOpen ? "rotate-180" : ""
              }`}
            />
          </span>
        </button>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              transition={POPOVER_SPRING}
              className="absolute left-0 top-[calc(100%+8px)] z-50 w-[264px] rounded-[12px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] p-[8px] flex flex-col gap-[4px]"
              style={{ backdropFilter: "blur(24px)", transformOrigin: "top left" }}
            >
              <p className="px-[8px] py-[4px] text-[10px] leading-[13px] uppercase tracking-[0.04em] text-[var(--label-secondary)]">
                {t(`PERFIS LOCAIS (${profiles.length})`, `LOCAL PROFILES (${profiles.length})`)}
              </p>
              <div className="max-h-[240px] overflow-y-auto flex flex-col gap-[2px]">
                {profiles.map((p) => {
                  const isCur = activeProfile?.id === p.id;
                  const acc = getAccentMeta(p.accentColor);
                  const eng = resolveEngineForProfile(p, engines, "");
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onSelectProfile(p.id);
                        setMenuOpen(false);
                      }}
                      className={`w-full rounded-[8px] px-[10px] py-[8px] flex items-center gap-[10px] text-left cursor-pointer transition-colors ${
                        isCur
                          ? "bg-[var(--fill-primary)]"
                          : "hover:bg-[var(--fill-tertiary)]"
                      }`}
                    >
                      <span
                        className="h-[8px] w-[8px] rounded-full shrink-0"
                        style={{ backgroundColor: acc.hex }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="truncate text-[12px] leading-[15px] font-semibold text-[var(--label-primary)]">
                          {p.name}
                        </p>
                        <p className="truncate text-[10px] leading-[13px] text-[var(--label-secondary)]">
                          {p.unrealConfig.configuration} · {p.unrealConfig.platform} · UE{" "}
                          {eng?.version || "auto"}
                        </p>
                      </div>
                      {isCur && (
                        <Check className="w-[13px] h-[13px] text-[var(--profile-ink)] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="my-[4px] border-t border-[var(--divider)]" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onNewProfile();
                }}
                className="w-full rounded-[8px] px-[10px] py-[7px] flex items-center gap-[8px] text-[12px] font-semibold text-[var(--profile-ink)] hover:bg-[var(--fill-tertiary)] cursor-pointer transition-colors"
              >
                <Plus className="w-[13px] h-[13px]" />
                {t("Novo perfil", "New profile")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onNavigate("profiles");
                }}
                className="w-full rounded-[8px] px-[10px] py-[7px] text-left text-[12px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-tertiary)] cursor-pointer transition-colors"
              >
                {t("Gerenciar perfis de projeto…", "Manage project profiles…")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Primary Section Navigation */}
      <nav className="flex flex-col gap-[3px] pt-[8px]">
        {PRIMARY_NAV.map((item) => {
          const active = isNavActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`relative h-[38px] w-full rounded-[9px] px-[12px] flex items-center gap-[12px] text-left cursor-pointer transition-colors duration-150 ${
                active ? "" : "hover:bg-[var(--fill-tertiary)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-nav-pill"
                  transition={TAB_SPRING}
                  className="absolute inset-0 rounded-[9px] bg-[var(--fill-primary)]"
                />
              )}
              <span
                className={`relative z-10 text-[11px] leading-[14px] transition-colors ${
                  active ? "text-[var(--profile-ink)]" : "text-[var(--label-secondary)]"
                }`}
              >
                {item.num}
              </span>
              <span
                className={`relative z-10 text-[12px] leading-[15px] font-semibold transition-colors ${
                  active ? "text-[var(--profile-ink)]" : "text-[var(--label-primary)]"
                }`}
              >
                {t(item.pt, item.en)}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Management + Theme Switcher + Storage */}
      <div className="mt-auto flex flex-col pt-[12px]">
        <div className="flex flex-col gap-[10px] px-[4px] pb-[18px]">
          <button
            type="button"
            onClick={() => onNavigate("profiles")}
            className={`text-left text-[12px] leading-[15px] cursor-pointer transition-colors ${
              screen === "profiles" || screen === "export_profile"
                ? "text-[var(--profile-ink)] font-semibold"
                : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
            }`}
          >
            {t("Perfis de projeto", "Project profiles")}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            className={`text-left text-[12px] leading-[15px] cursor-pointer transition-colors ${
              screen === "settings"
                ? "text-[var(--profile-ink)] font-semibold"
                : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
            }`}
          >
            {t("Configurações", "Settings")}
          </button>
        </div>

        {/* APARÊNCIA segmented switcher */}
        <div className="flex flex-col gap-[8px] pt-[16px] pb-[16px] border-t border-[var(--divider)]">
          <span className="text-[10px] leading-[13px] tracking-[0.04em] text-[var(--label-secondary)] px-[2px]">
            {t("APARÊNCIA", "APPEARANCE")}
          </span>
          <div className="h-[36px] w-full rounded-[18px] bg-[var(--segmented-bg)] p-[4px] flex items-center gap-[4px]">
            <button
              type="button"
              onClick={(e) => onChangeTheme("light", e)}
              className={`relative flex-1 h-full rounded-[14px] text-[12px] leading-[15px] cursor-pointer transition-colors ${
                theme === "light"
                  ? "text-[var(--label-primary)] font-semibold"
                  : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
              }`}
            >
              {theme === "light" && (
                <motion.span
                  layoutId="sidebar-theme-pill"
                  transition={TAB_SPRING}
                  className="absolute inset-0 rounded-[14px] bg-[var(--segmented-active-bg)] shadow-sm"
                />
              )}
              <span className="relative z-10">{t("Claro", "Light")}</span>
            </button>
            <button
              type="button"
              onClick={(e) => onChangeTheme("dark", e)}
              className={`relative flex-1 h-full rounded-[14px] text-[12px] leading-[15px] cursor-pointer transition-colors ${
                theme === "dark"
                  ? "text-[var(--label-primary)] font-semibold"
                  : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
              }`}
            >
              {theme === "dark" && (
                <motion.span
                  layoutId="sidebar-theme-pill"
                  transition={TAB_SPRING}
                  className="absolute inset-0 rounded-[14px] bg-[var(--segmented-active-bg)] shadow-sm"
                />
              )}
              <span className="relative z-10">{t("Escuro", "Dark")}</span>
            </button>
          </div>
        </div>

        {updaterSnapshot &&
          (updaterSnapshot.phase === "ready" ||
            updaterSnapshot.phase === "downloading" ||
            updaterSnapshot.phase === "available") && (
            <button
              type="button"
              onClick={() => (onOpenUpdates ? onOpenUpdates() : onNavigate("settings"))}
              className="mb-[10px] w-full rounded-[8px] px-[10px] py-[7px] bg-[var(--tint-green)] text-[var(--green)] text-left flex items-center justify-between gap-[6px] text-[11px] leading-[14px] font-semibold hover:brightness-105 transition-all cursor-pointer"
            >
              <span className="truncate">
                {updaterSnapshot.phase === "downloading"
                  ? t(
                      `Baixando ${updaterSnapshot.availableVersion || ""} (${updaterSnapshot.progressPercent}%)`,
                      `Downloading ${updaterSnapshot.availableVersion || ""} (${updaterSnapshot.progressPercent}%)`
                    )
                  : updaterSnapshot.phase === "ready"
                  ? t(
                      `Atualização ${updaterSnapshot.availableVersion || ""} pronta`,
                      `Update ${updaterSnapshot.availableVersion || ""} ready`
                    )
                  : t(
                      `Versão ${updaterSnapshot.availableVersion || ""} disponível`,
                      `Version ${updaterSnapshot.availableVersion || ""} available`
                    )}
              </span>
              <span className="text-[10px] shrink-0">●</span>
            </button>
          )}

        <button
          type="button"
          onClick={() => onNavigate("output")}
          className="flex flex-col gap-[4px] pt-[12px] border-t border-[var(--divider)] text-left cursor-pointer"
        >
          <span
            className={`text-[10px] leading-[13px] ${
              dirtyDraft ? "text-[var(--yellow)]" : "text-[var(--profile-ink)]"
            }`}
          >
            ● &nbsp;
            {dirtyDraft
              ? t("Salvando alterações…", "Saving changes…")
              : t("Armazenamento local", "Local storage")}
          </span>
          <span className="text-[10px] leading-[13px] text-[var(--label-secondary)] truncate w-full">
            {diskInfo && diskInfo.freeBytes > 0
              ? t(
                  `${formatBytes(diskInfo.trackedBuildsBytes)} usados · ${formatBytes(
                    diskInfo.freeBytes
                  )} livres`,
                  `${formatBytes(diskInfo.trackedBuildsBytes)} used · ${formatBytes(
                    diskInfo.freeBytes
                  )} free`
                )
              : `v${appVersion}  /  Windows 11`}
          </span>
        </button>
      </div>
    </aside>
  );
};

export const ForgePageHeader: React.FC<{
  breadcrumb: string;
  rightMeta: string;
  title: string;
  subtitle: string;
}> = ({ breadcrumb, rightMeta, title, subtitle }) => (
  <div className="flex flex-col gap-[6px] pt-[26px] pb-[20px] px-[40px] shrink-0">
    <div className="flex items-start justify-between text-[10px] leading-[13px] text-[var(--label-secondary)]">
      <span className="uppercase whitespace-pre">{breadcrumb}</span>
      <span className="whitespace-pre">{rightMeta}</span>
    </div>
    <h1 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">{title}</h1>
    <p className="text-[12px] leading-[15px] font-normal text-[var(--label-secondary)]">
      {subtitle}
    </p>
  </div>
);

export const ForgeFooterBar: React.FC<{
  leftMeta: string;
  children: React.ReactNode;
}> = ({ leftMeta, children }) => (
  <footer className="h-[76px] w-full shrink-0 bg-[var(--fill-tertiary)] border-t border-[var(--divider)] px-[40px] flex items-center justify-between gap-[16px]">
    <span className="text-[10px] leading-[13px] uppercase text-[var(--label-secondary)] whitespace-pre truncate">
      {leftMeta}
    </span>
    <div className="flex items-center gap-[10px] shrink-0">{children}</div>
  </footer>
);

export const ForgeModal: React.FC<{
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, children, maxWidth = "max-w-[540px]" }) => (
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
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 6 }}
          transition={MODAL_SPRING}
          className={`w-full ${maxWidth} rounded-[16px] border border-[var(--divider)] bg-[var(--window-background)] p-[30px] shadow-[var(--shadow-popover)] flex flex-col gap-[18px]`}
        >
          {children}
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);

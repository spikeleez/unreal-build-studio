import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, Check, ChevronDown, Cloud, Loader2, SunMoon, X } from "lucide-react";
import { useLatestRef } from "../hooks/useLatestRef";
import { hasVisibleTitlebarUpdate } from "../app/hooks/useAppUpdates";
import { useMotionTokens } from "./motion/MotionPreference";
import {
  ForgeIconBell,
  ForgeIconCollapse,
  ForgeIconHistory,
  ForgeIconAutomation,
  ForgeIconOverview,
  ForgeIconSearch,
  ForgeIconSettings,
} from "./ForgeIcons";
import type {
  AppUpdaterSnapshot,
  DiskVolumeInfo,
  SidebarMode,
  ThemeMode,
} from "../types/models";
import { formatBytes } from "../utils/format";
import { useI18n } from "../i18n";
import windowIconUrl from "../assets/window-icon.png";

export type ScreenId =
  | "welcome"
  | "onboarding"
  | "overview"
  | "platform_build"
  | "project_overview"
  | "project_unreal"
  | "project_git"
  | "project_steam"
  | "project_version"
  | "source"
  | "version"
  | "unreal"
  | "maps"
  | "advanced"
  | "output"
  | "steam"
  | "depots"
  | "steam_guard"
  | "notifications"
  | "cloud"
  | "appearance"
  | "review"
  | "run"
  | "failure"
  | "cancelled"
  | "history"
  | "build_details"
  | "automation"
  | "export_config"
  | "settings";

export const ForgeCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  highlighted?: boolean;
}> = ({ children, className = "", highlighted = false }) => (
  <div
    className={`min-w-0 rounded-[12px] border border-solid p-[var(--density-card-pad)] transition-[padding,colors] ${
      highlighted
        ? "forge-card-highlighted"
        : "bg-[var(--fill-primary)] border-[var(--divider)]"
    } ${className}`}
  >
    {children}
  </div>
);

export type BadgeTone = "accent" | "green" | "yellow" | "red" | "cyan" | "neutral";

function renderBadgeChildren(children: React.ReactNode): React.ReactNode {
  const nodes = React.Children.toArray(children);
  if (!nodes.some((node) => React.isValidElement(node))) {
    return <span className="truncate min-w-0">{children}</span>;
  }
  const result: React.ReactNode[] = [];
  let textBuffer: (string | number)[] = [];
  const flushText = (key: string) => {
    if (textBuffer.length === 0) return;
    result.push(
      <span key={key} className="truncate min-w-0">
        {textBuffer}
      </span>
    );
    textBuffer = [];
  };
  nodes.forEach((node, index) => {
    if (typeof node === "string" || typeof node === "number") {
      textBuffer.push(node);
    } else {
      flushText(`txt-${index}`);
      result.push(node);
    }
  });
  flushText("txt-end");
  return result;
}

export const ForgeStatusBadge: React.FC<{
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
  title?: string;
}> = ({ children, tone = "accent", className = "", title }) => {
  const styles: Record<BadgeTone, string> = {
    accent: "forge-badge-accent",
    green: "bg-[var(--tint-green)] text-[var(--green)] border border-[var(--green)]/20",
    yellow: "bg-[var(--tint-yellow)] text-[var(--yellow)] border border-[var(--yellow)]/20",
    red: "bg-[var(--tint-red)] text-[var(--red)] border border-[var(--red)]/20",
    cyan: "bg-[var(--tint-cyan)] text-[var(--cyan)] border border-[var(--cyan)]/20",
    neutral:
      "bg-[var(--fill-tertiary)] border border-[var(--divider)] text-[var(--label-secondary)]",
  };
  const resolvedTitle = title ?? (typeof children === "string" ? children : undefined);
  return (
    <span
      title={resolvedTitle}
      className={`inline-flex items-center gap-[6px] max-w-full min-w-0 overflow-hidden rounded-[8px] px-[10px] py-[4px] text-[12px] leading-[15px] font-medium whitespace-nowrap ${styles[tone]} ${className}`}
    >
      {renderBadgeChildren(children)}
    </span>
  );
};

export const ForgeCallout: React.FC<{
  children: React.ReactNode;
  tone?: "accent" | "yellow" | "red" | "green";
  className?: string;
}> = ({ children, tone = "accent", className = "" }) => {
  const styles: Record<string, string> = {
    accent: "forge-tab-active text-[var(--profile-ink)]",
    yellow: "bg-[var(--tint-yellow)] border border-[var(--yellow)]/25 text-[var(--yellow)]",
    red: "bg-[var(--tint-red)] border border-[var(--red)]/25 text-[var(--red)]",
    green: "bg-[var(--tint-green)] border border-[var(--green)]/25 text-[var(--green)]",
  };
  return (
    <div
      className={`w-full rounded-[12px] px-[18px] py-[14px] text-[12px] leading-[16px] ${styles[tone]} ${className}`}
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
      ? "h-[var(--density-control-sm-h)] px-[var(--density-control-sm-px)] rounded-[10px] text-[12px] leading-[15px]"
      : "h-[var(--density-control-h)] px-[var(--density-control-px)] rounded-[12px] text-[13px] leading-[16px]";

  const variantCls =
    variant === "primary"
      ? "forge-btn-primary hover:brightness-105 active:brightness-95 border border-transparent font-semibold"
      : variant === "danger"
      ? "bg-[#ff4245] text-white hover:brightness-105 active:brightness-95 border border-transparent font-semibold"
      : variant === "ghost"
      ? "bg-transparent hover:bg-[var(--fill-tertiary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)] border border-transparent font-medium"
      : "bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)] text-[var(--label-primary)] border border-[var(--border-control)] shadow-[var(--shadow-control)] font-semibold";

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-[8px] whitespace-nowrap cursor-pointer transition-[transform,filter,background-color,border-color,box-shadow] duration-150 ease-out active:scale-[0.98] disabled:active:scale-100 disabled:opacity-45 disabled:cursor-not-allowed ${sizeCls} ${variantCls} ${className}`}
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
  <div className={`flex flex-col gap-[8px] w-full min-w-0 ${className}`}>
    <label className="text-[12px] leading-[15px] font-semibold text-[var(--label-secondary)]">
      {label}
    </label>
    {children}
    {hint && (
      <p className="text-[11px] leading-[14px] font-normal text-[var(--label-secondary)] m-0 break-words [overflow-wrap:anywhere]">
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
    className={`flex h-[var(--density-control-h)] w-full items-center gap-[10px] rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-input)] px-[var(--density-control-px)] shadow-[var(--shadow-control)] focus-within:border-[var(--profile-accent)] transition-colors ${className}`}
  >
    <input
      {...props}
      className="flex-1 min-w-0 bg-transparent text-[13px] leading-[16px] text-[var(--label-primary)] placeholder:text-[var(--label-secondary)]/70 outline-none"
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
      className={`flex h-[var(--density-control-h)] w-full items-center gap-[10px] rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-input)] px-[var(--density-control-px)] shadow-[var(--shadow-control)] focus-within:border-[var(--profile-accent)] transition-colors ${className}`}
    >
      <ForgeIconSearch className="w-[18px] h-[18px] text-[var(--label-secondary)] shrink-0" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? t("Buscar…", "Search…")}
        className="flex-1 min-w-0 bg-transparent text-[13px] leading-[16px] text-[var(--label-primary)] placeholder:text-[var(--label-secondary)] outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer p-[3px] rounded-[6px] hover:bg-[var(--fill-tertiary)] transition-colors"
          title={t("Limpar busca", "Clear search")}
        >
          <X className="w-[14px] h-[14px]" />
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
      className={`h-[var(--density-control-h)] w-full appearance-none rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] shadow-[var(--shadow-control)] pl-[var(--density-control-px)] pr-[36px] text-[13px] leading-[16px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-accent)] cursor-pointer transition-colors disabled:opacity-50 ${className}`}
    >
      {children}
    </select>
    <ChevronDown className="pointer-events-none absolute right-[13px] top-1/2 -translate-y-1/2 w-[15px] h-[15px] text-[var(--label-primary)]/75" />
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
        <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-secondary)]">
          {checked ? onLbl : offLbl}
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-[24px] w-[46px] shrink-0 items-center rounded-full p-[2px] transition-all duration-200 cursor-pointer active:scale-[0.96] disabled:opacity-45 ${
          checked ? "forge-progress-gradient" : "bg-[var(--switch-track-off)]"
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
    className="inline-flex items-center gap-[10px] py-[2px] text-left cursor-pointer disabled:opacity-45 group"
  >
    <span
      className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[6px] border transition-all duration-150 group-active:scale-90 ${
        checked
          ? "forge-btn-primary border-transparent"
          : "bg-[var(--surface-input)] border-[var(--border-control)] group-hover:border-[var(--label-secondary)]"
      }`}
    >
      <Check
        className={`w-[12px] h-[12px] stroke-[2.8] transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          checked ? "scale-100" : "scale-0"
        }`}
      />
    </span>
    {label && (
      <span className="text-[13px] leading-[16px] text-[var(--label-primary)]">{label}</span>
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
    className="inline-flex items-center gap-[10px] py-[2px] text-left cursor-pointer group"
  >
    <span
      className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-all duration-150 group-active:scale-90 ${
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
      <span className="text-[13px] leading-[16px] text-[var(--label-primary)]">{label}</span>
    )}
  </button>
);

export const ForgeKeyValue: React.FC<{
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
}> = ({ label, value, valueClassName = "text-[var(--label-primary)]" }) => (
  <div className="flex items-start justify-between gap-[14px] w-full min-w-0 py-[2px]">
    <span className="text-[12px] leading-[15px] text-[var(--label-secondary)] font-normal shrink-0">
      {label}
    </span>
    <span
      className={`min-w-0 text-[13px] leading-[16px] font-semibold text-right break-words [overflow-wrap:anywhere] ${valueClassName}`}
    >
      {value}
    </span>
  </div>
);

export const ForgeTitleBar: React.FC<{
  centerText: string;
  isRunning: boolean;
  onRequestClose: () => void;
  updaterSnapshot?: AppUpdaterSnapshot | null;
  onOpenUpdateModal?: () => void;
}> = ({ centerText, isRunning, onRequestClose, updaterSnapshot, onOpenUpdateModal }) => {
  const { t } = useI18n();
  const [isMaximized, setIsMaximized] = useState(false);

  const hasUpdate = hasVisibleTitlebarUpdate(updaterSnapshot);
  const isDownloadingUpdate =
    updaterSnapshot?.phase === "downloading" || updaterSnapshot?.phase === "installing";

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
      className="no-select h-[40px] w-full shrink-0 bg-[var(--fill-tertiary)] border-b border-[var(--divider)] flex items-center justify-between pl-[16px] pr-[6px] text-[var(--label-secondary)]"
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
          className="text-[11px] leading-[14px] font-medium tracking-[0.04em] uppercase whitespace-nowrap"
        >
          UNREAL BUILD STUDIO
        </span>
      </div>

      <span
        data-tauri-drag-region
        className={`text-[11px] leading-[14px] tracking-[0.04em] uppercase whitespace-nowrap ${
          isRunning ? "text-[var(--cyan)] font-semibold" : ""
        }`}
      >
        {centerText}
      </span>

      <div className="flex items-center h-full">
        <AnimatePresence>
          {hasUpdate && onOpenUpdateModal && (
            <motion.button
              key="titlebar-update-arrow"
              type="button"
              initial={{ opacity: 0, scale: 0.75 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.75 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={onOpenUpdateModal}
              title={
                updaterSnapshot?.availableVersion
                  ? t(
                      `Atualização ${updaterSnapshot.availableVersion} disponível — clique para atualizar`,
                      `Update ${updaterSnapshot.availableVersion} available — click to update`
                    )
                  : t("Nova atualização disponível — clique para atualizar", "New update available — click to update")
              }
              className={`mr-[8px] ${
                isDownloadingUpdate ? "h-[24px] px-[8px]" : "h-[26px] w-[26px]"
              } rounded-full bg-[#10b981]/18 hover:bg-[#10b981]/30 border border-[#22c55e]/50 text-[#22c55e] flex items-center justify-center gap-[5px] cursor-pointer transition-colors shadow-[0_0_10px_rgba(34,197,94,0.28)]`}
            >
              {isDownloadingUpdate ? (
                <>
                  <Loader2 className="w-[12px] h-[12px] animate-spin shrink-0" />
                  <span className="text-[10.5px] font-semibold leading-none tabular-nums">
                    {updaterSnapshot?.phase === "installing"
                      ? "100%"
                      : `${updaterSnapshot?.progressPercent ?? 0}%`}
                  </span>
                </>
              ) : (
                <ArrowDown className="w-[14px] h-[14px] stroke-[2.6]" />
              )}
            </motion.button>
          )}
        </AnimatePresence>
        <button
          type="button"
          onClick={() => void handleMinimize()}
          title={t("Minimizar", "Minimize")}
          className="h-full w-[40px] flex items-center justify-center text-[13px] text-[var(--label-secondary)] hover:bg-[var(--fill-primary)] hover:text-[var(--label-primary)] transition-colors cursor-pointer"
        >
          —
        </button>
        <button
          type="button"
          onClick={() => void handleToggleMaximize()}
          title={isMaximized ? t("Restaurar", "Restore") : t("Maximizar", "Maximize")}
          className="h-full w-[40px] flex items-center justify-center text-[13px] text-[var(--label-secondary)] hover:bg-[var(--fill-primary)] hover:text-[var(--label-primary)] transition-colors cursor-pointer"
        >
          {isMaximized ? "❐" : "□"}
        </button>
        <button
          type="button"
          onClick={onRequestClose}
          title={t("Fechar", "Close")}
          className="h-full w-[42px] flex items-center justify-center text-[15px] text-[var(--label-secondary)] hover:bg-[#ff4245] hover:text-white transition-colors cursor-pointer"
        >
          ×
        </button>
      </div>
    </header>
  );
};

interface NavEntry {
  id: ScreenId;
  pt: string;
  en: string;
  icon: React.FC<{ className?: string }>;
}

/** Sidebar entries, grouped; groups are split by a divider. */
const PRIMARY_NAV_GROUPS: readonly (readonly NavEntry[])[] = [
  [
    { id: "overview", pt: "Hub", en: "Hub", icon: ForgeIconOverview },
    { id: "history", pt: "Histórico de builds", en: "Build history", icon: ForgeIconHistory },
  ],
  [
    { id: "automation", pt: "Fila & agendamento", en: "Queue & schedule", icon: ForgeIconAutomation },
    { id: "cloud", pt: "Nuvem", en: "Cloud", icon: Cloud },
    { id: "notifications", pt: "Notificações", en: "Notifications", icon: ForgeIconBell },
  ],
];

export const ForgeSidebar: React.FC<{
  screen: ScreenId;
  /** Screens that live under the Hub (project pages, runs), so the Hub entry stays selected. */
  hubScreens: ReadonlySet<ScreenId>;
  onNavigate: (s: ScreenId) => void;
  theme: ThemeMode;
  onChangeTheme: (t: ThemeMode, ev?: React.MouseEvent<HTMLButtonElement>) => void;
  sidebarMode: SidebarMode;
  onToggleSidebarMode: () => void;
  diskInfo: DiskVolumeInfo | null;
  appVersion: string;
  dirtyDraft: boolean;
  updaterSnapshot?: AppUpdaterSnapshot | null;
  onOpenUpdates?: () => void;
}> = ({
  screen,
  hubScreens,
  onNavigate,
  theme,
  onChangeTheme,
  sidebarMode,
  onToggleSidebarMode,
  diskInfo,
  appVersion,
  dirtyDraft,
  updaterSnapshot,
  onOpenUpdates,
}) => {
  const { t } = useI18n();
  const motionTokens = useMotionTokens();
  const [hoveredTooltip, setHoveredTooltip] = useState<{
    label: string;
    top: number;
  } | null>(null);
  const asideRef = useRef<HTMLElement>(null);

  const isCompact = sidebarMode === "compact";

  useEffect(() => {
    setHoveredTooltip(null);
  }, [isCompact, screen]);

  const isNavActive = (id: ScreenId): boolean => {
    if (screen === id) return true;
    if (id === "history" && screen === "build_details") return true;
    return id === "overview" && hubScreens.has(screen);
  };

  const showCompactTooltip = (
    e: React.MouseEvent<HTMLElement>,
    label: string
  ) => {
    if (!isCompact || !asideRef.current) return;
    const itemRect = e.currentTarget.getBoundingClientRect();
    const asideRect = asideRef.current.getBoundingClientRect();
    setHoveredTooltip({
      label,
      top: itemRect.top - asideRect.top + itemRect.height / 2,
    });
  };

  const renderNavItem = (item: NavEntry, compactHeight = false) => {
    const active = isNavActive(item.id);
    const IconComp = item.icon;
    const label = t(item.pt, item.en);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onNavigate(item.id)}
        onMouseEnter={(e) => showCompactTooltip(e, label)}
        onMouseLeave={() => setHoveredTooltip(null)}
        className={`relative ${
          compactHeight ? "h-[36px]" : "h-[40px]"
        } w-full rounded-[11px] flex items-center ${
          isCompact ? "justify-center px-0" : "px-[11px] gap-[11px]"
        } text-left cursor-pointer transition-colors duration-150 ${
          active ? "" : "hover:bg-[var(--fill-tertiary)]"
        }`}
      >
        {active && (
          <motion.span
            layoutId="sidebar-nav-pill"
            transition={motionTokens.indicator}
            className="absolute inset-0 rounded-[11px] forge-tab-active"
          />
        )}
        <span
          className={`relative z-10 shrink-0 flex items-center justify-center transition-colors ${
            active ? "text-[var(--profile-ink)]" : "text-[var(--label-secondary)]"
          }`}
        >
          <IconComp className="w-[18px] h-[18px]" />
        </span>
        {!isCompact && (
          <span
            className={`relative z-10 truncate text-[13px] leading-[16px] transition-colors ${
              active
                ? "text-[var(--profile-ink)] font-semibold"
                : "text-[var(--label-primary)] font-normal"
            }`}
          >
            {label}
          </span>
        )}
      </button>
    );
  };

  const handleCycleThemeCompact = (e: React.MouseEvent<HTMLButtonElement>) => {
    const order: ThemeMode[] = ["light", "dark", "onyx"];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    onChangeTheme(next, e);
  };

  const themeLabelMap: Record<ThemeMode, string> = {
    light: "Light",
    dark: "Dark",
    onyx: "Black",
  };

  return (
    <aside
      ref={asideRef}
      className={`no-select relative z-20 ${
        isCompact ? "w-[74px] px-[12px]" : "w-[244px] px-[16px]"
      } h-full shrink-0 bg-[var(--fill-tertiary)] border-r border-[var(--divider)] flex flex-col gap-[10px] pt-[14px] pb-[14px] transition-[width,padding] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]`}
    >
      {/* Top Row: Studio header & Collapse/Expand Toggle */}
      <div
        className={`flex items-center ${
          isCompact ? "justify-center" : "justify-between gap-[10px] pl-[4px]"
        }`}
      >
        {!isCompact && (
          <div className="flex items-center gap-[9px] min-w-0">
            <img
              src={windowIconUrl}
              alt=""
              className="w-[24px] h-[24px] rounded-[7px] shrink-0 object-contain ring-1 ring-[var(--divider)]"
            />
            <div className="flex flex-col min-w-0">
              <span className="text-[12.5px] leading-[15px] font-semibold text-[var(--label-primary)] truncate">
                Build Studio
              </span>
              <span className="text-[10px] leading-[13px] font-mono text-[var(--label-tertiary)] truncate">
                v{appVersion}
              </span>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleSidebarMode}
          onMouseEnter={(e) =>
            showCompactTooltip(
              e,
              isCompact
                ? t("Expandir barra lateral", "Expand sidebar")
                : t("Recolher barra lateral", "Collapse sidebar")
            )
          }
          onMouseLeave={() => setHoveredTooltip(null)}
          title={
            isCompact
              ? t("Expandir barra lateral", "Expand sidebar")
              : t("Recolher barra lateral", "Collapse sidebar")
          }
          className={`h-[34px] ${
            isCompact ? "w-full" : "w-[34px]"
          } shrink-0 rounded-[10px] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] border border-[var(--divider)] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] transition-colors cursor-pointer`}
        >
          <ForgeIconCollapse className="w-[17px] h-[17px]" collapsed={isCompact} />
        </button>
      </div>

      {/* Scrollable Navigation Region */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-[2px] -mr-[2px] flex flex-col gap-[8px] pt-[2px]">
        <div className="flex flex-col gap-[3px]">
          {!isCompact && (
            <span className="px-[10px] pb-[2px] text-[10px] leading-[13px] font-semibold tracking-[0.06em] uppercase text-[var(--label-tertiary)]">
              {t("NAVEGAÇÃO", "NAVIGATION")}
            </span>
          )}
          <nav className="flex flex-col gap-[4px]">
            {PRIMARY_NAV_GROUPS.map((group, index) => (
              <React.Fragment key={group[0].id}>
                {index > 0 && (
                  <span
                    aria-hidden="true"
                    className={`my-[6px] h-[1px] bg-[var(--divider)] ${isCompact ? "mx-[8px]" : "mx-[10px]"}`}
                  />
                )}
                {group.map((item) => renderNavItem(item, false))}
              </React.Fragment>
            ))}
          </nav>
        </div>
      </div>

      {/* Bottom System, Theme Switcher & Storage */}
      <div className="mt-auto flex flex-col gap-[8px] pt-[8px] border-t border-[var(--divider)] shrink-0">
        <button
          type="button"
          onClick={() => onNavigate("settings")}
          onMouseEnter={(e) =>
            showCompactTooltip(e, t("Configurações", "Settings"))
          }
          onMouseLeave={() => setHoveredTooltip(null)}
          className={`relative h-[36px] w-full rounded-[10px] flex items-center ${
            isCompact ? "justify-center px-0" : "px-[10px] gap-[10px]"
          } cursor-pointer transition-colors ${
            screen === "settings"
              ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
              : "hover:bg-[var(--fill-tertiary)] text-[var(--label-primary)]"
          }`}
        >
          <ForgeIconSettings
            className={`w-[17px] h-[17px] shrink-0 ${
              screen === "settings"
                ? "text-[var(--profile-ink)]"
                : "text-[var(--label-secondary)]"
            }`}
          />
          {!isCompact && (
            <span className="truncate text-[12.5px] leading-[16px]">
              {t("Configurações", "Settings")}
            </span>
          )}
        </button>

        {/* APARÊNCIA segmented switcher (Expanded) or Quick Cycle Button (Compact) */}
        {isCompact ? (
          <button
            type="button"
            onClick={handleCycleThemeCompact}
            onMouseEnter={(e) =>
              showCompactTooltip(
                e,
                `${t("Aparência", "Appearance")}: ${themeLabelMap[theme]}`
              )
            }
            onMouseLeave={() => setHoveredTooltip(null)}
            className="h-[36px] w-full rounded-[10px] bg-[var(--segmented-bg)] hover:bg-[var(--fill-hover)] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] transition-colors cursor-pointer"
          >
            <SunMoon className="w-[17px] h-[17px]" />
          </button>
        ) : (
          <div className="flex flex-col gap-[6px]">
            <span className="text-[10px] leading-[13px] font-semibold tracking-[0.04em] text-[var(--label-secondary)] px-[2px]">
              {t("APARÊNCIA", "APPEARANCE")}
            </span>
            <div className="h-[32px] w-full rounded-[16px] bg-[var(--segmented-bg)] p-[3px] flex items-center gap-[2px]">
              {(
                [
                  { id: "light" as ThemeMode, label: "Light" },
                  { id: "dark" as ThemeMode, label: "Dark" },
                  { id: "onyx" as ThemeMode, label: "Black" },
                ] as const
              ).map((opt) => {
                const active = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={(e) => onChangeTheme(opt.id, e)}
                    className={`relative flex-1 h-full rounded-[13px] px-[4px] text-[11.5px] leading-[14px] whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? "text-[var(--label-primary)] font-semibold"
                        : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-theme-pill"
                        transition={motionTokens.indicator}
                        className="absolute inset-0 rounded-[13px] bg-[var(--segmented-active-bg)] shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {updaterSnapshot &&
          (updaterSnapshot.phase === "ready" ||
            updaterSnapshot.phase === "downloading" ||
            updaterSnapshot.phase === "available") && (
            <button
              type="button"
              onClick={() => (onOpenUpdates ? onOpenUpdates() : onNavigate("settings"))}
              onMouseEnter={(e) =>
                showCompactTooltip(
                  e,
                  t(
                    `Atualização ${updaterSnapshot.availableVersion || ""} disponível`,
                    `Update ${updaterSnapshot.availableVersion || ""} available`
                  )
                )
              }
              onMouseLeave={() => setHoveredTooltip(null)}
              className={`w-full rounded-[10px] ${
                isCompact ? "h-[34px] justify-center px-0" : "px-[10px] py-[6px] justify-between"
              } bg-[var(--tint-green)] border border-[var(--green)]/20 text-[var(--green)] text-left flex items-center gap-[6px] text-[11.5px] leading-[14px] font-semibold hover:brightness-105 transition-all cursor-pointer`}
            >
              {!isCompact && (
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
              )}
              <span className="text-[10px] shrink-0">●</span>
            </button>
          )}

        {!isCompact && (
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            className="flex flex-col gap-[2px] pt-[6px] border-t border-[var(--divider)] text-left cursor-pointer"
          >
            <span
              className={`text-[11px] leading-[14px] ${
                dirtyDraft ? "text-[var(--yellow)]" : "text-[var(--profile-ink)]"
              }`}
            >
              ● &nbsp;
              {dirtyDraft
                ? t("Salvando alterações…", "Saving changes…")
                : t("Armazenamento local", "Local storage")}
            </span>
            <span className="text-[10.5px] leading-[13px] text-[var(--label-secondary)] truncate w-full">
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
        )}
      </div>

      {/* Floating Tooltip for Compact Mode */}
      <AnimatePresence>
        {isCompact && hoveredTooltip && (
          <motion.div
            {...motionTokens.tooltip}
            style={{
              top: `${hoveredTooltip.top}px`,
              backdropFilter: "blur(18px)",
            }}
            className="pointer-events-none absolute left-[calc(100%+10px)] -translate-y-1/2 z-50 rounded-[10px] border border-[var(--glass-border)] bg-[var(--glass-bg)] px-[12px] py-[7px] text-[12px] leading-[15px] font-medium text-[var(--label-primary)] shadow-[var(--shadow-popover)] whitespace-nowrap"
          >
            {hoveredTooltip.label}
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
};

export const ForgePageHeader: React.FC<{
  breadcrumb: string;
  rightMeta: string;
  actions?: React.ReactNode;
}> = ({ breadcrumb, rightMeta, actions }) => (
  <div className="flex items-center justify-between gap-[16px] min-h-[var(--density-header-h)] py-[var(--density-card-py)] px-[var(--density-page-px)] shrink-0 min-w-0 text-[12px] leading-[15px] text-[var(--label-secondary)]">
    <span className="uppercase whitespace-pre truncate min-w-0 flex-1">{breadcrumb}</span>
    {rightMeta && <span className="whitespace-pre shrink-0">{rightMeta}</span>}
    {actions && (
      <div className="flex items-center justify-end flex-wrap gap-[8px] min-w-0">{actions}</div>
    )}
  </div>
);

export const ForgeFooterBar: React.FC<{
  leftMeta: string;
  children: React.ReactNode;
}> = ({ leftMeta, children }) => (
  <footer className="h-[var(--density-footer-h)] w-full shrink-0 min-w-0 bg-[var(--fill-tertiary)] border-t border-[var(--divider)] px-[var(--density-page-px)] flex items-center justify-between gap-[16px]">
    <span className="text-[12px] leading-[15px] uppercase text-[var(--label-secondary)] whitespace-pre truncate min-w-0 flex-1">
      {leftMeta}
    </span>
    <div className="flex items-center gap-[12px] shrink-0">{children}</div>
  </footer>
);

/**
 * Standard dialog. The body scrolls; `footer` stays pinned below it so primary actions
 * never scroll out of view. Use `dismissible={false}` while an action is running.
 */
export const ForgeModal: React.FC<{
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  dismissible?: boolean;
}> = ({ open, onClose, children, footer, maxWidth = "max-w-[560px]", dismissible = true }) => {
  const motionTokens = useMotionTokens();
  const onCloseRef = useLatestRef(onClose);
  const dismissibleRef = useLatestRef(dismissible);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissibleRef.current) onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCloseRef, dismissibleRef]);

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="forge-modal-backdrop"
          {...motionTokens.backdrop}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-[24px]"
          style={{ backdropFilter: "blur(6px)" }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && dismissible) onClose();
          }}
        >
          <motion.div
            {...motionTokens.dialog}
            role="dialog"
            aria-modal="true"
            className={`w-full ${maxWidth} max-h-[calc(100vh-48px)] overflow-hidden rounded-[16px] border border-[var(--divider)] forge-ambient-window shadow-[var(--shadow-popover)] flex flex-col`}
          >
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-[30px] flex flex-col gap-[18px]">
              {children}
            </div>
            {footer && (
              <div className="shrink-0 px-[30px] py-[16px] border-t border-[var(--divider)] flex items-center justify-end gap-[10px]">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") {
    return content;
  }
  return createPortal(content, document.body);
};

export interface ForgeConfirmDialogProps {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmation for destructive or irreversible actions. */
export const ForgeConfirmDialog: React.FC<ForgeConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  tone = "danger",
  busy = false,
  onConfirm,
  onCancel,
}) => (
  <ForgeModal
    open={open}
    onClose={onCancel}
    dismissible={!busy}
    maxWidth="max-w-[460px]"
    footer={
      <>
        <ForgeButton variant="ghost" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </ForgeButton>
        <ForgeButton variant={tone} disabled={busy} onClick={onConfirm}>
          {busy && <Loader2 className="w-[14px] h-[14px] animate-spin" />}
          {confirmLabel}
        </ForgeButton>
      </>
    }
  >
    <h2 className="text-[18px] leading-[23px] font-bold text-[var(--label-primary)] m-0">{title}</h2>
    <div className="text-[13px] leading-[19px] text-[var(--label-secondary)]">{message}</div>
  </ForgeModal>
);

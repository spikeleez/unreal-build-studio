import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Check, Plus, SunMoon, X } from "lucide-react";
import { useLatestRef } from "../hooks/useLatestRef";
import { useMotionTokens } from "./motion/MotionPreference";
import {
  ForgeIconBell,
  ForgeIconCode,
  ForgeIconCollapse,
  ForgeIconEngine,
  ForgeIconFolder,
  ForgeIconGit,
  ForgeIconHistory,
  ForgeIconAutomation,
  ForgeIconOverview,
  ForgeIconProfiles,
  ForgeIconSearch,
  ForgeIconSettings,
  ForgeIconSteam,
  ForgeIconUser,
} from "./ForgeIcons";
import type {
  AppUpdaterSnapshot,
  BuildProfile,
  DiskVolumeInfo,
  EngineInstallation,
  SidebarMode,
  ThemeMode,
} from "../types/models";
import { formatBytes, getAccentMeta, resolveEngineForProfile } from "../utils/format";
import { useI18n } from "../i18n";
import windowIconUrl from "../assets/window-icon.png";

export type ScreenId =
  | "welcome"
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
  | "notifications"
  | "review"
  | "run"
  | "failure"
  | "cancelled"
  | "history"
  | "build_details"
  | "automation"
  | "profiles"
  | "export_profile"
  | "user_profile"
  | "settings";

export const ForgeCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  highlighted?: boolean;
}> = ({ children, className = "", highlighted = false }) => (
  <div
    className={`min-w-0 rounded-[12px] border border-solid p-[24px] transition-colors ${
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
      ? "h-[32px] px-[13px] rounded-[10px] text-[12px] leading-[15px]"
      : "h-[40px] px-[16px] rounded-[12px] text-[13px] leading-[16px]";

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
    className={`flex h-[40px] w-full items-center gap-[10px] rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-input)] px-[16px] shadow-[var(--shadow-control)] focus-within:border-[var(--profile-accent)] transition-colors ${className}`}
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
      className={`flex h-[40px] w-full items-center gap-[10px] rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-input)] px-[14px] shadow-[var(--shadow-control)] focus-within:border-[var(--profile-accent)] transition-colors ${className}`}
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
      className={`h-[40px] w-full appearance-none rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-control)] shadow-[var(--shadow-control)] pl-[16px] pr-[36px] text-[13px] leading-[16px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-accent)] cursor-pointer transition-colors disabled:opacity-50 ${className}`}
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
}> = ({ centerText, isRunning, onRequestClose }) => {
  const { t } = useI18n();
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

const PRIMARY_NAV: NavEntry[] = [
  { id: "overview", pt: "Visão geral", en: "Overview", icon: ForgeIconOverview },
  { id: "source", pt: "Código-fonte", en: "Source code", icon: ForgeIconCode },
  { id: "version", pt: "Versionamento", en: "Versioning", icon: ForgeIconGit },
  { id: "unreal", pt: "Unreal Engine", en: "Unreal Engine", icon: ForgeIconEngine },
  { id: "output", pt: "Saída e arquivos", en: "Output & files", icon: ForgeIconFolder },
  { id: "steam", pt: "Steam", en: "Steam", icon: ForgeIconSteam },
  { id: "notifications", pt: "Notificações", en: "Notifications", icon: ForgeIconBell },
  { id: "history", pt: "Histórico", en: "History", icon: ForgeIconHistory },
  { id: "automation", pt: "Fila e agendamentos", en: "Queue & schedules", icon: ForgeIconAutomation },
];

const SECONDARY_NAV: NavEntry[] = [
  { id: "profiles", pt: "Perfis de projeto", en: "Project profiles", icon: ForgeIconProfiles },
  { id: "user_profile", pt: "Perfil do usuário", en: "User profile", icon: ForgeIconUser },
  { id: "settings", pt: "Configurações", en: "Settings", icon: ForgeIconSettings },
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
  sidebarMode: SidebarMode;
  onToggleSidebarMode: () => void;
  authorDisplayName: string;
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
  sidebarMode,
  onToggleSidebarMode,
  authorDisplayName,
  diskInfo,
  appVersion,
  dirtyDraft,
  updaterSnapshot,
  onOpenUpdates,
}) => {
  const { t } = useI18n();
  const motionTokens = useMotionTokens();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoveredTooltip, setHoveredTooltip] = useState<{
    label: string;
    top: number;
  } | null>(null);
  const menuAnchorRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);

  const isCompact = sidebarMode === "compact";

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuAnchorRef.current && !menuAnchorRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpen]);

  useEffect(() => {
    setHoveredTooltip(null);
  }, [isCompact, screen]);

  const resolvedEngine = activeProfile
    ? resolveEngineForProfile(activeProfile, engines, projectAssociation)
    : null;
  const activeEngineLabel = resolvedEngine?.version || projectAssociation || "UE —";

  const isNavActive = (id: ScreenId): boolean => {
    if (screen === id) return true;
    if (id === "unreal" && (screen === "maps" || screen === "advanced")) return true;
    if (id === "steam" && (screen === "depots" || screen === "steam_guard")) return true;
    if (id === "history" && screen === "build_details") return true;
    if (id === "profiles" && screen === "export_profile") return true;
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

  const userInitial = (authorDisplayName.trim()[0] || "U").toUpperCase();
  const displayNick = authorDisplayName.trim() || t("Desenvolvedor", "Developer");

  const renderNavItem = (item: NavEntry) => {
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
        className={`relative h-[42px] w-full rounded-[12px] flex items-center ${
          isCompact ? "justify-center px-0" : "px-[12px] gap-[12px]"
        } text-left cursor-pointer transition-colors duration-150 ${
          active ? "" : "hover:bg-[var(--fill-tertiary)]"
        }`}
      >
        {active && (
          <motion.span
            layoutId="sidebar-nav-pill"
            transition={motionTokens.indicator}
            className="absolute inset-0 rounded-[12px] forge-tab-active"
          />
        )}
        <span
          className={`relative z-10 shrink-0 transition-colors ${
            active ? "text-[var(--profile-ink)]" : "text-[var(--label-secondary)]"
          }`}
        >
          <IconComp className="w-[20px] h-[20px]" />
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
    light: t("Claro", "Light"),
    dark: t("Cinza", "Gray"),
    onyx: t("Escuro", "Dark"),
  };

  return (
    <aside
      ref={asideRef}
      className={`no-select relative z-20 ${
        isCompact ? "w-[78px] px-[14px]" : "w-[240px] px-[18px]"
      } h-full shrink-0 bg-[var(--fill-tertiary)] border-r border-[var(--divider)] flex flex-col gap-[12px] pt-[18px] pb-[18px] transition-[width,padding] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]`}
    >
      {/* Top Row: User Greeting + Collapse/Expand Toggle */}
      <div
        className={`flex items-center ${
          isCompact ? "justify-center" : "justify-between gap-[8px]"
        }`}
      >
        {!isCompact && (
          <button
            type="button"
            onClick={() => onNavigate("user_profile")}
            className="flex items-center gap-[10px] min-w-0 flex-1 py-[4px] px-[6px] -ml-[6px] rounded-[12px] hover:bg-[var(--fill-tertiary)] transition-colors cursor-pointer text-left"
            title={t("Editar perfil do usuário", "Edit user profile")}
          >
            <span className="h-[28px] w-[28px] rounded-[9px] forge-btn-primary flex items-center justify-center text-[12px] font-bold shrink-0">
              {userInitial}
            </span>
            <span className="flex flex-col min-w-0">
              <span className="text-[11px] leading-[13px] text-[var(--label-secondary)] truncate">
                {t("Olá,", "Hi,")}
              </span>
              <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] truncate">
                {displayNick}
              </span>
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleSidebarMode}
          onMouseEnter={(e) =>
            showCompactTooltip(
              e,
              t("Expandir barra lateral", "Expand sidebar")
            )
          }
          onMouseLeave={() => setHoveredTooltip(null)}
          title={
            isCompact
              ? t("Expandir barra lateral", "Expand sidebar")
              : t("Recolher barra lateral", "Collapse sidebar")
          }
          className={`h-[40px] ${
            isCompact ? "w-full" : "w-[40px]"
          } shrink-0 rounded-[12px] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] border border-[var(--divider)] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] transition-colors cursor-pointer`}
        >
          <ForgeIconCollapse className="w-[20px] h-[20px]" collapsed={isCompact} />
        </button>
      </div>

      {/* Active Profile Card + Popover Menu */}
      <div className="relative" ref={menuAnchorRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          onMouseEnter={(e) =>
            showCompactTooltip(
              e,
              activeProfile
                ? `${activeProfile.name} (${t("Trocar perfil", "Switch profile")})`
                : t("Selecionar perfil", "Select profile")
            )
          }
          onMouseLeave={() => setHoveredTooltip(null)}
          className={`w-full rounded-[12px] border border-solid forge-card-highlighted ${
            isCompact
              ? "h-[42px] flex items-center justify-center p-0"
              : "p-[12px] flex flex-col gap-[4px] items-start"
          } text-left cursor-pointer hover:brightness-105 active:scale-[0.985] transition-[transform,filter,background-color] duration-150`}
        >
          <span
            className={`${
              isCompact ? "h-[12px] w-[12px]" : "h-[8px] w-[8px]"
            } rounded-full shrink-0 forge-progress-gradient shadow-sm`}
          />
          {!isCompact && (
            <>
              <span className="w-full truncate text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
                {activeProfile?.name || t("Nenhum perfil ativo", "No active profile")}
              </span>
              <span className="w-full flex items-center justify-between text-[12px] leading-[15px] text-[var(--label-secondary)]">
                <span className="truncate">
                  {activeProfile
                    ? `${activeProfile.unrealConfig.configuration} · UE ${activeEngineLabel}`
                    : t("Crie seu primeiro projeto", "Create your first project")}
                </span>
                <ChevronDown
                  className={`w-[13px] h-[13px] shrink-0 transition-transform duration-200 ${
                    menuOpen ? "rotate-180" : ""
                  }`}
                />
              </span>
            </>
          )}
        </button>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              {...motionTokens.popover}
              className={`absolute ${
                isCompact ? "left-[calc(100%+10px)] top-0" : "left-0 top-[calc(100%+8px)]"
              } z-50 w-[272px] rounded-[16px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] p-[10px] flex flex-col gap-[4px]`}
              style={{ backdropFilter: "blur(24px)", transformOrigin: "top left" }}
            >
              <p className="px-[10px] py-[4px] text-[11px] leading-[14px] font-semibold uppercase tracking-[0.04em] text-[var(--label-secondary)] m-0">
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
                      className={`w-full rounded-[10px] px-[10px] py-[8px] flex items-center gap-[10px] text-left cursor-pointer transition-colors ${
                        isCur
                          ? "bg-[var(--fill-primary)]"
                          : "hover:bg-[var(--fill-tertiary)]"
                      }`}
                    >
                      <span
                        className="h-[9px] w-[9px] rounded-full shrink-0"
                        style={{
                          backgroundImage: `linear-gradient(135deg, ${acc.hex}, ${acc.hexEnd})`,
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="truncate text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] m-0">
                          {p.name}
                        </p>
                        <p className="truncate text-[11px] leading-[14px] text-[var(--label-secondary)] m-0">
                          {p.unrealConfig.configuration} · {p.unrealConfig.platform} · UE{" "}
                          {eng?.version || "auto"}
                        </p>
                      </div>
                      {isCur && (
                        <Check className="w-[14px] h-[14px] text-[var(--profile-ink)] shrink-0" />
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
                className="w-full rounded-[10px] px-[10px] py-[8px] flex items-center gap-[8px] text-[13px] leading-[16px] font-semibold text-[var(--profile-ink)] hover:bg-[var(--fill-tertiary)] cursor-pointer transition-colors"
              >
                <Plus className="w-[14px] h-[14px]" />
                {t("Novo perfil", "New profile")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onNavigate("profiles");
                }}
                className="w-full rounded-[10px] px-[10px] py-[8px] text-left text-[12px] leading-[15px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-tertiary)] cursor-pointer transition-colors"
              >
                {t("Gerenciar perfis de projeto…", "Manage project profiles…")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Navigation scrolls on short windows so the footer stays reachable */}
      <div
        className="flex-1 min-h-0 flex flex-col gap-[10px] overflow-y-auto overflow-x-hidden overscroll-contain -mx-[6px] px-[6px] pt-[6px]"
        onScroll={() => setHoveredTooltip(null)}
      >
        <nav className="flex flex-col gap-[4px]">
          {PRIMARY_NAV.map(renderNavItem)}
        </nav>

        <div className="mt-auto flex flex-col gap-[4px] pt-[8px]">
          {SECONDARY_NAV.map(renderNavItem)}
        </div>
      </div>

      {/* Theme Switcher + Update + Storage */}
      <div className="shrink-0 flex flex-col gap-[10px]">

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
            className="h-[40px] w-full rounded-[12px] bg-[var(--segmented-bg)] hover:bg-[var(--fill-hover)] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] transition-colors cursor-pointer"
          >
            <SunMoon className="w-[18px] h-[18px]" />
          </button>
        ) : (
          <div className="flex flex-col gap-[8px] pt-[12px] border-t border-[var(--divider)]">
            <span className="text-[11px] leading-[14px] font-semibold tracking-[0.04em] text-[var(--label-secondary)] px-[2px]">
              {t("APARÊNCIA", "APPEARANCE")}
            </span>
            <div className="h-[36px] w-full rounded-[18px] bg-[var(--segmented-bg)] p-[4px] flex items-center gap-[2px]">
              {(
                [
                  { id: "light" as ThemeMode, pt: "Claro", en: "Light" },
                  { id: "dark" as ThemeMode, pt: "Cinza", en: "Gray" },
                  { id: "onyx" as ThemeMode, pt: "Escuro", en: "Dark" },
                ] as const
              ).map((opt) => {
                const active = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={(e) => onChangeTheme(opt.id, e)}
                    className={`relative flex-1 h-full rounded-[14px] px-[4px] text-[12px] leading-[15px] whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? "text-[var(--label-primary)] font-semibold"
                        : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-theme-pill"
                        transition={motionTokens.indicator}
                        className="absolute inset-0 rounded-[14px] bg-[var(--segmented-active-bg)] shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{t(opt.pt, opt.en)}</span>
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
              className={`w-full rounded-[12px] ${
                isCompact ? "h-[36px] justify-center px-0" : "px-[12px] py-[8px] justify-between"
              } bg-[var(--tint-green)] border border-[var(--green)]/20 text-[var(--green)] text-left flex items-center gap-[6px] text-[12px] leading-[15px] font-semibold hover:brightness-105 transition-all cursor-pointer`}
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
            onClick={() => onNavigate("output")}
            className="flex flex-col gap-[4px] pt-[12px] border-t border-[var(--divider)] text-left cursor-pointer"
          >
            <span
              className={`text-[12px] leading-[15px] ${
                dirtyDraft ? "text-[var(--yellow)]" : "text-[var(--profile-ink)]"
              }`}
            >
              ● &nbsp;
              {dirtyDraft
                ? t("Salvando alterações…", "Saving changes…")
                : t("Armazenamento local", "Local storage")}
            </span>
            <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] truncate w-full">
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
  title: string;
  subtitle: string;
}> = ({ breadcrumb, rightMeta, title, subtitle }) => (
  <div className="flex flex-col gap-[6px] pt-[26px] pb-[22px] px-[40px] shrink-0 min-w-0">
    <div className="flex items-start justify-between gap-[16px] min-w-0 text-[12px] leading-[15px] text-[var(--label-secondary)]">
      <span className="uppercase whitespace-pre truncate min-w-0 flex-1">{breadcrumb}</span>
      <span className="whitespace-pre shrink-0">{rightMeta}</span>
    </div>
    <h1 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)] m-0">
      {title}
    </h1>
    <p className="text-[13px] leading-[16px] font-normal text-[var(--label-secondary)] m-0">
      {subtitle}
    </p>
  </div>
);

export const ForgeFooterBar: React.FC<{
  leftMeta: string;
  children: React.ReactNode;
}> = ({ leftMeta, children }) => (
  <footer className="h-[76px] w-full shrink-0 min-w-0 bg-[var(--fill-tertiary)] border-t border-[var(--divider)] px-[40px] flex items-center justify-between gap-[16px]">
    <span className="text-[12px] leading-[15px] uppercase text-[var(--label-secondary)] whitespace-pre truncate min-w-0 flex-1">
      {leftMeta}
    </span>
    <div className="flex items-center gap-[12px] shrink-0">{children}</div>
  </footer>
);

export const ForgeModal: React.FC<{
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, children, maxWidth = "max-w-[560px]" }) => {
  const motionTokens = useMotionTokens();
  const onCloseRef = useLatestRef(onClose);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCloseRef]);

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="forge-modal-backdrop"
          {...motionTokens.backdrop}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-[24px]"
          style={{ backdropFilter: "blur(6px)" }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            {...motionTokens.dialog}
            role="dialog"
            aria-modal="true"
            className={`w-full ${maxWidth} max-h-[calc(100vh-48px)] overflow-y-auto overscroll-contain rounded-[16px] border border-[var(--divider)] forge-ambient-window p-[30px] shadow-[var(--shadow-popover)] flex flex-col gap-[18px]`}
          >
            {children}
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

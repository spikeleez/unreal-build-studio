import React from "react";

export type TrayButtonVariant = "primary" | "secondary" | "danger";

const BUTTON_VARIANT_CLASSES: Record<TrayButtonVariant, string> = {
  primary: "forge-btn-primary hover:brightness-105 active:brightness-95",
  secondary:
    "bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)] border border-[var(--border-control)] text-[var(--label-primary)]",
  danger:
    "bg-[var(--tint-red)] hover:brightness-110 border border-[var(--red)]/25 text-[var(--red)]",
};

export const TrayButton: React.FC<{
  variant?: TrayButtonVariant;
  icon?: React.ReactNode;
  label: string;
  title?: string;
  disabled?: boolean;
  className?: string;
  onClick: () => void;
}> = ({ variant = "secondary", icon, label, title, disabled, className = "", onClick }) => (
  <button
    type="button"
    title={title}
    disabled={disabled}
    onClick={onClick}
    className={`h-[28px] px-[10px] rounded-[8px] inline-flex items-center justify-center gap-[6px] text-[12px] leading-[14px] font-semibold cursor-pointer transition-all disabled:opacity-45 disabled:cursor-not-allowed ${BUTTON_VARIANT_CLASSES[variant]} ${className}`}
  >
    {icon}
    <span className="truncate">{label}</span>
  </button>
);

export const TrayIconButton: React.FC<{
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, active, onClick, children }) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={active}
    title={label}
    onClick={onClick}
    className={`w-[24px] h-[24px] rounded-[6px] flex items-center justify-center cursor-pointer transition-colors ${
      active
        ? "text-[var(--profile-ink)] bg-[var(--profile-tint)]"
        : "text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)]"
    }`}
  >
    {children}
  </button>
);

export const TrayMenuRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  rightText?: string | null;
  tone?: "default" | "success";
  disabled?: boolean;
  onClick: () => void;
}> = ({ icon, label, rightText, tone = "default", disabled, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="w-full h-[28px] flex items-center gap-[8px] px-[8px] rounded-[7px] text-left transition-colors cursor-pointer hover:bg-[var(--fill-hover)] active:bg-[var(--fill-primary)] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
  >
    <span
      className={`w-[14px] h-[14px] shrink-0 flex items-center justify-center ${
        tone === "success" ? "text-[var(--green)]" : "text-[var(--label-secondary)]"
      }`}
    >
      {icon}
    </span>
    <span className="flex-1 min-w-0 text-[12px] leading-[14px] font-medium text-[var(--label-primary)] truncate">
      {label}
    </span>
    {rightText && (
      <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] shrink-0 truncate max-w-[45%]">
        {rightText}
      </span>
    )}
  </button>
);

export const TrayDivider: React.FC = () => <div className="h-px bg-[var(--divider)] mx-[2px]" />;

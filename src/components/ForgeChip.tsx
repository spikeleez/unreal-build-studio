import React from "react";
import { ChevronDown } from "lucide-react";

export type ForgeChipTone = "default" | "accent" | "warning" | "danger" | "muted";

export interface ForgeChipProps {
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** Tooltip and accessible name: says what the chip is and what a click does. */
  label: string;
  tone?: ForgeChipTone;
  /** Shows the arrow of chips that open a popover. */
  caret?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

const TONE_CLASS: Record<ForgeChipTone, string> = {
  default:
    "bg-[var(--fill-primary)] text-[var(--label-primary)] hover:bg-[var(--fill-selected)]",
  accent:
    "bg-[var(--fill-selected)] text-[var(--label-primary)] hover:bg-[var(--surface-control-hover)]",
  warning:
    "bg-[var(--tint-yellow)] text-[var(--yellow)] hover:bg-[var(--yellow)]/25",
  danger:
    "bg-[var(--tint-red)] text-[var(--red)] hover:bg-[var(--red)]/25",
  muted:
    "bg-[var(--fill-tertiary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)]",
};

/** One setting of the next build: shows its value and opens the place that changes it. */
export const ForgeChip: React.FC<ForgeChipProps> = ({
  icon,
  children,
  onClick,
  label,
  tone = "default",
  caret = false,
  expanded = false,
  disabled = false,
  ref,
}) => (
  <button
    ref={ref}
    type="button"
    title={label}
    aria-label={label}
    aria-haspopup={caret ? "dialog" : undefined}
    aria-expanded={caret ? expanded : undefined}
    disabled={disabled}
    onClick={onClick}
    className={`h-[28px] max-w-[220px] min-w-0 rounded-[9px] pl-[8px] ${
      caret ? "pr-[6px]" : "pr-[10px]"
    } inline-flex items-center gap-[6px] text-[12px] leading-[16px] font-medium cursor-pointer transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed ${TONE_CLASS[tone]}`}
  >
    <span className="shrink-0 flex items-center opacity-75">{icon}</span>
    <span className="min-w-0 truncate">{children}</span>
    {caret && (
      <ChevronDown
        className={`w-[12px] h-[12px] shrink-0 opacity-60 transition-transform duration-150 ${
          expanded ? "rotate-180" : ""
        }`}
      />
    )}
  </button>
);

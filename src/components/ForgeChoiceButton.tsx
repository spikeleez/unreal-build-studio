import React from "react";
import { ActiveIndicator } from "./MotionPrimitives";

export type ForgeChoiceVariant = "ghost" | "outlined" | "surface";

const INACTIVE_CLASS: Record<ForgeChoiceVariant, string> = {
  ghost: "border-transparent text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-primary)]",
  outlined:
    "border-[var(--divider)] bg-[var(--surface-control)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]",
  surface: "border-transparent text-[var(--label-secondary)] hover:text-[var(--label-primary)]",
};

const ACTIVE_CLASS: Record<ForgeChoiceVariant, string> = {
  ghost: "border-transparent text-[var(--profile-ink)]",
  outlined: "border-transparent text-[var(--profile-ink)]",
  surface: "border-transparent text-[var(--label-primary)]",
};

const INDICATOR_CLASS: Record<ForgeChoiceVariant, string> = {
  ghost: "forge-tab-active",
  outlined: "forge-tab-active",
  surface: "bg-[var(--fill-primary)] border border-[var(--profile-border)] shadow-sm",
};

/**
 * Selectable option for tab strips, segmented groups and chip lists. Selection is drawn by
 * an indicator layer instead of swapping the button's own background, so the label never
 * changes size and the highlight fades or slides instead of flashing. Pass the same
 * `indicatorId` to every option of a single-choice group to make the highlight slide.
 */
export const ForgeChoiceButton: React.FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  indicatorId?: string;
  variant?: ForgeChoiceVariant;
  className?: string;
  title?: string;
  disabled?: boolean;
  role?: "tab" | "radio" | "checkbox";
}> = ({
  active,
  onClick,
  children,
  indicatorId,
  variant = "ghost",
  className = "",
  title,
  disabled = false,
  role,
}) => {
  const indicatorClass = `absolute inset-0 rounded-[inherit] pointer-events-none ${INDICATOR_CLASS[variant]}`;
  return (
    <button
      type="button"
      role={role}
      aria-selected={role === "tab" ? active : undefined}
      aria-checked={role === "radio" || role === "checkbox" ? active : undefined}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`relative border cursor-pointer transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed ${
        active ? ACTIVE_CLASS[variant] : INACTIVE_CLASS[variant]
      } ${className}`}
    >
      {active &&
        (indicatorId ? (
          <ActiveIndicator layoutId={indicatorId} className={indicatorClass} />
        ) : (
          <span aria-hidden="true" className={`${indicatorClass} forge-choice-fade-in`} />
        ))}
      <span className="relative z-10 inline-flex items-center justify-center gap-[inherit] min-w-0">
        {children}
      </span>
    </button>
  );
};

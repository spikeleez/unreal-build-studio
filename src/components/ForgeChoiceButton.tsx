import React from "react";

export type ForgeChoiceVariant = "ghost" | "outlined" | "surface";

const INACTIVE_CLASS: Record<ForgeChoiceVariant, string> = {
  ghost: "border-transparent text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)]",
  outlined:
    "border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)]",
  surface: "border-transparent text-[var(--label-secondary)] hover:text-[var(--label-primary)]",
};

const ACTIVE_CLASS: Record<ForgeChoiceVariant, string> = {
  ghost: "border-transparent text-[var(--label-primary)]",
  outlined: "border-transparent text-[var(--label-primary)]",
  surface: "border-transparent text-[var(--label-primary)]",
};

const INDICATOR_CLASS: Record<ForgeChoiceVariant, string> = {
  ghost: "forge-tab-active",
  outlined: "forge-tab-active",
  surface: "bg-[var(--segmented-active-bg)] border border-[var(--divider)]",
};

/**
 * Selectable option for tab strips, segmented groups and chip lists. Selection is drawn by a
 * layer that fades in instead of swapping the button's own background, so the label never
 * changes size and nothing flashes.
 */
export const ForgeChoiceButton: React.FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  variant?: ForgeChoiceVariant;
  className?: string;
  title?: string;
  disabled?: boolean;
  role?: "tab" | "radio" | "checkbox";
}> = ({
  active,
  onClick,
  children,
  variant = "ghost",
  className = "",
  title,
  disabled = false,
  role,
}) => {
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
      {active && (
        <span
          aria-hidden="true"
          className={`absolute inset-0 rounded-[inherit] pointer-events-none forge-choice-fade-in ${INDICATOR_CLASS[variant]}`}
        />
      )}
      <span className="relative z-10 inline-flex items-center justify-center gap-[inherit] min-w-0">
        {children}
      </span>
    </button>
  );
};

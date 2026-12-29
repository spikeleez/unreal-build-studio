import React from "react";

export interface ForgeIconButtonProps {
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
  active?: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  size?: "sm" | "md";
  ariaHasPopup?: "menu" | "dialog";
  ref?: React.Ref<HTMLButtonElement>;
}

/** Square button for a single glyph. `label` is its tooltip and its accessible name. */
export const ForgeIconButton: React.FC<ForgeIconButtonProps> = ({
  label,
  onClick,
  children,
  active = false,
  dimmed = false,
  disabled = false,
  size = "md",
  ariaHasPopup,
  ref,
}) => (
  <button
    ref={ref}
    type="button"
    title={label}
    aria-label={label}
    aria-haspopup={ariaHasPopup}
    aria-expanded={ariaHasPopup ? active : undefined}
    disabled={disabled}
    onClick={onClick}
    className={`${
      size === "sm" ? "h-[26px] w-[26px] rounded-[8px]" : "h-[30px] w-[30px] rounded-[9px]"
    } shrink-0 flex items-center justify-center cursor-pointer transition-colors duration-150 disabled:opacity-35 disabled:cursor-not-allowed ${
      active
        ? "bg-[var(--fill-selected)] text-[var(--label-primary)]"
        : "text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)]"
    } ${dimmed ? "opacity-40" : ""}`}
  >
    {children}
  </button>
);

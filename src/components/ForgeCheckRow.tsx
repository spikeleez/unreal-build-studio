import React from "react";
import { ForgeCheckboxMark } from "./ForgeUI";

export interface ForgeCheckRowProps {
  title: string;
  detail: string;
  /** Short note at the right edge. */
  tag?: string;
  icon?: React.ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** Row of a list where the whole line is the checkbox. */
export const ForgeCheckRow: React.FC<ForgeCheckRowProps> = ({
  title,
  detail,
  tag,
  icon,
  checked,
  disabled = false,
  onChange,
}) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="w-full min-h-[50px] px-[14px] py-[8px] flex items-center gap-[12px] text-left cursor-pointer first:rounded-t-[12px] last:rounded-b-[12px] hover:bg-[var(--fill-primary)] transition-colors disabled:opacity-50 disabled:pointer-events-none group"
  >
    <ForgeCheckboxMark checked={checked} />
    {icon && (
      <span className="shrink-0 flex items-center text-[var(--label-secondary)]">{icon}</span>
    )}
    <span className="min-w-0 flex-1 flex flex-col gap-[2px]">
      <span
        title={title}
        className="truncate text-[13px] leading-[17px] font-medium text-[var(--label-primary)]"
      >
        {title}
      </span>
      <span
        title={detail}
        className="truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]"
      >
        {detail}
      </span>
    </span>
    {tag && (
      <span className="shrink-0 text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
        {tag}
      </span>
    )}
  </button>
);

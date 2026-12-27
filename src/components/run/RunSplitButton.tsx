import React from "react";
import { ChevronDown } from "lucide-react";

export interface RunSplitButtonProps {
  icon: React.ReactNode;
  label: string;
  /** What a click uses, readable without hovering. */
  detail?: string;
  title: string;
  primary?: boolean;
  onRun: () => void;
  /** Icon of the second half. An arrow by default. */
  optionsIcon?: React.ReactNode;
  optionsLabel: string;
  optionsOpen?: boolean;
  optionsRef?: React.Ref<HTMLButtonElement>;
  onOptions: () => void;
}

const TONE = {
  primary: {
    group: "forge-btn-primary border-transparent",
    half: "hover:bg-black/10 active:bg-black/15",
    detail: "opacity-75",
    divider: "bg-current opacity-20",
  },
  secondary: {
    group:
      "bg-[var(--surface-control)] border-[var(--border-control)] text-[var(--label-primary)] shadow-[var(--shadow-control)]",
    half: "hover:bg-[var(--fill-hover)] active:bg-[var(--fill-primary)]",
    detail: "text-[var(--label-secondary)]",
    divider: "bg-[var(--divider-strong)]",
  },
};

/** One click runs. The other half holds the choices that click uses. */
export const RunSplitButton: React.FC<RunSplitButtonProps> = ({
  icon,
  label,
  detail,
  title,
  primary = false,
  onRun,
  optionsIcon,
  optionsLabel,
  optionsOpen,
  optionsRef,
  onOptions,
}) => {
  const tone = TONE[primary ? "primary" : "secondary"];
  return (
    <div
      role="group"
      aria-label={label}
      className={`h-[36px] max-w-full min-w-0 inline-flex items-stretch rounded-[11px] border ${tone.group}`}
    >
      <button
        type="button"
        title={title}
        onClick={onRun}
        className={`min-w-0 rounded-l-[10px] pl-[12px] pr-[10px] inline-flex items-center gap-[8px] text-[13px] leading-[16px] cursor-pointer transition-colors duration-150 ${tone.half}`}
      >
        <span className="shrink-0 flex items-center">{icon}</span>
        <span className="shrink-0 font-semibold whitespace-nowrap">{label}</span>
        {detail && (
          <span className={`min-w-0 truncate text-[12px] font-medium ${tone.detail}`}>{detail}</span>
        )}
      </button>
      <span aria-hidden="true" className={`my-[8px] w-px shrink-0 ${tone.divider}`} />
      <button
        ref={optionsRef}
        type="button"
        title={optionsLabel}
        aria-label={optionsLabel}
        aria-haspopup="dialog"
        aria-expanded={optionsOpen}
        onClick={onOptions}
        className={`w-[30px] shrink-0 rounded-r-[10px] flex items-center justify-center cursor-pointer transition-colors duration-150 ${tone.half}`}
      >
        {optionsIcon ?? (
          <ChevronDown
            className={`w-[14px] h-[14px] transition-transform duration-150 ${
              optionsOpen ? "rotate-180" : ""
            }`}
          />
        )}
      </button>
    </div>
  );
};

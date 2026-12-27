import React from "react";

export interface ChoicePill<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  title?: string;
}

/** Single choice with every option in sight. Wraps instead of squeezing the labels. */
export const ChoicePills = <T extends string>({
  label,
  options,
  value,
  onChange,
  children,
}: {
  label: string;
  options: readonly ChoicePill<T>[];
  value: T;
  onChange: (next: T) => void;
  /** Extra control after the last option, such as a field for a value that is not listed. */
  children?: React.ReactNode;
}): React.ReactElement => (
  <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-[6px]">
    {options.map((option) => {
      const selected = option.id === value;
      return (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={selected}
          title={option.title}
          onClick={() => onChange(option.id)}
          className={`h-[30px] max-w-full min-w-0 rounded-[9px] border px-[10px] inline-flex items-center gap-[6px] text-[12px] leading-[16px] font-medium cursor-pointer transition-colors duration-150 ${
            selected
              ? "border-[var(--profile-border)] bg-[var(--profile-soft)] text-[var(--profile-ink)]"
              : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)]"
          }`}
        >
          {option.icon && <span className="shrink-0 flex items-center">{option.icon}</span>}
          <span className="min-w-0 truncate">{option.label}</span>
        </button>
      );
    })}
    {children}
  </div>
);

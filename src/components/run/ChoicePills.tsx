import React from "react";

export interface ChoicePill<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  title?: string;
}

const PillButton: React.FC<{
  option: ChoicePill<string>;
  role: "radio" | "checkbox";
  selected: boolean;
  onClick: () => void;
}> = ({ option, role, selected, onClick }) => (
  <button
    type="button"
    role={role}
    aria-checked={selected}
    title={option.title}
    onClick={onClick}
    className={`h-[30px] max-w-full min-w-0 rounded-[9px] px-[10px] inline-flex items-center gap-[6px] text-[12px] leading-[16px] font-medium cursor-pointer transition-colors duration-150 ${
      selected
        ? "bg-[var(--fill-selected)] text-[var(--label-primary)]"
        : "bg-[var(--fill-tertiary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)]"
    }`}
  >
    {option.icon && <span className="shrink-0 flex items-center">{option.icon}</span>}
    <span className="min-w-0 truncate">{option.label}</span>
  </button>
);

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
    {options.map((option) => (
      <PillButton
        key={option.id}
        option={option}
        role="radio"
        selected={option.id === value}
        onClick={() => onChange(option.id)}
      />
    ))}
    {children}
  </div>
);

/** Like `ChoicePills`, for any number of options, none included. Keeps the order of the options. */
export const MultiChoicePills = <T extends string>({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: readonly ChoicePill<T>[];
  values: readonly string[];
  onChange: (next: T[]) => void;
}): React.ReactElement => (
  <div role="group" aria-label={label} className="flex flex-wrap items-center gap-[6px]">
    {options.map((option) => {
      const selected = values.includes(option.id);
      return (
        <PillButton
          key={option.id}
          option={option}
          role="checkbox"
          selected={selected}
          onClick={() =>
            onChange(
              options
                .map(({ id }) => id)
                .filter((id) => (id === option.id ? !selected : values.includes(id)))
            )
          }
        />
      );
    })}
  </div>
);

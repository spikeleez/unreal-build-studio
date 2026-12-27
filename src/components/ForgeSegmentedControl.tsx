import React from "react";
import { ActiveIndicator } from "./MotionPrimitives";

export interface ForgeSegmentedOption<T extends string | number> {
  id: T;
  label: React.ReactNode;
  title?: string;
}

/** Arrows move the focus and leave the choice to Enter or Space, since choosing may close the place it is in. */
function moveFocus(e: React.KeyboardEvent<HTMLDivElement>): void {
  const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  if (step === 0) return;
  const radios = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
  const current = radios.findIndex((radio) => radio === document.activeElement);
  radios[(current + step + radios.length) % radios.length]?.focus();
  e.preventDefault();
}

export function ForgeSegmentedControl<T extends string | number>({
  layoutId,
  options,
  value,
  onChange,
  label,
  className = "",
}: {
  layoutId: string;
  options: readonly ForgeSegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  /** Accessible name of the group. */
  label?: string;
  className?: string;
}): React.ReactElement {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={moveFocus}
      className={`h-[36px] rounded-[12px] bg-[var(--segmented-bg)] p-[4px] grid grid-flow-col auto-cols-fr gap-[4px] ${className}`}
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={String(option.id)}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.title}
            onClick={() => onChange(option.id)}
            className={`relative min-w-0 h-full px-[10px] rounded-[9px] text-[12px] leading-[15px] whitespace-nowrap cursor-pointer transition-colors ${
              active
                ? "text-[var(--label-primary)] font-semibold"
                : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
            }`}
          >
            {active && (
              <ActiveIndicator
                layoutId={layoutId}
                className="absolute inset-0 rounded-[9px] bg-[var(--segmented-active-bg)] shadow-sm"
              />
            )}
            <span className="relative z-10">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

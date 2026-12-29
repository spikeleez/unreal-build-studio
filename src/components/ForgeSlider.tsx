import React, { useState } from "react";

export interface ForgeSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Follows the number, such as "%" or " px". */
  unit?: string;
  /** Every value on the way, while the handle moves. */
  onDraft?: (value: number) => void;
  /** The value where the handle was released. */
  onCommit: (value: number) => void;
}

export const ForgeSlider: React.FC<ForgeSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 5,
  unit = "%",
  onDraft,
  onCommit,
}) => {
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;

  const change = (next: number) => {
    setDraft(next);
    onDraft?.(next);
  };
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    onCommit(draft);
  };

  return (
    <>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={shown}
        onChange={(e) => change(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="w-[160px] accent-[var(--profile-accent)] cursor-pointer"
      />
      <span className="w-[40px] text-right text-[12px] leading-[16px] tabular-nums text-[var(--label-secondary)]">
        {shown}
        {unit}
      </span>
    </>
  );
};

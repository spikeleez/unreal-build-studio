import React, { useEffect, useRef } from "react";
import { Check, Pipette } from "lucide-react";
import { useLatestRef } from "../../hooks/useLatestRef";
import { useI18n } from "../../i18n";
import type { ParticleSettings } from "../../types/models";
import { DEFAULT_PARTICLE_SETTINGS } from "../particles/particleSettings";

type ColorChoice = Pick<ParticleSettings, "colorMode" | "color">;

const COLORS: readonly { color: string; pt: string; en: string }[] = [
  { color: DEFAULT_PARTICLE_SETTINGS.color, pt: "Laranja", en: "Orange" },
  { color: "#d9a94f", pt: "Amarelo", en: "Yellow" },
  { color: "#7fb069", pt: "Verde", en: "Green" },
  { color: "#5b9bd5", pt: "Azul", en: "Blue" },
  { color: "#9b86e0", pt: "Roxo", en: "Purple" },
  { color: "#e07ab0", pt: "Rosa", en: "Pink" },
  { color: "#a8a69d", pt: "Cinza", en: "Gray" },
];

const RAINBOW_FILL =
  "conic-gradient(#e8604c, #e0b33f, #6fbf5f, #45b5c4, #5f7de8, #b565dc, #e8604c)";

const SWATCH_CLASS =
  "relative w-[26px] h-[26px] shrink-0 rounded-full flex items-center justify-center cursor-pointer outline-offset-2";

const Swatch: React.FC<{ label: string; fill: string; active: boolean; onClick: () => void }> = ({
  label,
  fill,
  active,
  onClick,
}) => (
  <button
    type="button"
    role="radio"
    aria-checked={active}
    aria-label={label}
    title={label}
    onClick={onClick}
    className={SWATCH_CLASS}
    style={{ background: fill }}
  >
    {active && <Check className="w-[14px] h-[14px] text-[#141413]" strokeWidth={3} />}
  </button>
);

export const ParticleColorPicker: React.FC<{
  value: ColorChoice;
  /** Follows the color window while it is open. */
  onDraft: (choice: ColorChoice) => void;
  onCommit: (choice: ColorChoice) => void;
}> = ({ value, onDraft, onCommit }) => {
  const { t } = useI18n();
  const { colorMode, color } = value;
  const isSolid = colorMode === "solid";
  const isCustom = isSolid && !COLORS.some((option) => option.color === color);
  const customLabel = t("Escolher outra cor", "Choose another color");
  const inputRef = useRef<HTMLInputElement>(null);
  const onCommitRef = useLatestRef(onCommit);

  // React's onChange is the native "input". Only the native "change" tells that the color window closed.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const commit = () => onCommitRef.current({ colorMode: "solid", color: input.value });
    input.addEventListener("change", commit);
    return () => input.removeEventListener("change", commit);
  }, [onCommitRef]);

  return (
    <div
      role="radiogroup"
      aria-label={t("Cor", "Color")}
      className="flex flex-wrap items-center gap-[8px]"
    >
      <Swatch
        label={t("RGB, muda sozinha", "RGB, changes by itself")}
        fill={RAINBOW_FILL}
        active={!isSolid}
        onClick={() => onCommit({ colorMode: "rainbow", color })}
      />
      {COLORS.map((option) => (
        <Swatch
          key={option.color}
          label={t(option.pt, option.en)}
          fill={option.color}
          active={isSolid && option.color === color}
          onClick={() => onCommit({ colorMode: "solid", color: option.color })}
        />
      ))}
      <label
        title={customLabel}
        className={`${SWATCH_CLASS} focus-within:outline-2 focus-within:outline-[var(--profile-accent)] ${
          isCustom ? "text-[#141413]" : "bg-[var(--fill-selected)] text-[var(--label-primary)]"
        }`}
        style={isCustom ? { background: color } : undefined}
      >
        {isCustom ? (
          <Check className="w-[14px] h-[14px]" strokeWidth={3} />
        ) : (
          <Pipette className="w-[13px] h-[13px]" />
        )}
        <input
          ref={inputRef}
          type="color"
          aria-label={customLabel}
          value={color}
          onChange={(e) => onDraft({ colorMode: "solid", color: e.target.value })}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </label>
    </div>
  );
};

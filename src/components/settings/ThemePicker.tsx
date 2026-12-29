import React from "react";
import { Check } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { ThemeMode } from "../../types/models";
import { SurfaceSection } from "../surface/ForgeSurface";

interface ThemeOption {
  id: ThemeMode;
  pt: string;
  en: string;
  background: string;
  card: string;
  line: string;
  ink: string;
}

const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: "light",
    pt: "Claro",
    en: "Light",
    background: "#faf9f5",
    card: "#ffffff",
    line: "rgba(20, 20, 19, 0.14)",
    ink: "#141413",
  },
  {
    id: "dark",
    pt: "Escuro",
    en: "Dark",
    background: "#191919",
    card: "#262624",
    line: "rgba(250, 249, 245, 0.12)",
    ink: "#faf9f5",
  },
];

const ACCENT_PREVIEW = "var(--profile-accent)";

/** Miniature of a project card in the colors of the theme. */
const ThemePreview: React.FC<{ option: ThemeOption }> = ({ option }) => (
  <span
    aria-hidden="true"
    className="h-[64px] w-full rounded-[9px] p-[9px] flex items-end"
    style={{ background: option.background, border: `1px solid ${option.line}` }}
  >
    <span
      className="h-[38px] w-full rounded-[7px] px-[9px] flex items-center gap-[8px]"
      style={{ background: option.card, border: `1px solid ${option.line}` }}
    >
      <span className="w-[18px] h-[18px] rounded-[5px] shrink-0" style={{ background: ACCENT_PREVIEW }} />
      <span className="min-w-0 flex-1 flex flex-col gap-[4px]">
        <span
          className="h-[4px] w-[60%] rounded-full opacity-80"
          style={{ background: option.ink }}
        />
        <span
          className="h-[3px] w-[38%] rounded-full opacity-35"
          style={{ background: option.ink }}
        />
      </span>
      <span className="h-[10px] w-[22px] rounded-[4px] shrink-0" style={{ background: ACCENT_PREVIEW }} />
    </span>
  </span>
);

export const ThemePicker: React.FC = () => {
  const { t } = useI18n();
  const { changeTheme, theme } = useWorkspace();

  return (
    <SurfaceSection>
      <div role="radiogroup" aria-label={t("Tema", "Theme")} className="grid grid-cols-2 gap-[10px]">
        {THEME_OPTIONS.map((option) => {
          const active = theme === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => void changeTheme(option.id)}
              className={`rounded-[13px] border p-[8px] flex flex-col gap-[8px] cursor-pointer transition-colors ${
                active
                  ? "border-[var(--label-secondary)] bg-[var(--fill-selected)]"
                  : "border-[var(--divider)] bg-[var(--fill-tertiary)] hover:bg-[var(--fill-hover)]"
              }`}
            >
              <ThemePreview option={option} />
              <span className="px-[4px] pb-[2px] flex items-center justify-between text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)]">
                {t(option.pt, option.en)}
                {active && <Check className="w-[14px] h-[14px] text-[var(--profile-ink)]" />}
              </span>
            </button>
          );
        })}
      </div>
    </SurfaceSection>
  );
};

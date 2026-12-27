import React from "react";
import { Check } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { ThemeMode } from "../../types/models";
import { getAccentMeta, PROFILE_ACCENTS } from "../../utils/format";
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
    background: "#f5f7fb",
    card: "#ffffff",
    line: "rgba(15, 23, 42, 0.14)",
    ink: "#1c1c1e",
  },
  {
    id: "dark",
    pt: "Escuro",
    en: "Dark",
    background: "#1e1e1e",
    card: "#2a2b2f",
    line: "rgba(255, 255, 255, 0.14)",
    ink: "#e6e6e6",
  },
  {
    id: "onyx",
    pt: "Preto",
    en: "Black",
    background: "#050507",
    card: "#111216",
    line: "rgba(255, 255, 255, 0.12)",
    ink: "#ffffff",
  },
];

/** Miniature of a project card in the colors of the theme. */
const ThemePreview: React.FC<{ option: ThemeOption; accent: string }> = ({ option, accent }) => (
  <span
    aria-hidden="true"
    className="h-[64px] w-full rounded-[9px] p-[9px] flex items-end"
    style={{ background: option.background, border: `1px solid ${option.line}` }}
  >
    <span
      className="h-[38px] w-full rounded-[7px] px-[9px] flex items-center gap-[8px]"
      style={{ background: option.card, border: `1px solid ${option.line}` }}
    >
      <span className="w-[18px] h-[18px] rounded-[5px] shrink-0" style={{ background: accent }} />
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
      <span className="h-[10px] w-[22px] rounded-[4px] shrink-0" style={{ background: accent }} />
    </span>
  </span>
);

export const ThemePicker: React.FC = () => {
  const { t } = useI18n();
  const { changeAppAccent, changeTheme, settings, theme } = useWorkspace();
  const accent = getAccentMeta(settings.appAccent);

  return (
    <SurfaceSection>
      <div role="radiogroup" aria-label={t("Tema", "Theme")} className="grid grid-cols-3 gap-[10px]">
        {THEME_OPTIONS.map((option) => {
          const active = theme === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={(e) => void changeTheme(option.id, e)}
              className={`rounded-[13px] border p-[8px] flex flex-col gap-[8px] cursor-pointer transition-colors ${
                active
                  ? "border-[var(--profile-accent)] bg-[var(--profile-soft)]"
                  : "border-[var(--divider)] bg-[var(--fill-tertiary)] hover:bg-[var(--fill-primary)]"
              }`}
            >
              <ThemePreview option={option} accent={accent.hex} />
              <span className="px-[4px] pb-[2px] flex items-center justify-between text-[12.5px] leading-[16px] font-medium text-[var(--label-primary)]">
                {t(option.pt, option.en)}
                {active && <Check className="w-[14px] h-[14px] text-[var(--profile-ink)]" />}
              </span>
            </button>
          );
        })}
      </div>
      <div
        role="radiogroup"
        aria-label={t("Cor do app", "App color")}
        className="flex flex-wrap items-center justify-center gap-[12px] pt-[6px]"
      >
        {PROFILE_ACCENTS.map((option) => {
          const active = option.id === accent.id;
          const label = t(option.label, option.labelEn);
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={label}
              title={label}
              onClick={(e) => void changeAppAccent(option.id, e)}
              className="w-[32px] h-[32px] rounded-full p-[3px] border-2 cursor-pointer transition-colors border-transparent hover:border-[var(--divider-strong)]"
              style={active ? { borderColor: option.hex } : undefined}
            >
              <span
                className="block w-full h-full rounded-full"
                style={{ background: `linear-gradient(135deg, ${option.hex}, ${option.hexEnd})` }}
              />
            </button>
          );
        })}
      </div>
    </SurfaceSection>
  );
};

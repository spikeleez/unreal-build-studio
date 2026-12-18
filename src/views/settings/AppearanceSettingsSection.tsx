import React from "react";
import { Check, Minus, Plus, RotateCcw } from "lucide-react";
import { ForgeButton, ForgeCard, ForgeRadio, ForgeSwitch } from "../../components/ForgeUI";
import { ForgeSegmentedControl, type ForgeSegmentedOption } from "../../components/ForgeSegmentedControl";
import { useI18n } from "../../i18n";
import type {
  AppearanceSettings,
  LayoutDensity,
  MotionLevel,
  ProfileAccentColor,
  TextSize,
  ThemeMode,
} from "../../types/models";

export interface AppearanceControls {
  appearance: AppearanceSettings;
  scaleSteps: readonly number[];
  defaultScalePercent: number;
  theme: ThemeMode;
  appAccent: ProfileAccentColor;
  ambientParticles: boolean;
  onChange: (patch: Partial<AppearanceSettings>) => void;
  onStepScale: (direction: "in" | "out") => void;
  onResetScale: () => void;
  onChangeTheme: (theme: ThemeMode, ev?: React.MouseEvent<HTMLButtonElement>) => void;
  onChangeAppAccent: (
    accent: ProfileAccentColor,
    ev?: React.MouseEvent<HTMLButtonElement>
  ) => void;
  onToggleParticles: (enabled: boolean) => void;
}

const DENSITY_OPTIONS: readonly LabeledOption<LayoutDensity>[] = [
  {
    id: "compact",
    pt: "Compacto",
    en: "Compact",
    descriptionPt: "Mais dados",
    descriptionEn: "More data",
  },
  {
    id: "elegant",
    pt: "Elegante",
    en: "Elegant",
    descriptionPt: "Equilibrado",
    descriptionEn: "Balanced",
  },
  {
    id: "spacious",
    pt: "Espaçoso",
    en: "Spacious",
    descriptionPt: "Mais respiro",
    descriptionEn: "More breathing room",
  },
];

const ACCENT_PALETTES: readonly {
  id: ProfileAccentColor;
  pt: string;
  en: string;
  grad: string;
}[] = [
  { id: "mint", pt: "Esmeralda Aurora", en: "Aurora Emerald", grad: "linear-gradient(90deg, #10b981, #34d399)" },
  { id: "blue", pt: "Oceano Safira", en: "Sapphire Ocean", grad: "linear-gradient(90deg, #2563eb, #60a5fa)" },
  { id: "purple", pt: "Violeta Cósmico", en: "Cosmic Violet", grad: "linear-gradient(90deg, #7c3aed, #a78bfa)" },
  { id: "pink", pt: "Rosa Quartzo", en: "Rose Quartz", grad: "linear-gradient(90deg, #db2777, #f472b6)" },
  { id: "orange", pt: "Âmbar Solar", en: "Solar Amber", grad: "linear-gradient(90deg, #ea580c, #fb923c)" },
  { id: "yellow", pt: "Ouro Estelar", en: "Stellar Gold", grad: "linear-gradient(90deg, #ca8a04, #facc15)" },
  { id: "ruby", pt: "Rubi Carmim", en: "Crimson Ruby", grad: "linear-gradient(90deg, #dc2626, #f87171)" },
  { id: "titanium", pt: "Grafite Prata", en: "Silver Graphite", grad: "linear-gradient(90deg, #64748b, #cbd5e1)" },
];

const THEME_OPTIONS: readonly { id: ThemeMode; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "onyx", label: "Black" },
];

interface LabeledOption<T> {
  id: T;
  pt: string;
  en: string;
  descriptionPt: string;
  descriptionEn: string;
}

const TEXT_SIZE_OPTIONS: readonly LabeledOption<TextSize>[] = [
  { id: "small", pt: "Pequeno", en: "Small", descriptionPt: "92%", descriptionEn: "92%" },
  { id: "default", pt: "Padrão", en: "Default", descriptionPt: "100%", descriptionEn: "100%" },
  { id: "large", pt: "Grande", en: "Large", descriptionPt: "108%", descriptionEn: "108%" },
  { id: "extra_large", pt: "Muito grande", en: "Extra large", descriptionPt: "116%", descriptionEn: "116%" },
];

const MOTION_OPTIONS: readonly LabeledOption<MotionLevel>[] = [
  {
    id: "off",
    pt: "Desligado",
    en: "Off",
    descriptionPt: "Sem animações. Telas, janelas e menus aparecem instantaneamente.",
    descriptionEn: "No animation. Screens, dialogs and menus appear instantly.",
  },
  {
    id: "subtle",
    pt: "Sutil",
    en: "Subtle",
    descriptionPt: "Apenas fades curtos, sem deslocamento, rebote ou rolagem elástica.",
    descriptionEn: "Short fades only, without movement, bounce or elastic scrolling.",
  },
  {
    id: "standard",
    pt: "Padrão",
    en: "Standard",
    descriptionPt: "O equilíbrio recomendado entre fluidez e rapidez.",
    descriptionEn: "The recommended balance between fluidity and speed.",
  },
  {
    id: "expressive",
    pt: "Expressivo",
    en: "Expressive",
    descriptionPt: "Transições mais amplas e molas com leve rebote.",
    descriptionEn: "Wider transitions and springs with a gentle bounce.",
  },
  {
    id: "system",
    pt: "Seguir o Windows",
    en: "Follow Windows",
    descriptionPt: "Usa Sutil quando os efeitos de animação do Windows estão desligados e Padrão nos demais casos.",
    descriptionEn: "Uses Subtle when Windows animation effects are off, Standard otherwise.",
  },
];

const KEY_HINT_CLASS =
  "inline-flex items-center h-[20px] px-[6px] rounded-[6px] border border-[var(--border-control)] bg-[var(--surface-control)] font-mono-code text-[11px] leading-[14px] text-[var(--label-primary)]";

export const AppearanceSettingsSection: React.FC<{
  controls: AppearanceControls;
  showDensityCard?: boolean;
  showScaleCard: boolean;
  showMotionCard: boolean;
}> = ({ controls, showDensityCard = true, showScaleCard, showMotionCard }) => {
  const { t } = useI18n();
  const {
    appearance,
    scaleSteps,
    defaultScalePercent,
    theme,
    appAccent,
    ambientParticles,
    onChange,
    onStepScale,
    onResetScale,
    onChangeTheme,
    onChangeAppAccent,
    onToggleParticles,
  } = controls;
  const percent = appearance.uiScalePercent;
  const isDefaultScale = percent === defaultScalePercent;
  const currentDensity: LayoutDensity = appearance.layoutDensity ?? "elegant";

  const scaleOptions: ForgeSegmentedOption<number>[] = scaleSteps.map((step) => ({
    id: step,
    label: `${step}%`,
  }));
  const textSizeOptions: ForgeSegmentedOption<TextSize>[] = TEXT_SIZE_OPTIONS.map((option) => ({
    id: option.id,
    label: t(option.pt, option.en),
    title: t(option.descriptionPt, option.descriptionEn),
  }));

  return (
    <div className="flex flex-col gap-[var(--density-gap)]">
      {showDensityCard && (
        <ForgeCard className="flex flex-col gap-[18px]">
          <div className="flex items-start justify-between gap-[14px] flex-wrap">
            <div className="flex flex-col gap-[3px] min-w-0">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                {t("Aparência, Cores & Espaçamento", "Appearance, Colors & Spacing")}
              </h3>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
                {t(
                  "Escolha o tema (Light, Dark ou Black), a paleta de destaque e a densidade dos cartões e controles.",
                  "Choose theme (Light, Dark, or Black), accent palette, and card/control spacing density."
                )}
              </p>
            </div>
            <ForgeButton
              size="sm"
              variant="secondary"
              onClick={() => {
                onChange({
                  layoutDensity: "elegant",
                  textSize: "default",
                  uiScalePercent: defaultScalePercent,
                  motionLevel: "standard",
                });
              }}
            >
              <RotateCcw className="w-[13px] h-[13px]" />
              {t("Restaurar padrão", "Reset defaults")}
            </ForgeButton>
          </div>

          {/* Paleta de Cores */}
          <div className="flex flex-col gap-[8px]">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--label-secondary)]">
              {t("Paleta de Cores", "Color Palette")}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-[8px]">
              {ACCENT_PALETTES.map((pal) => {
                const active = appAccent === pal.id;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={(e) => onChangeAppAccent(pal.id, e)}
                    className={`rounded-[11px] border p-[9px] flex flex-col gap-[7px] text-left cursor-pointer transition-all ${
                      active
                        ? "border-[var(--profile-accent)] bg-[var(--profile-tint)]/55"
                        : "border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)]"
                    }`}
                  >
                    <span
                      className="h-[10px] w-full rounded-full block"
                      style={{ background: pal.grad }}
                    />
                    <div className="flex items-center justify-between gap-[6px]">
                      <span className="text-[11.5px] font-medium text-[var(--label-primary)] truncate">
                        {t(pal.pt, pal.en)}
                      </span>
                      {active && (
                        <Check className="w-[12px] h-[12px] text-[var(--profile-ink)] shrink-0" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tema + Espaçamento & Densidade */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-[14px]">
            <div className="flex flex-col gap-[8px]">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--label-secondary)]">
                {t("Tema da Interface", "Interface Theme")}
              </span>
              <div className="grid grid-cols-3 gap-[8px]">
                {THEME_OPTIONS.map((opt) => {
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={(e) => onChangeTheme(opt.id, e)}
                      className={`rounded-[11px] border px-[12px] py-[10px] flex flex-col items-center justify-center gap-[2px] cursor-pointer transition-all ${
                        active
                          ? "border-[var(--profile-accent)] bg-[var(--profile-tint)]/60 text-[var(--profile-ink)]"
                          : "border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)] text-[var(--label-primary)]"
                      }`}
                    >
                      <span className="text-[12.5px] font-semibold">{opt.label}</span>
                      <span className="text-[10.5px] text-[var(--label-secondary)]">
                        {opt.id === "light"
                          ? t("Claro", "Daylight")
                          : opt.id === "dark"
                          ? t("Studio", "Studio")
                          : t("OLED", "OLED")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-[8px]">
              <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--label-secondary)]">
                {t("Espaçamento & Densidade", "Spacing & Density")}
              </span>
              <div className="grid grid-cols-3 gap-[8px]">
                {DENSITY_OPTIONS.map((opt) => {
                  const active = currentDensity === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChange({ layoutDensity: opt.id })}
                      className={`rounded-[11px] border px-[12px] py-[10px] flex flex-col items-center justify-center gap-[2px] cursor-pointer transition-all ${
                        active
                          ? "border-[var(--profile-accent)] bg-[var(--profile-tint)]/60 text-[var(--profile-ink)]"
                          : "border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)] text-[var(--label-primary)]"
                      }`}
                    >
                      <span className="text-[12.5px] font-semibold">
                        {t(opt.pt, opt.en)}
                      </span>
                      <span className="text-[10.5px] text-[var(--label-secondary)]">
                        {t(opt.descriptionPt, opt.descriptionEn)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="border-t border-[var(--divider)] pt-[12px] flex items-center justify-between gap-[12px]">
            <div className="flex flex-col gap-[2px] min-w-0">
              <span className="text-[13px] font-medium text-[var(--label-primary)]">
                {t("Partículas ambientes no fundo", "Ambient background particles")}
              </span>
              <span className="text-[11.5px] text-[var(--label-secondary)]">
                {t(
                  "Efeito suave de partículas e brilho atmosférico sobre o fundo da janela.",
                  "Subtle floating particles and atmospheric glow behind the workspace."
                )}
              </span>
            </div>
            <ForgeSwitch
              checked={ambientParticles}
              onChange={onToggleParticles}
              showStateText={false}
            />
          </div>
        </ForgeCard>
      )}

      {(showScaleCard || showMotionCard) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[var(--density-gap)] items-start">
      {showScaleCard && (
        <ForgeCard className="flex flex-col gap-[16px]">
          <div className="flex items-start justify-between gap-[14px]">
            <div className="flex flex-col gap-[3px] min-w-0">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                {t("Escala da interface", "Interface scale")}
              </h3>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
                {t(
                  "Aumenta ou reduz toda a janela principal, incluindo ícones, espaçamentos e textos.",
                  "Enlarges or shrinks the whole main window, including icons, spacing and text."
                )}
              </p>
            </div>
            <div className="flex items-center gap-[6px] shrink-0">
              <ForgeButton size="sm" variant="secondary" onClick={() => onStepScale("out")} title="Ctrl -">
                <Minus className="w-[14px] h-[14px]" />
              </ForgeButton>
              <span className="min-w-[52px] text-center font-mono-code text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] tabular-nums">
                {percent}%
              </span>
              <ForgeButton size="sm" variant="secondary" onClick={() => onStepScale("in")} title="Ctrl +">
                <Plus className="w-[14px] h-[14px]" />
              </ForgeButton>
            </div>
          </div>

          <ForgeSegmentedControl
            layoutId="settings-ui-scale-pill"
            options={scaleOptions}
            value={percent}
            onChange={(next) => onChange({ uiScalePercent: next })}
          />

          <div className="flex flex-wrap items-center justify-between gap-[10px]">
            <span className="flex flex-wrap items-center gap-[6px] text-[12px] leading-[16px] text-[var(--label-secondary)]">
              <span className={KEY_HINT_CLASS}>Ctrl +</span>
              <span className={KEY_HINT_CLASS}>Ctrl -</span>
              <span className={KEY_HINT_CLASS}>Ctrl 0</span>
              {t("ou Ctrl + roda do mouse", "or Ctrl + mouse wheel")}
            </span>
            <ForgeButton size="sm" variant="ghost" disabled={isDefaultScale} onClick={onResetScale}>
              <RotateCcw className="w-[13px] h-[13px]" />
              {t("Redefinir para 100%", "Reset to 100%")}
            </ForgeButton>
          </div>

          <div className="border-t border-[var(--divider)] pt-[14px] flex flex-col gap-[10px]">
            <div className="flex flex-col gap-[3px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                {t("Tamanho do texto", "Text size")}
              </h3>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
                {t(
                  "Ajusta somente as fontes, mantendo o layout. Combina com a escala da interface.",
                  "Adjusts fonts only and keeps the layout. Works together with the interface scale."
                )}
              </p>
            </div>
            <ForgeSegmentedControl
              layoutId="settings-text-size-pill"
              options={textSizeOptions}
              value={appearance.textSize}
              onChange={(next) => onChange({ textSize: next })}
            />
          </div>
        </ForgeCard>
      )}

      {showMotionCard && (
        <ForgeCard className="flex flex-col gap-[14px]">
          <div className="flex flex-col gap-[3px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
              {t("Movimento e animações", "Motion & animation")}
            </h3>
            <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
              {t(
                "Controla a intensidade das transições de telas, janelas, menus e notificações.",
                "Controls how much screens, dialogs, menus and notifications animate."
              )}
            </p>
          </div>

          <div role="radiogroup" className="flex flex-col gap-[4px]">
            {MOTION_OPTIONS.map((option) => {
              const selected = appearance.motionLevel === option.id;
              return (
                <div
                  key={option.id}
                  onClick={() => onChange({ motionLevel: option.id })}
                  className={`flex flex-col gap-[2px] rounded-[10px] px-[10px] py-[8px] cursor-pointer transition-colors ${
                    selected ? "bg-[var(--fill-primary)]" : "hover:bg-[var(--fill-tertiary)]"
                  }`}
                >
                  <ForgeRadio
                    selected={selected}
                    onSelect={() => onChange({ motionLevel: option.id })}
                    label={t(option.pt, option.en)}
                  />
                  <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 pl-[28px]">
                    {t(option.descriptionPt, option.descriptionEn)}
                  </p>
                </div>
              );
            })}
          </div>
        </ForgeCard>
      )}
        </div>
      )}
    </div>
  );
};

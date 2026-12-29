import React, { useState } from "react";
import { RotateCcw, Sparkles } from "lucide-react";
import { useAppControllerContext, useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { ParticleSettings, ParticleStyle } from "../../types/models";
import { ForgeSlider } from "../ForgeSlider";
import { ForgeButton, ForgeSelect } from "../ForgeUI";
import { ParticlePreview } from "../particles/ParticlePreview";
import {
  DEFAULT_PARTICLE_SETTINGS,
  PARTICLE_RANGES,
  STYLE_INFLUENCES,
  isCustomized,
  resolveParticleSettings,
} from "../particles/particleSettings";
import { halo, ripples } from "../particles/particleField";
import { SurfaceDisclosure, SurfaceRow, SurfaceToggleRow } from "../surface/ForgeSurface";
import { ParticleColorPicker } from "./ParticleColorPicker";
import type { SettingsSectionProps } from "./settingsSection";
import { useSettingsEditor } from "./useSettingsEditor";

const STYLES: readonly { id: ParticleStyle; pt: string; en: string }[] = [
  { id: "echo", pt: "Eco: afasta e solta ondas", en: "Echo: pushes away and ripples" },
  { id: "magnet", pt: "Ímã: só afasta", en: "Magnet: only pushes away" },
  { id: "ripples", pt: "Ondas: só as ondas", en: "Ripples: only the waves" },
  { id: "swirl", pt: "Redemoinho: afasta girando", en: "Swirl: pushes away in a spin" },
];

interface SliderOption {
  key: keyof typeof PARTICLE_RANGES;
  pt: string;
  en: string;
  unit?: string;
  step?: number;
  isRelevant?: (settings: ParticleSettings) => boolean;
}

const hasRipples = ({ style }: ParticleSettings) => STYLE_INFLUENCES[style].includes(ripples);
const hasHalo = ({ style }: ParticleSettings) => STYLE_INFLUENCES[style].includes(halo);

const LOOK_SLIDERS: readonly SliderOption[] = [
  {
    key: "colorSpeed",
    pt: "Velocidade das cores",
    en: "Color speed",
    step: 10,
    isRelevant: ({ colorMode }) => colorMode === "rainbow",
  },
  { key: "opacity", pt: "Opacidade", en: "Opacity" },
  { key: "spacing", pt: "Espaçamento", en: "Spacing", unit: " px", step: 1 },
  { key: "size", pt: "Tamanho", en: "Size", step: 10 },
];

const MOTION_SLIDERS: readonly SliderOption[] = [
  { key: "force", pt: "Força", en: "Force", step: 10 },
  {
    key: "radius",
    pt: "Espaço em volta do mouse",
    en: "Space around the mouse",
    step: 10,
    isRelevant: hasHalo,
  },
  {
    key: "persistence",
    pt: "Tempo até sumir",
    en: "Time to fade out",
    step: 10,
    isRelevant: hasHalo,
  },
  {
    key: "waveStrength",
    pt: "Intensidade das ondas",
    en: "Wave strength",
    step: 10,
    isRelevant: hasRipples,
  },
  {
    key: "waveSpeed",
    pt: "Velocidade das ondas",
    en: "Wave speed",
    step: 10,
    isRelevant: hasRipples,
  },
];

export const ParticlesSection: React.FC<SettingsSectionProps> = ({ revealed }) => {
  const { t } = useI18n();
  const { theme } = useWorkspace();
  const { appearance } = useAppControllerContext();
  const { settings, patchSettings } = useSettingsEditor();
  const [draft, setDraft] = useState<Partial<ParticleSettings>>({});

  const motionOff = appearance.resolvedMotionLevel === "off";
  const saved = resolveParticleSettings(settings.particles);
  const shown = { ...saved, ...draft };
  const on = saved.enabled && !motionOff;

  const preview = (partial: Partial<ParticleSettings>) => setDraft(partial);
  const commit = (partial: Partial<ParticleSettings>) => {
    setDraft({});
    void patchSettings({ particles: { ...saved, ...partial } });
  };

  const renderSliders = (options: readonly SliderOption[]) =>
    options
      .filter(({ isRelevant }) => !isRelevant || isRelevant(shown))
      .map(({ key, pt, en, unit, step }) => (
        <SurfaceRow key={key} label={t(pt, en)}>
          <ForgeSlider
            label={t(pt, en)}
            value={saved[key]}
            {...PARTICLE_RANGES[key]}
            step={step}
            unit={unit}
            onDraft={(value) => preview({ [key]: value })}
            onCommit={(value) => commit({ [key]: value })}
          />
        </SurfaceRow>
      ));

  return (
    <SurfaceDisclosure
      id="settings_particles"
      title={t("Partículas no fundo", "Background particles")}
      summary={on ? t("Ligadas", "On") : t("Desligadas", "Off")}
      icon={<Sparkles className="w-[15px] h-[15px]" />}
      revealed={revealed}
      flush
    >
      <SurfaceToggleRow
        label={t("Mostrar partículas", "Show particles")}
        hint={
          motionOff
            ? t("Ligue as animações para usar.", "Turn animations on to use it.")
            : t("Aparecem em volta do mouse quando ele se move.", "They show around the mouse while it moves.")
        }
        checked={on}
        disabled={motionOff}
        onChange={(enabled) => commit({ enabled })}
      />
      {on && (
        <>
          <div className="sticky top-0 z-10 bg-[var(--window-background)]">
            <ParticlePreview settings={shown} theme={theme} />
            {isCustomized(saved) && (
              <div className="absolute top-[10px] right-[10px]">
                <ForgeButton
                  size="sm"
                  onClick={() => commit({ ...DEFAULT_PARTICLE_SETTINGS, enabled: true })}
                >
                  <RotateCcw className="w-[13px] h-[13px]" />
                  {t("Restaurar padrão", "Restore default")}
                </ForgeButton>
              </div>
            )}
          </div>
          <SurfaceRow label={t("Cor", "Color")}>
            <ParticleColorPicker value={shown} onDraft={preview} onCommit={commit} />
          </SurfaceRow>
          {renderSliders(LOOK_SLIDERS)}
          <SurfaceRow label={t("Animação", "Animation")}>
            <ForgeSelect
              aria-label={t("Animação", "Animation")}
              value={shown.style}
              onChange={(e) => commit({ style: e.target.value as ParticleStyle })}
            >
              {STYLES.map(({ id, pt, en }) => (
                <option key={id} value={id}>
                  {t(pt, en)}
                </option>
              ))}
            </ForgeSelect>
          </SurfaceRow>
          {renderSliders(MOTION_SLIDERS)}
          {hasRipples(shown) && (
            <SurfaceToggleRow
              label={t("Onda ao clicar", "Wave on click")}
              checked={shown.clickWave}
              onChange={(clickWave) => commit({ clickWave })}
            />
          )}
        </>
      )}
    </SurfaceDisclosure>
  );
};

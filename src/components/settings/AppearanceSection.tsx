import React, { useEffect, useState } from "react";
import { Minus, Palette, Plus } from "lucide-react";
import { api } from "../../api/tauri";
import { useAppControllerContext } from "../../app/AppControllerContext";
import {
  DEFAULT_FONT_FAMILY,
  DEFAULT_UI_SCALE_PERCENT,
  MAX_UI_SCALE_PERCENT,
  MIN_UI_SCALE_PERCENT,
} from "../../app/appearance/appearanceModel";
import { useI18n } from "../../i18n";
import type { LayoutDensity, MotionLevel, TextSize } from "../../types/models";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeSelect } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow, SurfaceToggleRow } from "../surface/ForgeSurface";
import type { SettingsSectionProps } from "./settingsSection";
import { useSettingsEditor } from "./useSettingsEditor";

interface LabeledOption<T> {
  id: T;
  pt: string;
  en: string;
}

const TEXT_SIZES: readonly LabeledOption<TextSize>[] = [
  { id: "small", pt: "Pequeno", en: "Small" },
  { id: "default", pt: "Médio", en: "Medium" },
  { id: "large", pt: "Grande", en: "Large" },
  { id: "extra_large", pt: "Muito grande", en: "Extra large" },
];

const DENSITIES: readonly LabeledOption<LayoutDensity>[] = [
  { id: "compact", pt: "Compacto", en: "Compact" },
  { id: "elegant", pt: "Equilibrado", en: "Balanced" },
  { id: "spacious", pt: "Espaçoso", en: "Spacious" },
];

const MOTION_LEVELS: readonly LabeledOption<MotionLevel>[] = [
  { id: "off", pt: "Desligadas", en: "Off" },
  { id: "subtle", pt: "Sutis", en: "Subtle" },
  { id: "standard", pt: "Normais", en: "Standard" },
  { id: "expressive", pt: "Expressivas", en: "Expressive" },
  { id: "system", pt: "Seguir o Windows", en: "Follow Windows" },
];

function useSystemFonts(current: string): string[] {
  const [fonts, setFonts] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .listSystemFonts()
      .then((list) => {
        if (!cancelled) setFonts(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const installed = fonts.includes(current) || current === DEFAULT_FONT_FAMILY ? fonts : [current, ...fonts];
  return installed.filter((font) => font !== DEFAULT_FONT_FAMILY);
}

export const AppearanceSection: React.FC<SettingsSectionProps> = ({ revealed }) => {
  const { t } = useI18n();
  const { appearance: controller } = useAppControllerContext();
  const { settings, patchSettings } = useSettingsEditor();
  const { appearance, resetUiScale, stepUiScale, updateAppearance } = controller;
  const fontFamily = appearance.fontFamily ?? DEFAULT_FONT_FAMILY;
  const fonts = useSystemFonts(fontFamily);
  const scale = appearance.uiScalePercent;

  const renderOptions = <T extends string>(options: readonly LabeledOption<T>[]) =>
    options.map((option) => (
      <option key={option.id} value={option.id}>
        {t(option.pt, option.en)}
      </option>
    ));

  return (
    <SurfaceDisclosure
      id="settings_appearance"
      title={t("Tamanho, fonte e animações", "Size, font and animations")}
      summary={scale === DEFAULT_UI_SCALE_PERCENT ? fontFamily : `${scale}%, ${fontFamily}`}
      icon={<Palette className="w-[15px] h-[15px]" />}
      revealed={revealed}
      flush
    >
      <SurfaceRow
        label={t("Zoom", "Zoom")}
        hint={t("Também com Ctrl + e Ctrl -.", "Also with Ctrl + and Ctrl -.")}
      >
        <ForgeIconButton
          label={t("Diminuir", "Zoom out")}
          disabled={scale <= MIN_UI_SCALE_PERCENT}
          onClick={() => stepUiScale("out")}
        >
          <Minus className="w-[14px] h-[14px]" />
        </ForgeIconButton>
        <button
          type="button"
          title={t("Voltar para 100%", "Back to 100%")}
          onClick={resetUiScale}
          className="w-[52px] h-[28px] rounded-[8px] text-[13px] leading-[16px] font-semibold tabular-nums text-[var(--label-primary)] cursor-pointer hover:bg-[var(--fill-primary)] transition-colors"
        >
          {scale}%
        </button>
        <ForgeIconButton
          label={t("Aumentar", "Zoom in")}
          disabled={scale >= MAX_UI_SCALE_PERCENT}
          onClick={() => stepUiScale("in")}
        >
          <Plus className="w-[14px] h-[14px]" />
        </ForgeIconButton>
      </SurfaceRow>
      <SurfaceRow label={t("Tamanho do texto", "Text size")}>
        <ForgeSelect
          aria-label={t("Tamanho do texto", "Text size")}
          value={appearance.textSize}
          onChange={(e) => updateAppearance({ textSize: e.target.value as TextSize })}
        >
          {renderOptions(TEXT_SIZES)}
        </ForgeSelect>
      </SurfaceRow>
      <SurfaceRow label={t("Fonte", "Font")}>
        <ForgeSelect
          aria-label={t("Fonte", "Font")}
          value={fontFamily}
          onChange={(e) => updateAppearance({ fontFamily: e.target.value })}
        >
          <option value={DEFAULT_FONT_FAMILY}>
            {t(`${DEFAULT_FONT_FAMILY} (padrão)`, `${DEFAULT_FONT_FAMILY} (default)`)}
          </option>
          {fonts.map((font) => (
            <option key={font} value={font}>
              {font}
            </option>
          ))}
        </ForgeSelect>
      </SurfaceRow>
      <SurfaceRow label={t("Espaçamento", "Spacing")}>
        <ForgeSelect
          aria-label={t("Espaçamento", "Spacing")}
          value={appearance.layoutDensity}
          onChange={(e) => updateAppearance({ layoutDensity: e.target.value as LayoutDensity })}
        >
          {renderOptions(DENSITIES)}
        </ForgeSelect>
      </SurfaceRow>
      <SurfaceRow label={t("Animações", "Animations")}>
        <ForgeSelect
          aria-label={t("Animações", "Animations")}
          value={appearance.motionLevel}
          onChange={(e) => updateAppearance({ motionLevel: e.target.value as MotionLevel })}
        >
          {renderOptions(MOTION_LEVELS)}
        </ForgeSelect>
      </SurfaceRow>
      <SurfaceToggleRow
        label={t("Partículas no fundo", "Background particles")}
        checked={settings.ambientParticles !== false}
        onChange={(ambientParticles) => void patchSettings({ ambientParticles })}
      />
    </SurfaceDisclosure>
  );
};

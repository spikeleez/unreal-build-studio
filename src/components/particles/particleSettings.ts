import type { ParticleSettings, ParticleStyle } from "../../types/models";
import { halo, ripples, swirl, type Influence, type ParticleTuning } from "./particleField";

export interface NumberRange {
  min: number;
  max: number;
}

type NumericSetting = {
  [Key in keyof ParticleSettings]: ParticleSettings[Key] extends number ? Key : never;
}[keyof ParticleSettings];

/** Mirrors `ParticleSettings::default` of the backend. */
export const DEFAULT_PARTICLE_SETTINGS: ParticleSettings = {
  enabled: false,
  colorMode: "solid",
  color: "#d97757",
  colorSpeed: 100,
  opacity: 100,
  spacing: 18,
  size: 100,
  style: "echo",
  radius: 100,
  force: 100,
  waveStrength: 100,
  waveSpeed: 100,
  persistence: 100,
  clickWave: true,
};

export const PARTICLE_RANGES: Record<NumericSetting, NumberRange> = {
  colorSpeed: { min: 0, max: 300 },
  opacity: { min: 10, max: 100 },
  spacing: { min: 12, max: 48 },
  size: { min: 50, max: 250 },
  radius: { min: 40, max: 200 },
  force: { min: 0, max: 250 },
  waveStrength: { min: 0, max: 200 },
  waveSpeed: { min: 40, max: 250 },
  persistence: { min: 30, max: 400 },
};

/** What moves the particles in each style, in order. A new style is a new entry here. */
export const STYLE_INFLUENCES: Record<ParticleStyle, readonly Influence[]> = {
  echo: [halo, ripples],
  magnet: [halo],
  ripples: [ripples],
  swirl: [halo, ripples, swirl],
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Fills what is missing and brings back to range what was edited outside the app. */
export function resolveParticleSettings(saved?: Partial<ParticleSettings>): ParticleSettings {
  const settings = { ...DEFAULT_PARTICLE_SETTINGS, ...saved };
  for (const key of Object.keys(PARTICLE_RANGES) as NumericSetting[]) {
    const { min, max } = PARTICLE_RANGES[key];
    settings[key] = Math.min(max, Math.max(min, settings[key]));
  }
  if (!HEX_COLOR.test(settings.color)) settings.color = DEFAULT_PARTICLE_SETTINGS.color;
  return settings;
}

/** Whether the look or the behavior was changed. The switch itself does not count. */
export function isCustomized(settings: ParticleSettings): boolean {
  return (Object.keys(DEFAULT_PARTICLE_SETTINGS) as (keyof ParticleSettings)[]).some(
    (key) => key !== "enabled" && settings[key] !== DEFAULT_PARTICLE_SETTINGS[key]
  );
}

export function particleTuning(settings: ParticleSettings): ParticleTuning {
  return {
    influences: STYLE_INFLUENCES[settings.style],
    spacing: settings.spacing,
    radius: settings.radius / 100,
    force: settings.force / 100,
    waveStrength: settings.waveStrength / 100,
    waveSpeed: settings.waveSpeed / 100,
    persistence: settings.persistence / 100,
    clickWave: settings.clickWave,
  };
}

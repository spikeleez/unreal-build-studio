import type { ParticleSettings, ThemeMode } from "../../types/models";
import type { ParticlePalette } from "./particleRenderer";

const RAINBOW_BANDS = 24;
const DEGREES_PER_SECOND = 45;
const RAINBOW_MIN_TINT = 0.7;
const RAINBOW_LIGHTNESS = 0.74;
/** The bright one fades away on a light window. */
const RAINBOW_LIGHTNESS_ON_LIGHT = 0.62;
const RAINBOW_CHROMA = 0.17;

/** `calm` is the neutral color of the theme and `now` a time in milliseconds. */
export function createPalette(
  settings: ParticleSettings,
  theme: ThemeMode,
  calm: string,
  now: number
): ParticlePalette {
  if (settings.colorMode === "solid") return { calm, crests: [settings.color], minTint: 0 };

  const lightness = theme === "light" ? RAINBOW_LIGHTNESS_ON_LIGHT : RAINBOW_LIGHTNESS;
  const shift = (now / 1000) * DEGREES_PER_SECOND * (settings.colorSpeed / 100);
  const crests = Array.from({ length: RAINBOW_BANDS }, (_, band) => {
    const hue = ((band / RAINBOW_BANDS) * 360 + shift) % 360;
    return `oklch(${lightness} ${RAINBOW_CHROMA} ${hue.toFixed(1)})`;
  });
  return { calm, crests, minTint: RAINBOW_MIN_TINT };
}

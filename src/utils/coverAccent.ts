import type { GeneratedCoverPalette } from "./projectCover";

export interface CoverAccent {
  /** OKLCH hue in degrees. */
  hue: number;
  /** 0 keeps the accent gray, 1 is fully colored. */
  chroma: number;
}

const SAMPLE_SIZE = 24;
const HUE_BUCKETS = 24;
const MIN_PIXEL_CHROMA = 0.035;
const NEUTRAL_ACCENT: CoverAccent = { hue: 250, chroma: 0.25 };

function toLinear(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** Hue and chroma of an sRGB color in OKLCH, the space the accent variables are written in. */
function rgbToHueChroma(red: number, green: number, blue: number): { hue: number; chroma: number } {
  const r = toLinear(red);
  const g = toLinear(green);
  const b = toLinear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const labA = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const labB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const degrees = (Math.atan2(labB, labA) * 180) / Math.PI;
  return { hue: (degrees + 360) % 360, chroma: Math.hypot(labA, labB) };
}

function parseHexColor(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function accentFromPalette(palette: GeneratedCoverPalette): CoverAccent {
  return { hue: rgbToHueChroma(...parseHexColor(palette.to)).hue, chroma: 1 };
}

/** Hue that covers most of the image, weighted by how colorful each pixel is. */
export function accentFromPixels(pixels: Uint8ClampedArray): CoverAccent {
  const weights = new Array<number>(HUE_BUCKETS).fill(0);
  const hueSums = new Array<number>(HUE_BUCKETS).fill(0);
  let colored = 0;
  let opaque = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    opaque += 1;
    const { hue, chroma } = rgbToHueChroma(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (chroma < MIN_PIXEL_CHROMA) continue;
    colored += 1;
    const bucket = Math.floor((hue / 360) * HUE_BUCKETS) % HUE_BUCKETS;
    weights[bucket] += chroma;
    hueSums[bucket] += hue * chroma;
  }
  if (opaque === 0 || colored / opaque < 0.04) return NEUTRAL_ACCENT;
  const dominant = weights.indexOf(Math.max(...weights));
  return { hue: hueSums[dominant] / weights[dominant], chroma: 1 };
}

const imageAccents = new Map<string, Promise<CoverAccent>>();

function loadImageAccent(url: string): Promise<CoverAccent> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = SAMPLE_SIZE;
      canvas.height = SAMPLE_SIZE;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        reject(new Error("2d canvas unavailable"));
        return;
      }
      context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      resolve(accentFromPixels(context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data));
    };
    image.onerror = () => reject(new Error("cover image failed to load"));
    image.src = url;
  });
}

export function accentFromImage(url: string): Promise<CoverAccent> {
  const known = imageAccents.get(url);
  if (known) return known;
  const pending = loadImageAccent(url);
  imageAccents.set(url, pending);
  return pending;
}

import { VISIBLE_GLOW, type Particle, type ParticleField } from "./particleField";

export interface ParticlePalette {
  /** Color of a particle that is fading in or out. */
  calm: string;
  /** Colors on the crest of a wave. More than one paints the window in diagonal bands of them. */
  crests: readonly string[];
  /** How much of the crest color a fading particle already has, from 0 to 1. */
  minTint: number;
}

const LEVELS = 10;
const MIN_ALPHA = 0.12;
const MAX_ALPHA = 0.95;
const MIN_WIDTH = 1.3;
const MAX_WIDTH = 2.5;
const MIN_LENGTH = 1;
const MAX_LENGTH = 7.5;
/** Distance along the diagonal until the crest colors repeat. */
const BAND_CYCLE = 1_100;

function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function traceDash(context: CanvasRenderingContext2D, particle: Particle, size: number): void {
  const norm = Math.hypot(particle.dirX, particle.dirY) || 1;
  const half = (lerp(MIN_LENGTH, MAX_LENGTH, particle.glow) * size) / 2 / norm;
  const x = particle.homeX + particle.x;
  const y = particle.homeY + particle.y;
  context.moveTo(x - particle.dirX * half, y - particle.dirY * half);
  context.lineTo(x + particle.dirX * half, y + particle.dirY * half);
}

function bandOf(particle: Particle, bands: number): number {
  return Math.floor(((particle.homeX + particle.homeY) / BAND_CYCLE) * bands) % bands;
}

/** Draws the dashes that share brightness and color in a single stroke, which keeps thousands of them cheap. */
export function drawField(
  context: CanvasRenderingContext2D,
  field: ParticleField,
  { calm, crests, minTint }: ParticlePalette,
  size: number
): void {
  context.clearRect(0, 0, field.size.width, field.size.height);
  context.lineCap = "round";

  const strokes = new Map<number, Particle[]>();
  for (const particle of field.particles) {
    if (particle.glow <= VISIBLE_GLOW) continue;
    const level = Math.min(LEVELS - 1, Math.floor(particle.glow * LEVELS));
    const key = level * crests.length + Math.max(0, bandOf(particle, crests.length));
    const stroke = strokes.get(key);
    if (stroke) stroke.push(particle);
    else strokes.set(key, [particle]);
  }

  for (const [key, particles] of strokes) {
    const strength = Math.floor(key / crests.length) / (LEVELS - 1);
    const tint = Math.round(lerp(minTint, 1, Math.min(1, strength * 1.6)) * 100);
    context.globalAlpha = lerp(MIN_ALPHA, MAX_ALPHA, strength);
    context.lineWidth = lerp(MIN_WIDTH, MAX_WIDTH, strength) * size;
    context.strokeStyle = `color-mix(in srgb, ${crests[key % crests.length]} ${tint}%, ${calm})`;
    context.beginPath();
    for (const particle of particles) traceDash(context, particle, size);
    context.stroke();
  }
  context.globalAlpha = 1;
}

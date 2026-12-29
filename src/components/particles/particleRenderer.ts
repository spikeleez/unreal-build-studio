import { VISIBLE_GLOW, type Particle, type ParticleField } from "./particleField";

export interface ParticlePalette {
  /** Color of a particle that is fading in or out. */
  calm: string;
  /** Color of a particle on the crest of a wave. */
  crest: string;
}

const LEVELS = 10;
const MIN_ALPHA = 0.12;
const MAX_ALPHA = 0.95;
const MIN_WIDTH = 1.3;
const MAX_WIDTH = 2.5;
const MIN_LENGTH = 1;
const MAX_LENGTH = 7.5;

function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function traceDash(context: CanvasRenderingContext2D, particle: Particle): void {
  const norm = Math.hypot(particle.dirX, particle.dirY) || 1;
  const half = lerp(MIN_LENGTH, MAX_LENGTH, particle.glow) / 2 / norm;
  const x = particle.homeX + particle.x;
  const y = particle.homeY + particle.y;
  context.moveTo(x - particle.dirX * half, y - particle.dirY * half);
  context.lineTo(x + particle.dirX * half, y + particle.dirY * half);
}

/** Draws the dashes of each brightness level in a single stroke, which keeps thousands of them cheap. */
export function drawField(
  context: CanvasRenderingContext2D,
  field: ParticleField,
  { calm, crest }: ParticlePalette
): void {
  context.clearRect(0, 0, field.size.width, field.size.height);
  context.lineCap = "round";

  const levels: Particle[][] = Array.from({ length: LEVELS }, () => []);
  for (const particle of field.particles) {
    if (particle.glow <= VISIBLE_GLOW) continue;
    levels[Math.min(LEVELS - 1, Math.floor(particle.glow * LEVELS))].push(particle);
  }

  levels.forEach((particles, level) => {
    if (particles.length === 0) return;
    const strength = level / (LEVELS - 1);
    context.globalAlpha = lerp(MIN_ALPHA, MAX_ALPHA, strength);
    context.lineWidth = lerp(MIN_WIDTH, MAX_WIDTH, strength);
    context.strokeStyle = `color-mix(in srgb, ${crest} ${Math.round(Math.min(1, strength * 1.6) * 100)}%, ${calm})`;
    context.beginPath();
    for (const particle of particles) traceDash(context, particle);
    context.stroke();
  });
  context.globalAlpha = 1;
}

import { WAVE_REACH, WELL_RADIUS, type Particle, type ParticleField } from "./particleField";

const LINK_DISTANCE = 92;
const REST_ALPHA = 0.18;
const DEPTH_ALPHA = 0.24;
const NEAR_ALPHA = 0.34;
const LINK_ALPHA = 0.3;
const WAVE_ALPHA = 0.14;

/** 1 under the pointer, 0 outside its reach. */
function closeness(particle: Particle, { well }: ParticleField): number {
  const distance = Math.hypot(well.x - particle.x, well.y - particle.y);
  return Math.max(0, 1 - distance / WELL_RADIUS) * well.presence;
}

function drawLinks(context: CanvasRenderingContext2D, near: { particle: Particle; glow: number }[]): void {
  context.lineWidth = 1;
  for (let i = 0; i < near.length; i++) {
    for (let j = i + 1; j < near.length; j++) {
      const a = near[i];
      const b = near[j];
      const distance = Math.hypot(a.particle.x - b.particle.x, a.particle.y - b.particle.y);
      if (distance >= LINK_DISTANCE) continue;
      context.globalAlpha = LINK_ALPHA * (1 - distance / LINK_DISTANCE) * Math.sqrt(Math.min(a.glow, b.glow));
      context.beginPath();
      context.moveTo(a.particle.x, a.particle.y);
      context.lineTo(b.particle.x, b.particle.y);
      context.stroke();
    }
  }
}

export function drawField(context: CanvasRenderingContext2D, field: ParticleField, color: string): void {
  context.clearRect(0, 0, field.size.width, field.size.height);
  context.fillStyle = color;
  context.strokeStyle = color;

  const near: { particle: Particle; glow: number }[] = [];
  for (const particle of field.particles) {
    const glow = closeness(particle, field);
    if (glow > 0.02) near.push({ particle, glow });
    context.globalAlpha = REST_ALPHA + DEPTH_ALPHA * particle.depth + NEAR_ALPHA * glow;
    context.beginPath();
    context.arc(particle.x, particle.y, 0.9 + particle.depth * 1.2 + glow * 0.5, 0, Math.PI * 2);
    context.fill();
  }
  drawLinks(context, near);

  context.lineWidth = 1;
  for (const wave of field.waves) {
    context.globalAlpha = WAVE_ALPHA * (1 - wave.radius / WAVE_REACH);
    context.beginPath();
    context.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
    context.stroke();
  }
  context.globalAlpha = 1;
}

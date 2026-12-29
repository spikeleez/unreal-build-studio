export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Direction the particle drifts to on its own, in radians. */
  heading: number;
  /** 0 is far and slow, 1 is close and fast. */
  depth: number;
}

export interface GravityWell {
  x: number;
  y: number;
  /** Eases between 0 and 1 as the pointer enters and leaves the window. */
  presence: number;
  /** Eases between 0 and 1 while the button is held. */
  charge: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  power: number;
}

export interface FieldSize {
  width: number;
  height: number;
}

export interface ParticleField {
  size: FieldSize;
  particles: Particle[];
  well: GravityWell;
  waves: Shockwave[];
}

/** Adds an acceleration to a particle. `step` is 1 for a frame at 60 fps. */
type Force = (particle: Particle, field: ParticleField, step: number) => void;

const AREA_PER_PARTICLE = 7_500;
const MAX_PARTICLES = 260;
const EDGE_MARGIN = 24;
const MAX_STEP = 3;

const CRUISE_SPEED = 0.26;
const CRUISE_RECOVERY = 0.022;
const HEADING_JITTER = 0.07;
const MAX_SPEED = 7;

export const WELL_RADIUS = 210;
const HELD_WELL_RADIUS = 340;
/** Distance where the particles settle and orbit instead of piling up under the pointer. */
const ORBIT_RADIUS = 78;
const HELD_ORBIT_RADIUS = 20;
const WELL_PULL = 0.075;
const HELD_PULL = 0.24;
const WELL_SWIRL = 0.032;
const WELL_DRAG = 0.035;

const WAVE_SPEED = 7.5;
const WAVE_WIDTH = 60;
const WAVE_PUSH = 0.62;
export const WAVE_REACH = 380;

function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

/** The particles wander by themselves, and return to it after anything disturbs them. */
const wander: Force = (particle, _field, step) => {
  particle.heading += (Math.random() - 0.5) * 2 * HEADING_JITTER * step;
  const speed = CRUISE_SPEED * (0.5 + particle.depth);
  particle.vx += (Math.cos(particle.heading) * speed - particle.vx) * CRUISE_RECOVERY * step;
  particle.vy += (Math.sin(particle.heading) * speed - particle.vy) * CRUISE_RECOVERY * step;
};

/** The pointer pulls the particles around it into a slow orbit, and gathers them while pressed. */
const gravity: Force = (particle, { well }, step) => {
  if (well.presence < 0.01) return;
  const radius = lerp(WELL_RADIUS, HELD_WELL_RADIUS, well.charge);
  const dx = well.x - particle.x;
  const dy = well.y - particle.y;
  const distance = Math.hypot(dx, dy);
  if (distance >= radius || distance < 0.001) return;

  const falloff = (1 - distance / radius) * well.presence;
  const orbit = lerp(ORBIT_RADIUS, HELD_ORBIT_RADIUS, well.charge);
  const pull = lerp(WELL_PULL, HELD_PULL, well.charge) * falloff;
  const inward = Math.max(-1, Math.min(1, (distance - orbit) / orbit)) * pull;
  const swirl = WELL_SWIRL * falloff * (1 + well.charge);
  const nx = dx / distance;
  const ny = dy / distance;
  particle.vx += (nx * inward - ny * swirl) * step;
  particle.vy += (ny * inward + nx * swirl) * step;
  const drag = Math.max(0, 1 - WELL_DRAG * falloff * step);
  particle.vx *= drag;
  particle.vy *= drag;
};

/** Every particle the ring crosses is pushed away from the click by the same rule. */
const shockwaves: Force = (particle, { waves }, step) => {
  for (const wave of waves) {
    const dx = particle.x - wave.x;
    const dy = particle.y - wave.y;
    const distance = Math.hypot(dx, dy);
    const offset = Math.abs(distance - wave.radius);
    if (offset >= WAVE_WIDTH || distance < 0.001) continue;
    const push = WAVE_PUSH * wave.power * (1 - offset / WAVE_WIDTH) * (1 - wave.radius / WAVE_REACH) * step;
    particle.vx += (dx / distance) * push;
    particle.vy += (dy / distance) * push;
    particle.heading = Math.atan2(dy, dx);
  }
};

const FORCES: readonly Force[] = [wander, gravity, shockwaves];

function createParticle({ width, height }: FieldSize): Particle {
  const heading = Math.random() * Math.PI * 2;
  const depth = Math.random();
  const speed = CRUISE_SPEED * (0.5 + depth);
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    heading,
    depth,
  };
}

function wrap(value: number, limit: number): number {
  if (value < -EDGE_MARGIN) return limit + EDGE_MARGIN;
  if (value > limit + EDGE_MARGIN) return -EDGE_MARGIN;
  return value;
}

function move(particle: Particle, { width, height }: FieldSize, step: number): void {
  const speed = Math.hypot(particle.vx, particle.vy);
  if (speed > MAX_SPEED) {
    particle.vx *= MAX_SPEED / speed;
    particle.vy *= MAX_SPEED / speed;
  }
  particle.x = wrap(particle.x + particle.vx * step, width);
  particle.y = wrap(particle.y + particle.vy * step, height);
}

export function createParticleField(): ParticleField {
  return {
    size: { width: 0, height: 0 },
    particles: [],
    well: { x: 0, y: 0, presence: 0, charge: 0 },
    waves: [],
  };
}

/** Keeps the density constant: the particles spread over the new area instead of being recreated. */
export function resizeField(field: ParticleField, size: FieldSize): void {
  const scaleX = field.size.width > 0 ? size.width / field.size.width : 1;
  const scaleY = field.size.height > 0 ? size.height / field.size.height : 1;
  for (const particle of field.particles) {
    particle.x *= scaleX;
    particle.y *= scaleY;
  }
  const count = Math.min(MAX_PARTICLES, Math.round((size.width * size.height) / AREA_PER_PARTICLE));
  field.particles.length = Math.min(field.particles.length, count);
  while (field.particles.length < count) field.particles.push(createParticle(size));
  field.size = size;
}

export function emitWave(field: ParticleField, x: number, y: number): void {
  field.waves.push({ x, y, radius: 0, power: 1 + field.well.charge * 1.4 });
}

export function advanceField(
  field: ParticleField,
  pointer: { inside: boolean; held: boolean },
  elapsedFrames: number
): void {
  const step = Math.min(MAX_STEP, elapsedFrames);
  const { well } = field;
  well.presence = lerp(well.presence, pointer.inside ? 1 : 0, Math.min(1, 0.06 * step));
  well.charge = lerp(well.charge, pointer.held ? 1 : 0, Math.min(1, (pointer.held ? 0.035 : 0.12) * step));

  for (const particle of field.particles) {
    for (const force of FORCES) force(particle, field, step);
    move(particle, field.size, step);
  }
  for (const wave of field.waves) wave.radius += WAVE_SPEED * step;
  field.waves = field.waves.filter((wave) => wave.radius < WAVE_REACH);
}

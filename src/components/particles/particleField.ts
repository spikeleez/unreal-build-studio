import type { Rect, Size } from "./geometry";

export interface Particle {
  homeX: number;
  homeY: number;
  /** Displacement from home. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Direction the dash points to. */
  dirX: number;
  dirY: number;
  /** 0 is invisible, 1 is the crest of a wave. */
  glow: number;
  /** Fixed random value that keeps neighbors from looking the same. */
  variance: number;
}

/** What the field asks of one particle in this frame, summed over every influence. */
interface Response {
  pushX: number;
  pushY: number;
  glow: number;
}

export interface Ripple {
  x: number;
  y: number;
  age: number;
  power: number;
  radius: number;
}

/** Follows the pointer with a slight delay, so the particles flow around it. */
export interface Halo {
  x: number;
  y: number;
  /** Grows with the movement of the pointer and fades while it rests. */
  energy: number;
}

export interface Pointer {
  x: number;
  y: number;
}

export interface ParticleField {
  size: Size;
  particles: Particle[];
  halo: Halo;
  ripples: Ripple[];
  /** Areas with text, where no particle shows. */
  shields: readonly Rect[];
  pointer: Pointer | null;
  time: number;
  sinceRipple: number;
  travel: number;
}

/** A source of movement and light. Adds its part to the response of a particle that rests at home. */
type Influence = (particle: Particle, field: ParticleField, response: Response) => void;

const SPACING = 17.5;
const MAX_PARTICLES = 6_000;
const JITTER = 0.62;
const MAX_STEP_S = 1 / 30;

const SPRING = 120;
const DAMPING = 14;
const GLOW_ATTACK = 26;
const GLOW_RELEASE = 6;
const TURN_RATE = 12;

const HALO_FOLLOW = 14;
const HALO_RADIUS = 118;
const HALO_REACH = 300;
const HALO_PUSH = 46;
const HALO_INNER_WIDTH = 26;
const HALO_OUTER_WIDTH = 74;
const HALO_GLOW = 0.72;
const TRAVEL_FOR_FULL_ENERGY = 260;
const ENERGY_FADE_S = 0.9;
const ENERGY_REST = 0.01;

const RIPPLE_REACH = 330;
const RIPPLE_LIFE_S = 1.25;
const RIPPLE_WIDTH = 22;
const RIPPLE_PUSH = 17;
const RIPPLE_GLOW = 0.8;
const RIPPLE_EVERY_PX = 80;
const RIPPLE_EVERY_S = 0.12;
const LOUD_SPEED = 1_400;
const MIN_RIPPLE_POWER = 0.3;
const MAX_RIPPLES = 14;
const CLICK_POWER = 1.7;

const SHIELD_FEATHER = 16;
export const VISIBLE_GLOW = 0.02;

function approach(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

function screen(a: number, b: number): number {
  return 1 - (1 - a) * (1 - Math.min(1, b));
}

/** The pointer opens a hollow around itself, edged by a ring that wobbles like a speaker. */
const halo: Influence = (particle, { halo: { x, y, energy }, time }, response) => {
  if (energy < ENERGY_REST) return;
  const dx = particle.homeX - x;
  const dy = particle.homeY - y;
  const squared = dx * dx + dy * dy;
  if (squared > HALO_REACH * HALO_REACH || squared < 0.01) return;

  const distance = Math.sqrt(squared);
  const angle = Math.atan2(dy, dx);
  const wobble =
    0.09 * Math.sin(angle * 3 + time * 1.7) +
    0.05 * Math.sin(angle * 5 - time * 2.3) +
    0.05 * Math.sin(time * 3.1);
  const radius = HALO_RADIUS * (0.75 + 0.25 * energy) * (1 + wobble);
  const offset = distance - radius;
  const band = offset / (offset < 0 ? HALO_INNER_WIDTH : HALO_OUTER_WIDTH);
  const falloff = 1 - distance / HALO_REACH;
  const push = (HALO_PUSH * falloff * falloff * energy) / distance;
  response.pushX += dx * push;
  response.pushY += dy * push;
  response.glow = screen(response.glow, HALO_GLOW * energy * Math.exp(-band * band));
};

/** Fronts that spread from where the pointer passed. Each one pushes a particle as it goes by. */
const ripples: Influence = (particle, field, response) => {
  for (const ripple of field.ripples) {
    const dx = particle.homeX - ripple.x;
    const dy = particle.homeY - ripple.y;
    const squared = dx * dx + dy * dy;
    const outer = ripple.radius + RIPPLE_WIDTH * 2;
    const inner = Math.max(0, ripple.radius - RIPPLE_WIDTH * 2);
    if (squared > outer * outer || squared < inner * inner || squared < 0.01) continue;

    const distance = Math.sqrt(squared);
    const offset = (distance - ripple.radius) / RIPPLE_WIDTH;
    const fade = 1 - ripple.age / RIPPLE_LIFE_S;
    const crest = Math.exp(-offset * offset) * ripple.power * fade;
    response.pushX += (dx / distance) * crest * RIPPLE_PUSH;
    response.pushY += (dy / distance) * crest * RIPPLE_PUSH;
    response.glow = screen(response.glow, crest * RIPPLE_GLOW);
  }
};

const INFLUENCES: readonly Influence[] = [halo, ripples];

/** 0 over a shielded area, 1 away from it. */
function exposure(particle: Particle, shields: readonly Rect[]): number {
  const x = particle.homeX + particle.x;
  const y = particle.homeY + particle.y;
  let nearest = SHIELD_FEATHER;
  for (const shield of shields) {
    const dx = Math.max(shield.left - x, 0, x - shield.right);
    const dy = Math.max(shield.top - y, 0, y - shield.bottom);
    if (dx < nearest && dy < nearest) nearest = Math.min(nearest, Math.hypot(dx, dy));
  }
  return nearest / SHIELD_FEATHER;
}

function advanceParticle(particle: Particle, field: ParticleField, dt: number): boolean {
  const response: Response = { pushX: 0, pushY: 0, glow: 0 };
  for (const influence of INFLUENCES) influence(particle, field, response);

  particle.vx += ((response.pushX - particle.x) * SPRING - particle.vx * DAMPING) * dt;
  particle.vy += ((response.pushY - particle.y) * SPRING - particle.vy * DAMPING) * dt;
  particle.x += particle.vx * dt;
  particle.y += particle.vy * dt;

  const push = Math.hypot(response.pushX, response.pushY);
  if (push > 0.5) {
    const turn = approach(TURN_RATE, dt);
    particle.dirX += (response.pushX / push - particle.dirX) * turn;
    particle.dirY += (response.pushY / push - particle.dirY) * turn;
  }

  const target =
    response.glow > VISIBLE_GLOW
      ? response.glow * (0.55 + 0.45 * particle.variance) * exposure(particle, field.shields)
      : 0;
  particle.glow += (target - particle.glow) * approach(target > particle.glow ? GLOW_ATTACK : GLOW_RELEASE, dt);
  return particle.glow > VISIBLE_GLOW;
}

function createParticles({ width, height }: Size): Particle[] {
  const spacing = Math.max(SPACING, Math.sqrt((width * height) / MAX_PARTICLES));
  const columns = Math.ceil(width / spacing) + 1;
  const rows = Math.ceil(height / spacing) + 1;
  const particles: Particle[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const angle = Math.random() * Math.PI * 2;
      particles.push({
        homeX: (column + (row % 2) / 2 + (Math.random() - 0.5) * JITTER) * spacing,
        homeY: (row + (Math.random() - 0.5) * JITTER) * spacing,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        dirX: Math.cos(angle),
        dirY: Math.sin(angle),
        glow: 0,
        variance: Math.random(),
      });
    }
  }
  return particles;
}

function addRipple(field: ParticleField, x: number, y: number, power: number): void {
  if (field.ripples.length >= MAX_RIPPLES) field.ripples.shift();
  field.ripples.push({ x, y, power, age: 0, radius: 0 });
}

function advanceRipples(field: ParticleField, dt: number): void {
  for (const ripple of field.ripples) {
    ripple.age += dt;
    const remaining = 1 - Math.min(1, ripple.age / RIPPLE_LIFE_S);
    ripple.radius = RIPPLE_REACH * Math.sqrt(ripple.power) * (1 - remaining * remaining);
  }
  field.ripples = field.ripples.filter((ripple) => ripple.age < RIPPLE_LIFE_S);
}

function advanceHalo({ halo: center, pointer }: ParticleField, dt: number): void {
  if (pointer) {
    const follow = approach(HALO_FOLLOW, dt);
    center.x += (pointer.x - center.x) * follow;
    center.y += (pointer.y - center.y) * follow;
  }
  center.energy *= Math.exp(-dt / ENERGY_FADE_S);
}

export function createParticleField(): ParticleField {
  return {
    size: { width: 0, height: 0 },
    particles: [],
    halo: { x: 0, y: 0, energy: 0 },
    ripples: [],
    shields: [],
    pointer: null,
    time: 0,
    sinceRipple: 0,
    travel: 0,
  };
}

export function resizeField(field: ParticleField, size: Size): void {
  field.size = size;
  field.particles = createParticles(size);
}

/** Movement is what feeds the field: the faster the pointer goes, the louder its ripples. */
export function movePointer(field: ParticleField, x: number, y: number): void {
  const { halo: center, pointer } = field;
  if (!pointer || center.energy < ENERGY_REST) {
    center.x = x;
    center.y = y;
  }
  const distance = pointer ? Math.hypot(x - pointer.x, y - pointer.y) : 0;
  field.pointer = { x, y };
  field.travel += distance;
  center.energy = Math.min(1, center.energy + distance / TRAVEL_FOR_FULL_ENERGY);

  if (field.travel < RIPPLE_EVERY_PX || field.sinceRipple < RIPPLE_EVERY_S) return;
  const speed = field.travel / field.sinceRipple;
  addRipple(field, x, y, Math.min(1, Math.max(MIN_RIPPLE_POWER, speed / LOUD_SPEED)));
  field.travel = 0;
  field.sinceRipple = 0;
}

export function releasePointer(field: ParticleField): void {
  field.pointer = null;
}

export function pressPointer(field: ParticleField, x: number, y: number): void {
  addRipple(field, x, y, CLICK_POWER);
}

/** Returns false once everything is back at rest and there is nothing left to draw. */
export function advanceField(field: ParticleField, elapsedSeconds: number): boolean {
  const dt = Math.min(MAX_STEP_S, elapsedSeconds);
  field.time += dt;
  field.sinceRipple += elapsedSeconds;
  advanceHalo(field, dt);
  advanceRipples(field, dt);

  let visible = false;
  for (const particle of field.particles) {
    if (advanceParticle(particle, field, dt)) visible = true;
  }
  return visible || field.ripples.length > 0 || field.halo.energy >= ENERGY_REST;
}

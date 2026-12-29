import type { ParticleSettings, ThemeMode } from "../../types/models";
import type { Rect, Size } from "./geometry";
import {
  advanceField,
  createParticleField,
  movePointer,
  pressPointer,
  releasePointer,
  resizeField,
  tuneField,
} from "./particleField";
import { createPalette } from "./particlePalette";
import { drawField } from "./particleRenderer";
import { particleTuning } from "./particleSettings";

const FRAME_S = 1 / 60;
const MAX_PIXEL_RATIO = 2;

/** A field of particles on a canvas. Coordinates are relative to the canvas. */
export interface ParticleStage {
  configure: (settings: ParticleSettings, theme: ThemeMode) => void;
  resize: (size: Size) => void;
  move: (x: number, y: number) => void;
  press: (x: number, y: number) => void;
  leave: () => void;
  destroy: () => void;
}

/** Draws only while something moves. `measureShields` lists the areas to keep clear, once per frame. */
export function createParticleStage(
  canvas: HTMLCanvasElement,
  initial: { settings: ParticleSettings; theme: ThemeMode },
  measureShields?: () => Rect[]
): ParticleStage {
  const context = canvas.getContext("2d");
  const field = createParticleField(particleTuning(initial.settings));
  let { settings, theme } = initial;
  let calm: string | null = null;
  let frame: number | null = null;
  let last: number | null = null;

  const tick = (now: number) => {
    const elapsed = last === null ? FRAME_S : (now - last) / 1000;
    last = now;
    if (measureShields) field.shields = measureShields();
    const active = advanceField(field, elapsed);
    calm ??= getComputedStyle(canvas).color;
    if (context) drawField(context, field, createPalette(settings, theme, calm, now), settings.size / 100);
    frame = active ? requestAnimationFrame(tick) : null;
  };
  const wake = () => {
    if (frame !== null) return;
    last = null;
    frame = requestAnimationFrame(tick);
  };

  return {
    configure: (nextSettings, nextTheme) => {
      settings = nextSettings;
      theme = nextTheme;
      // Read again by the next frame, when the document already has the new theme.
      calm = null;
      canvas.style.opacity = String(settings.opacity / 100);
      tuneField(field, particleTuning(settings));
    },
    resize: (size) => {
      const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
      canvas.width = Math.round(size.width * ratio);
      canvas.height = Math.round(size.height * ratio);
      context?.setTransform(ratio, 0, 0, ratio, 0, 0);
      resizeField(field, size);
    },
    move: (x, y) => {
      movePointer(field, x, y);
      wake();
    },
    press: (x, y) => {
      pressPointer(field, x, y);
      wake();
    },
    leave: () => releasePointer(field),
    destroy: () => {
      if (frame !== null) cancelAnimationFrame(frame);
    },
  };
}

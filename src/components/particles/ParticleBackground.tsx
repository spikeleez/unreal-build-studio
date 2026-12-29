import React, { useEffect, useRef } from "react";
import type { ThemeMode } from "../../types/models";
import {
  advanceField,
  createParticleField,
  movePointer,
  pressPointer,
  releasePointer,
  resizeField,
} from "./particleField";
import { drawField, type ParticlePalette } from "./particleRenderer";
import { measureShields } from "./particleShields";

const FRAME_S = 1 / 60;
const MAX_PIXEL_RATIO = 2;
const MODAL_SELECTOR = '[aria-modal="true"]';
const FLOATING_SELECTOR = '[role="dialog"], [role="menu"]';

function readPalette(canvas: HTMLCanvasElement): ParticlePalette {
  const style = getComputedStyle(canvas);
  return { calm: style.color, crest: style.getPropertyValue("--profile-accent").trim() };
}

function isOverHub({ target }: PointerEvent): boolean {
  if (document.querySelector(MODAL_SELECTOR)) return false;
  return !(target instanceof Element && target.closest(FLOATING_SELECTOR));
}

/**
 * Dashes that only show around a moving pointer: they step aside, ripple outwards and settle back.
 * Never takes a click from the page, and stops drawing while the pointer rests.
 */
export const ParticleBackground: React.FC<{ theme: ThemeMode }> = ({ theme }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paletteRef = useRef<ParticlePalette | null>(null);

  // Read again by the next frame, when the document already has the new theme.
  useEffect(() => {
    paletteRef.current = null;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const field = createParticleField();
    const events = new AbortController();
    let frame: number | null = null;
    let last: number | null = null;

    const tick = (now: number) => {
      const elapsed = last === null ? FRAME_S : (now - last) / 1000;
      last = now;
      field.shields = measureShields();
      const active = advanceField(field, elapsed);
      paletteRef.current ??= readPalette(canvas);
      drawField(context, field, paletteRef.current);
      frame = active ? requestAnimationFrame(tick) : null;
    };
    const wake = () => {
      if (frame !== null) return;
      last = null;
      frame = requestAnimationFrame(tick);
    };

    const resize = () => {
      const size = { width: window.innerWidth, height: window.innerHeight };
      const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
      canvas.width = Math.round(size.width * ratio);
      canvas.height = Math.round(size.height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      resizeField(field, size);
    };
    const move = (event: PointerEvent) => {
      if (!isOverHub(event)) return releasePointer(field);
      movePointer(field, event.clientX, event.clientY);
      wake();
    };
    const press = (event: PointerEvent) => {
      if (!isOverHub(event)) return;
      pressPointer(field, event.clientX, event.clientY);
      wake();
    };

    const options = { signal: events.signal, passive: true, capture: true };
    window.addEventListener("resize", resize, options);
    window.addEventListener("pointermove", move, options);
    window.addEventListener("pointerdown", press, options);
    document.documentElement.addEventListener("pointerleave", () => releasePointer(field), {
      signal: events.signal,
    });

    resize();
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      events.abort();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 w-full h-full pointer-events-none text-[var(--label-secondary)]"
    />
  );
};

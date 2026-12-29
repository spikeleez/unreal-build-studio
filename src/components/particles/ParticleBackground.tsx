import React from "react";
import type { ParticleSettings, ThemeMode } from "../../types/models";
import { measureShields } from "./particleShields";
import type { ParticleStage } from "./particleStage";
import { useParticleStage } from "./useParticleStage";

const MODAL_SELECTOR = '[aria-modal="true"]';
const FLOATING_SELECTOR = '[role="dialog"], [role="menu"]';

function isOverHub({ target }: PointerEvent): boolean {
  if (document.querySelector(MODAL_SELECTOR)) return false;
  return !(target instanceof Element && target.closest(FLOATING_SELECTOR));
}

function followWindow(stage: ParticleStage): () => void {
  const events = new AbortController();
  const options = { signal: events.signal, passive: true, capture: true };
  const resize = () => stage.resize({ width: window.innerWidth, height: window.innerHeight });

  window.addEventListener("resize", resize, options);
  window.addEventListener(
    "pointermove",
    (event) => (isOverHub(event) ? stage.move(event.clientX, event.clientY) : stage.leave()),
    options
  );
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (isOverHub(event)) stage.press(event.clientX, event.clientY);
    },
    options
  );
  document.documentElement.addEventListener("pointerleave", stage.leave, { signal: events.signal });

  resize();
  return () => events.abort();
}

/**
 * Dashes that only show around a moving pointer: they step aside, ripple outwards and settle back.
 * Never takes a click from the page, and stops drawing while the pointer rests.
 */
export const ParticleBackground: React.FC<{ settings: ParticleSettings; theme: ThemeMode }> = ({
  settings,
  theme,
}) => {
  const canvasRef = useParticleStage(settings, theme, followWindow, measureShields);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 w-full h-full pointer-events-none text-[var(--label-secondary)]"
    />
  );
};

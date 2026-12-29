import React from "react";
import type { ParticleSettings, ThemeMode } from "../../types/models";
import type { ParticleStage } from "./particleStage";
import { useParticleStage } from "./useParticleStage";

const DEMO_CLICK_EVERY_MS = 4_200;

/** Moves an imaginary pointer in slow curves until the real one enters the canvas. */
function followCanvas(stage: ParticleStage, canvas: HTMLCanvasElement): () => void {
  const events = new AbortController();
  const options = { signal: events.signal, passive: true };
  let hovered = false;
  let lastClick = performance.now();
  let frame = 0;

  const local = (event: PointerEvent): [number, number] => {
    const bounds = canvas.getBoundingClientRect();
    return [event.clientX - bounds.left, event.clientY - bounds.top];
  };
  const demo = (now: number) => {
    frame = requestAnimationFrame(demo);
    if (hovered) return;
    const x = canvas.clientWidth * (0.5 + 0.34 * Math.sin(now / 760));
    const y = canvas.clientHeight * (0.5 + 0.22 * Math.sin(now / 490));
    stage.move(x, y);
    if (now - lastClick < DEMO_CLICK_EVERY_MS) return;
    lastClick = now;
    stage.press(x, y);
  };

  canvas.addEventListener(
    "pointermove",
    (event) => {
      hovered = true;
      stage.move(...local(event));
    },
    options
  );
  canvas.addEventListener("pointerdown", (event) => stage.press(...local(event)), options);
  canvas.addEventListener(
    "pointerleave",
    () => {
      hovered = false;
      stage.leave();
    },
    options
  );

  const observer = new ResizeObserver(() =>
    stage.resize({ width: canvas.clientWidth, height: canvas.clientHeight })
  );
  observer.observe(canvas);
  frame = requestAnimationFrame(demo);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    events.abort();
  };
}

/** The background in a small box, to see each option while it changes. */
export const ParticlePreview: React.FC<{ settings: ParticleSettings; theme: ThemeMode }> = ({
  settings,
  theme,
}) => {
  const canvasRef = useParticleStage(settings, theme, followCanvas);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="block w-full h-[160px] text-[var(--label-secondary)]"
    />
  );
};

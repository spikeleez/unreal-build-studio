import React, { useEffect, useRef } from "react";
import type { ThemeMode } from "../../types/models";
import { advanceField, createParticleField, emitWave, resizeField } from "./particleField";
import { drawField } from "./particleRenderer";

const FRAME_MS = 1000 / 60;
/** Leaves the processor to the build while the person is in another window. */
const BACKGROUND_INTERVAL_MS = 1000 / 24;
const MAX_PIXEL_RATIO = 2;

/** Dots that drift behind the Hub and answer to the pointer. Never takes a click from the page. */
export const ParticleBackground: React.FC<{ theme: ThemeMode }> = ({ theme }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const colorRef = useRef<string | null>(null);

  // Read again by the next frame, when the document already has the new theme.
  useEffect(() => {
    colorRef.current = null;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const field = createParticleField();
    const pointer = { inside: false, held: false };
    const events = new AbortController();
    let frame = 0;
    let last = performance.now();

    const resize = () => {
      const size = { width: window.innerWidth, height: window.innerHeight };
      const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
      canvas.width = Math.round(size.width * ratio);
      canvas.height = Math.round(size.height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      resizeField(field, size);
    };

    const track = (event: PointerEvent) => {
      field.well.x = event.clientX;
      field.well.y = event.clientY;
      pointer.inside = true;
    };
    const release = () => {
      pointer.held = false;
    };
    const leave = () => {
      pointer.inside = false;
      release();
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const elapsed = now - last;
      if (!document.hasFocus() && elapsed < BACKGROUND_INTERVAL_MS) return;
      last = now;
      advanceField(field, pointer, elapsed / FRAME_MS);
      colorRef.current ??= getComputedStyle(canvas).color;
      drawField(context, field, colorRef.current);
    };

    const options = { signal: events.signal, passive: true, capture: true };
    window.addEventListener("resize", resize, options);
    window.addEventListener("pointermove", track, options);
    window.addEventListener(
      "pointerdown",
      (event) => {
        track(event);
        pointer.held = true;
      },
      options
    );
    window.addEventListener(
      "pointerup",
      (event) => {
        if (pointer.held) emitWave(field, event.clientX, event.clientY);
        release();
      },
      options
    );
    window.addEventListener("pointercancel", release, options);
    window.addEventListener("blur", leave, options);
    document.documentElement.addEventListener("pointerleave", leave, { signal: events.signal });

    resize();
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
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

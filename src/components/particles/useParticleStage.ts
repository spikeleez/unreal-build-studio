import { useEffect, useRef, type RefObject } from "react";
import { useLatestRef } from "../../hooks/useLatestRef";
import type { ParticleSettings, ThemeMode } from "../../types/models";
import { createParticleStage, type ParticleStage } from "./particleStage";
import type { Rect } from "./geometry";

/**
 * Keeps a stage on the canvas for as long as it is mounted. `connect` feeds it with the pointer and the
 * size, and returns how to stop. Like `measureShields`, it must be stable.
 */
export function useParticleStage(
  settings: ParticleSettings,
  theme: ThemeMode,
  connect: (stage: ParticleStage, canvas: HTMLCanvasElement) => () => void,
  measureShields?: () => Rect[]
): RefObject<HTMLCanvasElement | null> {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<ParticleStage | null>(null);
  const initialRef = useLatestRef({ settings, theme });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stage = createParticleStage(canvas, initialRef.current, measureShields);
    const disconnect = connect(stage, canvas);
    stageRef.current = stage;
    return () => {
      stageRef.current = null;
      disconnect();
      stage.destroy();
    };
  }, [connect, initialRef, measureShields]);

  useEffect(() => {
    stageRef.current?.configure(settings, theme);
  }, [settings, theme]);

  return canvasRef;
}

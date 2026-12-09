import { useEffect } from "react";
import { useLatestRef } from "../../hooks/useLatestRef";
import type { UiScaleDirection } from "./appearanceModel";

const WHEEL_STEP_THRESHOLD = 60;

type UiScaleCommand = UiScaleDirection | "reset";

function commandFromKey(e: KeyboardEvent): UiScaleCommand | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  switch (e.code) {
    case "NumpadAdd":
      return "in";
    case "NumpadSubtract":
      return "out";
    case "Numpad0":
      return "reset";
  }
  switch (e.key) {
    case "+":
    case "=":
      return "in";
    case "-":
    case "_":
      return "out";
    case "0":
    case ")":
      return "reset";
  }
  return null;
}

export function useUiScaleShortcuts(
  enabled: boolean,
  onStep: (direction: UiScaleDirection) => void,
  onReset: () => void
): void {
  const stepRef = useLatestRef(onStep);
  const resetRef = useLatestRef(onReset);

  useEffect(() => {
    if (!enabled) return;
    let wheelAccumulator = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      const command = commandFromKey(e);
      if (!command) return;
      e.preventDefault();
      if (command === "reset") resetRef.current();
      else stepRef.current(command);
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      wheelAccumulator += e.deltaY;
      if (Math.abs(wheelAccumulator) < WHEEL_STEP_THRESHOLD) return;
      stepRef.current(wheelAccumulator < 0 ? "in" : "out");
      wheelAccumulator = 0;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("wheel", onWheel);
    };
  }, [enabled, resetRef, stepRef]);
}

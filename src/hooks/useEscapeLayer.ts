import { useEffect } from "react";
import { useLatestRef } from "./useLatestRef";

type EscapeHandler = () => void;

const layers: { current: EscapeHandler }[] = [];

function handleKeyDown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || layers.length === 0) return;
  event.preventDefault();
  layers[layers.length - 1].current();
}

/** Escape reaches only the layer opened last, so a popover closes before the surface under it. */
export function useEscapeLayer(open: boolean, onEscape: EscapeHandler): void {
  const handlerRef = useLatestRef(onEscape);

  useEffect(() => {
    if (!open) return;
    if (layers.length === 0) window.addEventListener("keydown", handleKeyDown);
    layers.push(handlerRef);
    return () => {
      const index = layers.indexOf(handlerRef);
      if (index >= 0) layers.splice(index, 1);
      if (layers.length === 0) window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, handlerRef]);
}

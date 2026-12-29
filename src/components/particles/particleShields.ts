import type { Rect } from "./geometry";

/**
 * Put on whatever sits directly on the window background, to keep the particles off its text.
 * The text alone is protected, unless the value is "box": then the whole element is.
 */
const SHIELD_SELECTOR = "[data-particle-shield]";

export function measureShields(): Rect[] {
  const range = document.createRange();
  return Array.from(document.querySelectorAll<HTMLElement>(SHIELD_SELECTOR), (element) => {
    const box = element.getBoundingClientRect();
    if (element.dataset.particleShield === "box") return box;

    range.selectNodeContents(element);
    const content = range.getBoundingClientRect();
    return {
      left: Math.max(content.left, box.left),
      top: Math.max(content.top, box.top),
      right: Math.min(content.right, box.right),
      bottom: Math.min(content.bottom, box.bottom),
    };
  });
}

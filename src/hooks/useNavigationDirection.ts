import { useState } from "react";

/**
 * Returns 1 when `index` moved forward since the previous render and -1 when it moved back.
 * Negative indices (items outside the ordered list) keep the last direction.
 */
export function useNavigationDirection(index: number): number {
  const [previousIndex, setPreviousIndex] = useState(index);
  const [direction, setDirection] = useState(1);

  if (index !== previousIndex) {
    setPreviousIndex(index);
    if (index >= 0 && previousIndex >= 0) {
      setDirection(index >= previousIndex ? 1 : -1);
    }
  }

  return direction;
}

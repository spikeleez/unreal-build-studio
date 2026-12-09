import { useState } from "react";

/**
 * Keeps the last non-null value so closing overlays can finish their exit
 * animation with the content they were opened with.
 */
export function useRetainedValue<T>(value: T | null | undefined): T | null {
  const [retained, setRetained] = useState<T | null>(value ?? null);
  if (value != null && value !== retained) {
    setRetained(value);
    return value;
  }
  return value ?? retained;
}

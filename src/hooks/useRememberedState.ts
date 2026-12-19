import { useCallback, useState, type Dispatch, type SetStateAction } from "react";

const sessionStore = new Map<string, unknown>();

function restoreOrInit<T>(key: string, initialValue: T | (() => T)): T {
  if (sessionStore.has(key)) return sessionStore.get(key) as T;
  const initial =
    typeof initialValue === "function" ? (initialValue as () => T)() : initialValue;
  sessionStore.set(key, initial);
  return initial;
}

/**
 * Like `useState`, but the value outlives the component for the rest of the app session,
 * so a screen restores its filters, tabs and choices when the user navigates back to it.
 */
export function useRememberedState<T>(
  key: string,
  initialValue: T | (() => T)
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => restoreOrInit(key, initialValue));

  const [trackedKey, setTrackedKey] = useState(key);
  let current = value;
  if (trackedKey !== key) {
    current = restoreOrInit(key, initialValue);
    setTrackedKey(key);
    setValue(current);
  }

  const setRemembered = useCallback<Dispatch<SetStateAction<T>>>(
    (action) => {
      setValue((prev) => {
        const next =
          typeof action === "function" ? (action as (prevState: T) => T)(prev) : action;
        sessionStore.set(key, next);
        return next;
      });
    },
    [key]
  );

  return [current, setRemembered];
}

export function readRememberedState<T>(key: string): T | undefined {
  return sessionStore.get(key) as T | undefined;
}

export function writeRememberedState<T>(key: string, value: T): void {
  sessionStore.set(key, value);
}

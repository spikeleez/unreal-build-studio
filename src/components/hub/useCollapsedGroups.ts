import { useCallback, useMemo, useState } from "react";

const STORAGE_KEY = "ubs_hub_collapsed_groups";

export interface CollapsedGroups {
  isCollapsed: (key: string) => boolean;
  setCollapsed: (keys: readonly string[], collapsed: boolean) => void;
}

function readCollapsed(): ReadonlySet<string> {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return new Set(
      Array.isArray(stored) ? stored.filter((key): key is string => typeof key === "string") : []
    );
  } catch {
    return new Set();
  }
}

function writeCollapsed(keys: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...keys]));
  } catch {
    // The state is a convenience, so a full or blocked storage only forgets it.
  }
}

/** Which engines of the Hub show only their header. Kept between launches. */
export function useCollapsedGroups(): CollapsedGroups {
  const [collapsedKeys, setCollapsedKeys] = useState(readCollapsed);

  const setCollapsed = useCallback<CollapsedGroups["setCollapsed"]>(
    (keys, collapsed) => {
      const next = new Set(collapsedKeys);
      for (const key of keys) {
        if (collapsed) next.add(key);
        else next.delete(key);
      }
      writeCollapsed(next);
      setCollapsedKeys(next);
    },
    [collapsedKeys]
  );

  return useMemo(
    () => ({ isCollapsed: (key) => collapsedKeys.has(key), setCollapsed }),
    [collapsedKeys, setCollapsed]
  );
}

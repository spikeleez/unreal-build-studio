import { useCallback, useMemo, useState } from "react";

export interface ProjectSelection {
  active: boolean;
  ids: ReadonlySet<string>;
  isSelected: (id: string) => boolean;
  start: () => void;
  stop: () => void;
  toggle: (ids: readonly string[], selected: boolean) => void;
}

const NOTHING: ReadonlySet<string> = new Set();

export function useProjectSelection(): ProjectSelection {
  const [ids, setIds] = useState<ReadonlySet<string> | null>(null);

  const start = useCallback(() => setIds(NOTHING), []);
  const stop = useCallback(() => setIds(null), []);
  const toggle = useCallback((changed: readonly string[], selected: boolean) => {
    setIds((prev) => {
      const next = new Set(prev ?? NOTHING);
      for (const id of changed) {
        if (selected) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  return useMemo(() => {
    const current = ids ?? NOTHING;
    return {
      active: ids !== null,
      ids: current,
      isSelected: (id: string) => current.has(id),
      start,
      stop,
      toggle,
    };
  }, [ids, start, stop, toggle]);
}

import { useEffect, useState } from "react";

function secondsSince(startedAt: number | null): number {
  return startedAt === null ? 0 : Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
}

/** Seconds since `startedAt` (epoch ms), ticking while it is set. */
export function useElapsedSecs(startedAt: number | null): number {
  const [elapsed, setElapsed] = useState(() => secondsSince(startedAt));

  useEffect(() => {
    setElapsed(secondsSince(startedAt));
    if (startedAt === null) return;
    const timer = window.setInterval(() => setElapsed(secondsSince(startedAt)), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  return elapsed;
}

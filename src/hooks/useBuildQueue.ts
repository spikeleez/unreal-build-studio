import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { automationApi } from "../api/automation";
import type {
  BuildQueueSnapshot,
  EnqueueBuildRequest,
  QueueMoveDirection,
} from "../types/automation";

const EMPTY_QUEUE: BuildQueueSnapshot = {
  items: [],
  paused: false,
  stopOnFailure: false,
  pausedReason: null,
};

export interface BuildQueueController {
  queue: BuildQueueSnapshot;
  error: string | null;
  enqueue: (requests: EnqueueBuildRequest[]) => Promise<void>;
  remove: (itemId: string) => Promise<void>;
  move: (itemId: string, direction: QueueMoveDirection) => Promise<void>;
  clear: () => Promise<void>;
  setPaused: (paused: boolean) => Promise<void>;
  setStopOnFailure: (stopOnFailure: boolean) => Promise<void>;
}

export function useBuildQueue(): BuildQueueController {
  const [queue, setQueue] = useState<BuildQueueSnapshot>(EMPTY_QUEUE);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | null = null;

    automationApi
      .getBuildQueue()
      .then((snapshot) => alive && setQueue(snapshot))
      .catch((e) => alive && setError(String(e)));

    listen<BuildQueueSnapshot>("build-queue-changed", (ev) => setQueue(ev.payload)).then((u) => {
      if (alive) unlisten = u;
      else u();
    });

    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  const run = useCallback(async (action: () => Promise<BuildQueueSnapshot>) => {
    try {
      setQueue(await action());
      setError(null);
    } catch (e) {
      setError(String(e));
      throw e;
    }
  }, []);

  return {
    queue,
    error,
    enqueue: useCallback(
      (requests) => run(() => automationApi.enqueueProfileBuilds(requests)),
      [run]
    ),
    remove: useCallback((itemId) => run(() => automationApi.removeQueuedBuild(itemId)), [run]),
    move: useCallback(
      (itemId, direction) => run(() => automationApi.moveQueuedBuild(itemId, direction)),
      [run]
    ),
    clear: useCallback(() => run(() => automationApi.clearBuildQueue()), [run]),
    setPaused: useCallback(
      (paused) => run(() => automationApi.setBuildQueuePaused(paused)),
      [run]
    ),
    setStopOnFailure: useCallback(
      (stopOnFailure) => run(() => automationApi.setBuildQueueStopOnFailure(stopOnFailure)),
      [run]
    ),
  };
}

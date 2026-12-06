import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import type { PipelineStartedEvent, QueueDispatchFailedEvent } from "../types/automation";

export interface AutomationRunEventHandlers {
  onAutomatedRunStarted: (event: PipelineStartedEvent) => void;
  onDispatchFailed: (event: QueueDispatchFailedEvent) => void;
}

/** Notifies about pipeline runs that were started by the queue or a schedule instead of the user. */
export function useAutomationRunEvents(handlers: AutomationRunEventHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const unsubs: (() => void)[] = [];
    let alive = true;
    const keep = (u: () => void) => (alive ? unsubs.push(u) : u());

    listen<PipelineStartedEvent>("pipeline-started", (ev) => {
      if (ev.payload.trigger.kind !== "manual") {
        handlersRef.current.onAutomatedRunStarted(ev.payload);
      }
    }).then(keep);

    listen<QueueDispatchFailedEvent>("build-queue-dispatch-failed", (ev) => {
      handlersRef.current.onDispatchFailed(ev.payload);
    }).then(keep);

    return () => {
      alive = false;
      unsubs.forEach((u) => u());
    };
  }, []);
}

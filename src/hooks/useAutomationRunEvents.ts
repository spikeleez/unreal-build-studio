import type { PipelineStartedEvent, QueueDispatchFailedEvent } from "../types/automation";
import { useTauriEvent } from "./useTauriEvent";

export interface AutomationRunEventHandlers {
  onAutomatedRunStarted: (event: PipelineStartedEvent) => void;
  onDispatchFailed: (event: QueueDispatchFailedEvent) => void;
}

/** Notifies about pipeline runs that were started by the queue or a schedule instead of the user. */
export function useAutomationRunEvents(handlers: AutomationRunEventHandlers): void {
  useTauriEvent<PipelineStartedEvent>("pipeline-started", (event) => {
    if (event.trigger.kind !== "manual") {
      handlers.onAutomatedRunStarted(event);
    }
  });

  useTauriEvent<QueueDispatchFailedEvent>("build-queue-dispatch-failed", handlers.onDispatchFailed);
}

import type { PipelineStartedEvent, QueueDispatchFailedEvent } from "../types/automation";
import { useTauriEvent } from "./useTauriEvent";

export interface AutomationRunEventHandlers {
  onRunStarted: (event: PipelineStartedEvent) => void;
  onDispatchFailed: (event: QueueDispatchFailedEvent) => void;
}

/** Follows the runs of the queue: clicks, the builds that come after them, schedules and MCP clients. */
export function useAutomationRunEvents(handlers: AutomationRunEventHandlers): void {
  useTauriEvent<PipelineStartedEvent>("pipeline-started", handlers.onRunStarted);
  useTauriEvent<QueueDispatchFailedEvent>("build-queue-dispatch-failed", handlers.onDispatchFailed);
}

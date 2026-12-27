import type { LogLineEvent } from "../../types/models";

const MAX_BUFFERED_LOG_LINES = 3500;
const TRIMMED_LOG_LINES = 2500;
const FLUSH_INTERVAL_MS = 90;

type Listener = () => void;

/**
 * Log of the current run, kept outside React state: UAT prints hundreds of lines per second,
 * and only the components that show the log should render for them.
 */
class RunLogStore {
  private lines: LogLineEvent[] = [];
  private pending: LogLineEvent[] = [];
  private flushTimer: number | null = null;
  private readonly listeners = new Set<Listener>();

  readonly subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): LogLineEvent[] => this.lines;

  append(line: LogLineEvent): void {
    this.pending.push(line);
    if (this.flushTimer === null) {
      this.flushTimer = window.setTimeout(this.flush, FLUSH_INTERVAL_MS);
    }
  }

  reset(): void {
    this.pending = [];
    this.publish([]);
  }

  private readonly flush = (): void => {
    this.flushTimer = null;
    if (this.pending.length === 0) return;
    const kept =
      this.lines.length > MAX_BUFFERED_LOG_LINES
        ? this.lines.slice(-TRIMMED_LOG_LINES)
        : this.lines;
    const next = kept.concat(this.pending);
    this.pending = [];
    this.publish(next);
  };

  private publish(next: LogLineEvent[]): void {
    this.lines = next;
    this.listeners.forEach((listener) => listener());
  }
}

export const runLogStore = new RunLogStore();

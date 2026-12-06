import { useEffect } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useLatestRef } from "./useLatestRef";

export type TauriEventHandler<T> = (payload: T) => void | Promise<void>;

/**
 * Subscribes once to a backend event and always dispatches to the latest handler,
 * so handlers can read fresh render state without re-subscribing.
 */
export function useTauriEvent<T>(eventName: string, handler: TauriEventHandler<T>): void {
  const handlerRef = useLatestRef(handler);

  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | null = null;

    listen<T>(eventName, (ev) => {
      void handlerRef.current(ev.payload);
    })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [eventName, handlerRef]);
}

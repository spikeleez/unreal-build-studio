import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/tauri";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import type { AppUpdaterSnapshot, TrayOpenedEvent, TraySnapshot } from "../../types/models";
import { applyRootAppearance } from "./trayFormatting";

export interface TrayPopupModel {
  snapshot: TraySnapshot | null;
  updater: AppUpdaterSnapshot | null;
  pinned: boolean;
  visible: boolean;
  openToken: number;
  liveElapsed: number;
  togglePinned: () => void;
}

export function useTrayPopupModel(): TrayPopupModel {
  const [snapshot, setSnapshot] = useState<TraySnapshot | null>(null);
  const [updater, setUpdater] = useState<AppUpdaterSnapshot | null>(null);
  const [pinned, setPinned] = useState(false);
  const [visible, setVisible] = useState(true);
  const [openToken, setOpenToken] = useState(0);
  const [liveElapsed, setLiveElapsed] = useState(0);

  const applySnapshot = useCallback((next: TraySnapshot | null) => {
    if (!next) return;
    setSnapshot(next);
    setLiveElapsed(next.elapsedSecs || 0);
    applyRootAppearance(next.theme, next.accentColor);
  }, []);

  const refresh = useCallback(() => {
    void api.getTraySnapshot().then(applySnapshot).catch(() => {});
    void api.getAppUpdaterSnapshot().then(setUpdater).catch(() => {});
  }, [applySnapshot]);

  useEffect(refresh, [refresh]);

  useTauriEvent<TraySnapshot>("tray-snapshot-updated", applySnapshot);
  useTauriEvent<AppUpdaterSnapshot>("app-updater-changed", setUpdater);
  useTauriEvent<TrayOpenedEvent>("tray-opened", (payload) => {
    setPinned(Boolean(payload?.pinned));
    setVisible(true);
    setOpenToken((token) => token + 1);
    refresh();
  });
  useTauriEvent<void>("tray-closed", () => setVisible(false));

  useEffect(() => {
    if (!snapshot?.isRunning) return;
    const timer = window.setInterval(() => setLiveElapsed((v) => v + 1), 1000);
    return () => window.clearInterval(timer);
  }, [snapshot?.isRunning]);

  const togglePinned = useCallback(() => {
    const next = !pinned;
    setPinned(next);
    void api
      .setTrayPinned(next)
      .then(setPinned)
      .catch(() => setPinned(!next));
  }, [pinned]);

  return { snapshot, updater, pinned, visible, openToken, liveElapsed, togglePinned };
}

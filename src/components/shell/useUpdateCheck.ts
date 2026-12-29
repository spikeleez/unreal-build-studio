import { useRef, useState } from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { AppUpdaterSnapshot } from "../../types/models";

/** Check started by hand. It downloads what it finds, but never restarts the app. */
export function useUpdateCheck(): { checking: boolean; check: () => Promise<void> } {
  const { t } = useI18n();
  const { setUpdaterSnapshot, showToast } = useWorkspace();
  const [checking, setChecking] = useState(false);
  const inFlightRef = useRef(false);

  const report = (snapshot: AppUpdaterSnapshot) => {
    if (snapshot.phase === "upToDate") {
      showToast(
        t(
          `Você já tem a versão mais nova (${snapshot.currentVersion}).`,
          `You already have the latest version (${snapshot.currentVersion}).`
        )
      );
    } else if ((snapshot.phase === "error" || snapshot.phase === "unconfigured") && snapshot.message) {
      showToast(snapshot.message);
    }
  };

  const check = async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setChecking(true);
    try {
      const snapshot = await api.checkAppUpdates(true, false);
      setUpdaterSnapshot(snapshot);
      report(snapshot);
    } catch (e) {
      showToast(String(e));
    } finally {
      inFlightRef.current = false;
      setChecking(false);
    }
  };

  return { checking, check };
}

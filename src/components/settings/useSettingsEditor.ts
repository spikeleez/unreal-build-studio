import { useCallback } from "react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useLatestRef } from "../../hooks/useLatestRef";
import type { GlobalSettings } from "../../types/models";

export interface SettingsEditor {
  settings: GlobalSettings;
  patchSettings: (partial: Partial<GlobalSettings>) => Promise<void>;
}

/** Edits the app settings one field at a time. Each change is saved right away. */
export function useSettingsEditor(): SettingsEditor {
  const { persistSettings, settings } = useWorkspace();
  const settingsRef = useLatestRef(settings);

  const patchSettings = useCallback(
    (partial: Partial<GlobalSettings>) => {
      const next = { ...settingsRef.current, ...partial };
      settingsRef.current = next;
      return persistSettings(next);
    },
    [persistSettings, settingsRef]
  );

  return { settings, patchSettings };
}

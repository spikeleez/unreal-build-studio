import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { api } from "../../api/tauri";
import { tx } from "../../i18n";
import type { AppLanguage, GlobalSecretsStatus, GlobalSettings } from "../../types/models";
import type { Translate } from "../types";

export interface SettingsState {
  settings: GlobalSettings | null;
  setSettings: Dispatch<SetStateAction<GlobalSettings | null>>;
  persistSettings: (next: GlobalSettings) => Promise<void>;
  globalSecrets: GlobalSecretsStatus;
  setGlobalSecrets: Dispatch<SetStateAction<GlobalSecretsStatus>>;
  language: AppLanguage;
  t: Translate;
}

export function useSettingsState(): SettingsState {
  const [settings, setSettings] = useState<GlobalSettings | null>(null);
  const [globalSecrets, setGlobalSecrets] = useState<GlobalSecretsStatus>({
    hasGithubPat: false,
    hasSteamPublisherKey: false,
  });

  const persistSettings = useCallback(async (next: GlobalSettings) => {
    setSettings(next);
    await api.saveGlobalSettings(next).catch(() => {});
  }, []);

  const language: AppLanguage = settings?.language || "pt-BR";
  const t = useCallback<Translate>((pt, en) => tx(language, pt, en), [language]);

  return {
    settings,
    setSettings,
    persistSettings,
    globalSecrets,
    setGlobalSecrets,
    language,
    t,
  };
}

import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { runsApi } from "../../api/runs";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry } from "../../types/models";
import { describeSteamResult, steamBuildsUrl } from "../../utils/steamBranch";

export interface SteamReleaseAction {
  id: string;
  label: string;
  run: () => void;
}

/** What puts an uploaded build on the default branch: the publisher key, the phone or the Steamworks site. */
export function useSteamRelease(entry: BuildHistoryEntry): SteamReleaseAction[] {
  const { t } = useI18n();
  const { globalSecrets, profiles, setHistory, showToast } = useWorkspace();
  const [busy, setBusy] = useState(false);

  const appId =
    entry.steamAppId ??
    profiles.find((profile) => profile.id === entry.profileId)?.steamConfig.appId ??
    "";

  const update = async (request: Promise<BuildHistoryEntry[]>) => {
    setBusy(true);
    try {
      const history = await request;
      setHistory(history);
      const updated = history.find((candidate) => candidate.id === entry.id);
      if (updated) showToast(describeSteamResult(updated, t));
    } catch (e) {
      showToast(String(e));
    } finally {
      setBusy(false);
    }
  };

  if (busy) return [{ id: "release", label: t("Conferindo na Steam", "Checking with Steam"), run: () => {} }];

  if (globalSecrets.hasSteamPublisherKey) {
    return [
      {
        id: "release",
        label:
          entry.steamLive === "awaiting_confirmation"
            ? t("Já confirmei", "I confirmed it")
            : t("Publicar", "Publish"),
        run: () => void update(runsApi.releaseToDefault(entry.id)),
      },
    ];
  }

  return [
    {
      id: "site",
      label: t("Publicar no site", "Publish on the site"),
      run: () => void openUrl(steamBuildsUrl(appId)),
    },
    {
      id: "confirm",
      label: t("Já publiquei", "Already published"),
      run: () => void update(runsApi.confirmOnDefault(entry.id)),
    },
  ];
}

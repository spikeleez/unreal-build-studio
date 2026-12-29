import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  CloudDownload,
  Folder,
  Pin,
  PinOff,
  Radio,
  RotateCcw,
  SquareTerminal,
  Upload,
} from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { BuildHistoryEntry } from "../../types/models";
import { isSamePath } from "../../utils/paths";
import { isPluginRun } from "../../utils/pluginPackages";
import { findMissingDeliveries, isWaitingToGoLive } from "../../utils/runResults";
import { usePackagedBuilds } from "../run/usePackagedBuilds";
import { useSteamRelease } from "../run/useSteamRelease";

export interface HistoryAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  run: () => void;
}

const ICON_CLASS = "w-[13px] h-[13px]";

/** What is still worth doing with a build of the history. */
export function useHistoryActions(entry: BuildHistoryEntry): HistoryAction[] {
  const { t } = useI18n();
  const {
    openSurface,
    hubPlugins,
    profile: activeProfile,
    profiles,
    refreshDiskAndSdk,
    retryRun,
    setHistory,
    settings,
    showToast,
    startPipeline,
  } = useWorkspace();

  const releaseActions = useSteamRelease(entry);
  const plugin = hubPlugins.find((item) => item.plugin.id === entry.profileId) ?? null;
  const packages = usePackagedBuilds(
    entry.profileId,
    entry.outputPath !== "" && !isPluginRun(entry)
  );
  const isFolderOnDisk = isPluginRun(entry)
    ? entry.outputSizeBytes > 0
    : Boolean(
        packages?.some(
          ({ storage, location }) => storage === "folder" && isSamePath(location, entry.outputPath)
        )
      );
  const project = profiles.find((item) => item.id === entry.profileId) ?? null;
  const succeeded = entry.status === "success";
  const driveLink = entry.cloudUploads?.find((upload) => upload.webViewLink)?.webViewLink;

  const attempt = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (e) {
      showToast(String(e));
    }
  };

  const updateHistory = (load: () => Promise<BuildHistoryEntry[]>) =>
    attempt(async () => setHistory(await load()));

  const retryLabel = (): string => {
    if (project && findMissingDeliveries(entry, project).length > 0) {
      return t("Enviar de novo", "Upload again");
    }
    return succeeded ? t("Gerar de novo", "Build again") : t("Tentar de novo", "Try again");
  };

  const actions: HistoryAction[] = [];

  if (entry.logFilePath) {
    actions.push({
      id: "log",
      label: t("Ver log", "View log"),
      icon: <SquareTerminal className={ICON_CLASS} />,
      run: () =>
        openSurface("console", { params: { historyEntryId: entry.id }, returnTo: "activity" }),
    });
  }
  if (isFolderOnDisk) {
    actions.push({
      id: "folder",
      label: t("Abrir pasta", "Open folder"),
      icon: <Folder className={ICON_CLASS} />,
      run: () => void attempt(() => api.openFolderInExplorer(entry.outputPath)),
    });
  }
  if (driveLink) {
    actions.push({
      id: "drive",
      label: t("Abrir no Drive", "Open in Drive"),
      icon: <CloudDownload className={ICON_CLASS} />,
      run: () => void attempt(() => openUrl(driveLink)),
    });
  }
  if (isWaitingToGoLive(entry)) {
    actions.push(
      ...releaseActions.map((action) => ({ ...action, icon: <Radio className={ICON_CLASS} /> }))
    );
  }
  if (project && succeeded && entry.outputPath && !entry.steamUploaded) {
    actions.push({
      id: "steam",
      label: t("Enviar para a Steam", "Upload to Steam"),
      icon: <Upload className={ICON_CLASS} />,
      run: () => void startPipeline("steam_only", entry.outputPath, project),
    });
  }
  if (project || plugin) {
    actions.push({
      id: "retry",
      label: retryLabel(),
      icon: <RotateCcw className={ICON_CLASS} />,
      run: () => void retryRun(entry),
    });
  }
  if (succeeded && entry.outputPath) {
    actions.push({
      id: "pin",
      label: entry.pinned
        ? t("Permitir limpeza", "Allow cleanup")
        : t("Proteger da limpeza", "Keep from cleanup"),
      icon: entry.pinned ? <PinOff className={ICON_CLASS} /> : <Pin className={ICON_CLASS} />,
      run: () =>
        void updateHistory(async () => {
          const next = await api.togglePinHistoryEntry(entry.id, !entry.pinned);
          void refreshDiskAndSdk(activeProfile, settings);
          return next;
        }),
    });
  }
  return actions;
}

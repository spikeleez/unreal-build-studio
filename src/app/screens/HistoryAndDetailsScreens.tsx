import React from "react";
import { api } from "../../api/tauri";
import type { BuildHistoryEntry } from "../../types/models";
import { BuildDetailsView, HistoryView } from "../../views/HistoryAndDetailsView";
import { useWorkspace } from "../AppControllerContext";

export const HistoryScreen: React.FC = () => {
  const {
    diskInfo,
    exportHistoryCsv,
    history,
    openBuildDetails,
    profile,
    profiles,
    refreshDiskAndSdk,
    setCleanupModalOpen,
    setHistory,
    setScreen,
    settings,
    showToast,
    t,
  } = useWorkspace();

  return (
    <HistoryView
      profile={profile}
      profiles={profiles}
      history={history}
      diskInfo={diskInfo}
      onSelectEntry={openBuildDetails}
      onExportCsv={() => void exportHistoryCsv()}
      onOpenCleanupModal={() => setCleanupModalOpen(true)}
      onClearHistory={async () => {
        await api.clearBuildHistory();
        setHistory([]);
        void refreshDiskAndSdk(profile, settings);
        showToast(t("Histórico de builds limpo.", "Build history cleared."));
      }}
      onNavigate={setScreen}
    />
  );
};

export const BuildDetailsScreen: React.FC<{ entry: BuildHistoryEntry }> = ({ entry: shownEntry }) => {
  const {
    changeProfile,
    openReview,
    profile,
    refreshDiskAndSdk,
    setExistingUploadDir,
    setSelectedHistoryEntry,
    setHistory,
    setScreen,
    settings,
    showToast,
    t,
  } = useWorkspace();

  return (
    <BuildDetailsView
      entry={shownEntry}
      profile={profile}
      onTogglePin={async (entry) => {
        const nextList = await api.togglePinHistoryEntry(
          entry.id,
          !entry.pinned
        );
        setHistory(nextList);
        const updated = nextList.find((h) => h.id === entry.id) ?? null;
        setSelectedHistoryEntry(updated);
        void refreshDiskAndSdk(profile, settings);
        showToast(
          !entry.pinned
            ? t(
                "Build fixada contra limpeza automática.",
                "Build pinned against automatic cleanup."
              )
            : t("Build desafixada.", "Build unpinned.")
        );
      }}
      onRepeatUploadForEntry={(entry) => {
        setExistingUploadDir(entry.outputPath);
        openReview("upload");
      }}
      onBuildFromCommit={(sha, branch) => {
        changeProfile({
          ...profile,
          gitConfig: {
            ...profile.gitConfig,
            targetMode: "commit",
            targetBranch: branch || profile.gitConfig.targetBranch,
            targetCommit: sha,
          },
        });
        setScreen("source");
      }}
      onNavigate={setScreen}
    />
  );
};

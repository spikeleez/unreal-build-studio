import React from "react";
import { api } from "../../api/tauri";
import { SettingsView } from "../../views/SettingsView";
import { useWorkspace } from "../AppControllerContext";

export const SettingsScreen: React.FC = () => {
  const {
    engines,
    globalSecrets,
    ides,
    isRunning,
    profile,
    rescanEnvironment,
    rescanning,
    saveSettingsNow,
    setGlobalSecrets,
    setPatchNotesOpen,
    setScreen,
    setSettings,
    setUpdaterSnapshot,
    settings,
    settingsRequestedTab,
    showToast,
    t,
    updateStatus,
    updaterSnapshot,
  } = useWorkspace();

  return (
    <SettingsView
      settings={settings}
      profile={profile}
      engines={engines}
      ides={ides}
      globalSecretsStatus={globalSecrets}
      updateStatus={updateStatus}
      updaterSnapshot={updaterSnapshot}
      isRunning={isRunning}
      rescanning={rescanning}
      onChangeSettings={(s) => setSettings(s)}
      onSaveSettingsNow={(s) => void saveSettingsNow(s)}
      onRescanEnvironment={() => void rescanEnvironment()}
      onSaveGithubPat={async (pat) => {
        const st = await api.setGithubPat(pat);
        setGlobalSecrets(st);
        showToast(
          st.hasGithubPat
            ? t("GitHub PAT salvo no cofre DPAPI.", "GitHub PAT saved in DPAPI vault.")
            : t("GitHub PAT removido.", "GitHub PAT removed.")
        );
      }}
      onUpdaterSnapshot={(snap) => setUpdaterSnapshot(snap)}
      onNavigate={setScreen}
      requestedTab={settingsRequestedTab}
      onOpenPatchNotes={() => setPatchNotesOpen(true)}
      onReopenWelcome={() => setScreen("welcome")}
    />
  );
};

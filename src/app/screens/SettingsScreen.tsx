import React from "react";
import { api } from "../../api/tauri";
import { SettingsView } from "../../views/SettingsView";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";
import { DEFAULT_UI_SCALE_PERCENT, UI_SCALE_STEPS } from "../appearance/appearanceModel";

export const SettingsScreen: React.FC = () => {
  const { appearance } = useAppControllerContext();
  const {
    engines,
    globalSecrets,
    ides,
    isRunning,
    profile,
    profiles,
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
      profiles={profiles}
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
      appearanceControls={{
        appearance: appearance.appearance,
        scaleSteps: UI_SCALE_STEPS,
        defaultScalePercent: DEFAULT_UI_SCALE_PERCENT,
        onChange: appearance.updateAppearance,
        onStepScale: appearance.stepUiScale,
        onResetScale: appearance.resetUiScale,
      }}
    />
  );
};

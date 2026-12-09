import React from "react";
import { api } from "../../api/tauri";
import { OnboardingView } from "../../views/OnboardingAndOverviewView";
import { HubOverviewView } from "../../views/HubOverviewView";
import { useWorkspace } from "../AppControllerContext";

export const OnboardingScreen: React.FC = () => {
  const {
    browseUproject,
    changeProfile,
    engines,
    gitStatus,
    ides,
    importProfileJson,
    inspection,
    profile,
    refreshDiskAndSdk,
    rescanEnvironment,
    rescanning,
    setScreen,
    settings,
  } = useWorkspace();

  return (
    <OnboardingView
      profile={profile}
      settings={settings}
      engines={engines}
      ides={ides}
      inspection={inspection}
      gitStatus={gitStatus}
      busy={rescanning}
      onChangeProfile={changeProfile}
      onBrowseUproject={() => void browseUproject()}
      onRescanEnv={() => void rescanEnvironment()}
      onImportProfile={() => void importProfileJson()}
      onCompleteOnboarding={() => {
        void api.saveProfile(profile);
        void refreshDiskAndSdk(profile, settings);
        setScreen("overview");
      }}
    />
  );
};

export const OverviewScreen: React.FC = () => {
  const {
    changeProfile,
    createHubGameProfile,
    deleteProfile,
    diskInfo,
    engines,
    gitStatus,
    history,
    ides,
    importProfileJson,
    inspection,
    isRunning,
    openBuildDetails,
    openExportProfile,
    openPlatformBuild,
    persistSettings,
    profile,
    profiles,
    refreshProjectAndGit,
    rescanEnvironment,
    rescanning,
    resetProjectToRepo,
    saveProjectToRepo,
    saveSpecificProfile,
    selectProfile,
    setCancelModalOpen,
    setScreen,
    settings,
    showToast,
  } = useWorkspace();

  return (
    <HubOverviewView
      profiles={profiles}
      activeProfile={profile}
      settings={settings}
      engines={engines}
      ides={ides}
      diskInfo={diskInfo}
      inspection={inspection}
      gitStatus={gitStatus}
      history={history}
      rescanning={rescanning}
      isRunning={isRunning}
      onPersistSettings={persistSettings}
      onRescanEnvironment={rescanEnvironment}
      onSelectProfile={selectProfile}
      onChangeProfile={changeProfile}
      onSaveSpecificProfile={async (updated) => {
        await saveSpecificProfile(updated);
      }}
      onCreateGameProfile={createHubGameProfile}
      onResetToRepo={async (p) => {
        await resetProjectToRepo(p, null);
      }}
      onSaveToRepo={async (p) => {
        await saveProjectToRepo(p);
      }}
      onExportConfig={(p) => void openExportProfile(p)}
      onImportConfig={importProfileJson}
      onDeleteProfile={async (p) => {
        await deleteProfile(p);
      }}
      onRefreshActiveGit={async () => {
        await refreshProjectAndGit(profile, true);
      }}
      onNavigate={setScreen}
      onOpenPlatformBuild={openPlatformBuild}
      onOpenBuildDetails={openBuildDetails}
      onCancelPipeline={() => setCancelModalOpen(true)}
      onShowToast={showToast}
    />
  );
};

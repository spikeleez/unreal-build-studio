import React from "react";
import { api } from "../../api/tauri";
import { OnboardingView } from "../../views/OnboardingAndOverviewView";
import { HubOverviewView } from "../../views/HubOverviewView";
import { useWorkspace } from "../AppControllerContext";
import { resolveQuickBuildPlatform } from "../../utils/buildConfigurations";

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
    compileProjectCpp,
    cppCompileByProfile,
    createHubGameProfile,
    deleteProfile,
    dismissCppCompileStatus,
    diskInfo,
    elapsedSecs,
    engines,
    gitStatus,
    history,
    ides,
    importProfileJson,
    inspection,
    isRunning,
    openAutoDetectModal,
    openBuildDetails,
    openExportProfile,
    openProjectOverlay,
    persistSettings,
    profile,
    profiles,
    progress,
    quickStartPlatformBuild,
    openPlatformBuild,
    refreshProjectAndGit,
    rescanEnvironment,
    rescanning,
    resetProjectToRepo,
    runningProfileId,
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
      runningProfileId={runningProfileId}
      runProgress={progress}
      elapsedSecs={elapsedSecs}
      cppCompileByProfile={cppCompileByProfile}
      onPersistSettings={persistSettings}
      onRescanEnvironment={rescanEnvironment}
      onOpenAutoDetect={() => void openAutoDetectModal(false)}
      onCompileProjectCpp={compileProjectCpp}
      onDismissCppCompile={dismissCppCompileStatus}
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
      onOpenProjectOverlay={(p, tab) => void openProjectOverlay(p, tab)}
      onQuickStartPlatformBuild={quickStartPlatformBuild}
      onOpenPlatformBuild={(p) => openPlatformBuild(p, resolveQuickBuildPlatform(p.unrealConfig))}
      onOpenBuildDetails={openBuildDetails}
      onCancelPipeline={() => setCancelModalOpen(true)}
      onShowToast={showToast}
    />
  );
};

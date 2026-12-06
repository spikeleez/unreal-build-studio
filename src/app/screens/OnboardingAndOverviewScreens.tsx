import React from "react";
import { api } from "../../api/tauri";
import { OnboardingView, OverviewView } from "../../views/OnboardingAndOverviewView";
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
    diskInfo,
    engines,
    gitStatus,
    history,
    ides,
    inspection,
    isRunning,
    openBuildDetails,
    openReview,
    profile,
    setScreen,
    settings,
    showToast,
    startPipeline,
    t,
  } = useWorkspace();

  return (
    <OverviewView
      profile={profile}
      authorDisplayName={settings.authorDisplayName}
      engines={engines}
      ides={ides}
      inspection={inspection}
      gitStatus={gitStatus}
      history={history}
      diskInfo={diskInfo}
      isRunning={isRunning}
      onNavigate={setScreen}
      onOpenUnrealEditor={() => {
        api
          .openInUnrealEditor(
            profile.uprojectPath,
            profile.engineIdOverride
          )
          .catch((e) =>
            showToast(
              t(
                `Erro abrindo Unreal Editor: ${String(e)}`,
                `Failed to open Unreal Editor: ${String(e)}`
              )
            )
          );
      }}
      onOpenIde={(ideId) => {
        api
          .openInIde(profile.uprojectPath, ideId)
          .catch((e) =>
            showToast(
              t(
                `Erro abrindo IDE: ${String(e)}`,
                `Failed to open IDE: ${String(e)}`
              )
            )
          );
      }}
      onRunPipelineMode={(m) => void startPipeline(m)}
      onSelectBuildDetails={(entry) => {
        openBuildDetails(entry);
      }}
      onOpenReviewWithScope={(sc) => {
        openReview(sc);
      }}
    />
  );
};

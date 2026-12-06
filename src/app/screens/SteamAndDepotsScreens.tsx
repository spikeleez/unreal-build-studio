import React from "react";
import { api } from "../../api/tauri";
import { DepotsView, SteamGuardView, SteamView } from "../../views/SteamAndDepotsView";
import { useWorkspace } from "../AppControllerContext";

export const SteamScreen: React.FC = () => {
  const {
    changeProfile,
    existingUploadDir,
    inspectSteamSdk,
    isRunning,
    openReview,
    profile,
    profileSecrets,
    sdkInfo,
    setExistingUploadDir,
    setProfileSecrets,
    setScreen,
    settings,
    showToast,
    startPipeline,
    t,
  } = useWorkspace();

  return (
    <SteamView
      profile={profile}
      defaultSdkPath={settings.defaultSteamSdkPath}
      sdkInfo={sdkInfo}
      secretsStatus={profileSecrets}
      existingUploadDir={existingUploadDir}
      isRunning={isRunning}
      onChangeProfile={changeProfile}
      onChangeExistingUploadDir={setExistingUploadDir}
      onSaveSteamSecrets={async (username, password) => {
        const st = await api.updateProfileSecrets(profile.id, {
          steamUsername: username,
          steamPassword: password,
        });
        setProfileSecrets(st);
        showToast(
          t(
            "Credenciais Steam protegidas no cofre DPAPI.",
            "Steam credentials protected in DPAPI vault."
          )
        );
      }}
      onPickSdkDir={async () => {
        const dir = await api.pickFolder(
          t(
            "Selecionar pasta raiz do Steamworks SDK",
            "Select Steamworks SDK root folder"
          )
        );
        if (dir) {
          changeProfile({
            ...profile,
            steamConfig: {
              ...profile.steamConfig,
              steamSdkPathOverride: dir,
            },
          });
          inspectSteamSdk(dir);
        }
      }}
      onReinspectSdk={() =>
        inspectSteamSdk(
          profile.steamConfig.steamSdkPathOverride.trim() || settings.defaultSteamSdkPath
        )
      }
      onPickExistingArtifactDir={async () => {
        const dir = await api.pickFolder(
          t(
            "Selecionar pasta da build pronta para enviar",
            "Select packaged build folder ready to upload"
          ),
          profile.outputConfig.outputRootDir
        );
        if (dir) setExistingUploadDir(dir);
      }}
      onOpenReviewUpload={() => openReview("upload")}
      onOpenReviewFull={() => openReview("full")}
      onTestSteamLogin={() => void startPipeline("steam_login_test")}
      onNavigate={setScreen}
    />
  );
};

export const DepotsScreen: React.FC = () => {
  const {
    changeProfile,
    openReview,
    previewOutDir,
    profile,
    setScreen,
    vdfPreview,
  } = useWorkspace();

  return (
    <DepotsView
      profile={profile}
      vdfPreview={vdfPreview}
      previewOutDir={previewOutDir}
      onChangeProfile={changeProfile}
      onPreviewDryRunSteam={() => {
        changeProfile({
          ...profile,
          steamConfig: { ...profile.steamConfig, previewOnly: true },
        });
        openReview("upload");
      }}
      onNavigate={setScreen}
    />
  );
};

export const SteamGuardScreen: React.FC = () => {
  const {
    clearSteamGuardPrompt,
    isRunning,
    profile,
    profileSecrets,
    setCancelModalOpen,
    setScreen,
    showToast,
    startPipeline,
    steamGuardPrompt,
    t,
  } = useWorkspace();

  return (
    <SteamGuardView
      profile={profile}
      secretsStatus={profileSecrets}
      promptMessage={steamGuardPrompt?.message || null}
      promptType={steamGuardPrompt?.promptType || null}
      isRunning={isRunning}
      onSubmitCode={async (code) => {
        try {
          await api.sendSteamGuardInput(code);
          clearSteamGuardPrompt();
          setScreen("run");
        } catch (e) {
          showToast(
            t(
              `Erro enviando código: ${String(e)}`,
              `Error sending code: ${String(e)}`
            )
          );
        }
      }}
      onTriggerLoginTest={() => void startPipeline("steam_login_test")}
      onCancelPipeline={() => setCancelModalOpen(true)}
      onNavigate={setScreen}
    />
  );
};

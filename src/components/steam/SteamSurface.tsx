import React from "react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import { ProjectSteamPanel } from "../projectPage/ProjectSteamPanel";
import { SurfaceBody } from "../surface/ForgeSurface";

export const SteamSurface: React.FC<SurfaceProps<"steam">> = () => {
  const { t } = useI18n();
  const {
    changeProfile,
    inspectSteamSdk,
    isRunning,
    openSurface,
    profile,
    profileSecrets,
    sdkInfo,
    setProfileSecrets,
    settings,
    showToast,
    startPipeline,
    vdfPreview,
  } = useWorkspace();

  const saveSecrets = async (steamUsername?: string, steamPassword?: string) => {
    setProfileSecrets(await api.updateProfileSecrets(profile.id, { steamUsername, steamPassword }));
    showToast(t("Credenciais da Steam guardadas.", "Steam credentials saved."));
  };

  const pickSdk = async () => {
    const dir = await api.pickFolder(
      t("Selecionar a pasta do Steamworks SDK", "Select the Steamworks SDK folder")
    );
    if (!dir) return;
    changeProfile({
      ...profile,
      steamConfig: { ...profile.steamConfig, steamSdkPathOverride: dir },
    });
    inspectSteamSdk(dir);
  };

  const uploadFolder = async () => {
    const dir = await api.pickFolder(
      t("Selecionar a build pronta para enviar", "Select the finished build to upload"),
      profile.outputConfig.outputRootDir
    );
    if (dir) await startPipeline("steam_only", dir, profile);
  };

  return (
    <SurfaceBody>
      <ProjectSteamPanel
        profile={profile}
        defaultSdkPath={settings.defaultSteamSdkPath}
        sdkInfo={sdkInfo}
        secretsStatus={profileSecrets}
        vdfPreview={vdfPreview}
        isRunning={isRunning}
        onChangeProfile={changeProfile}
        onSaveSteamSecrets={(u, p) => void saveSecrets(u, p)}
        onPickSdkDir={() => void pickSdk()}
        onReinspectSdk={() =>
          inspectSteamSdk(
            profile.steamConfig.steamSdkPathOverride.trim() || settings.defaultSteamSdkPath
          )
        }
        onOpenSteamGuard={() => void startPipeline("steam_login_test", null, profile)}
        onOpenGlobalSteamSettings={() =>
          openSurface("settings", { params: { section: "environment" }, returnTo: "steam" })
        }
        onUploadExistingBuild={() => void uploadFolder()}
      />
    </SurfaceBody>
  );
};

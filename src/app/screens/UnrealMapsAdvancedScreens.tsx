import React from "react";
import { api } from "../../api/tauri";
import { AdvancedUnrealView, MapsPickerView, UnrealView } from "../../views/UnrealMapsAdvancedView";
import { buildSteamRecommendedUnrealConfig } from "../../utils/format";
import { useWorkspace } from "../AppControllerContext";

export const UnrealScreen: React.FC = () => {
  const {
    changeProfile,
    engines,
    inspection,
    profile,
    setScreen,
  } = useWorkspace();

  return (
    <UnrealView
      profile={profile}
      engines={engines}
      inspection={inspection}
      onChangeProfile={changeProfile}
      onNavigate={setScreen}
    />
  );
};

export const MapsScreen: React.FC = () => {
  const {
    changeProfile,
    inspection,
    profile,
    refreshProjectAndGit,
    resetProjectToRepo,
    saveProjectToRepo,
    setScreen,
  } = useWorkspace();

  return (
    <MapsPickerView
      profile={profile}
      inspection={inspection}
      onChangeProfile={changeProfile}
      onReinspectProject={() => void refreshProjectAndGit(profile, false)}
      onResetToRepo={() => void resetProjectToRepo(profile, profile.unrealConfig.configuration)}
      onSaveToRepo={() => void saveProjectToRepo(profile)}
      onNavigate={setScreen}
    />
  );
};

export const AdvancedScreen: React.FC = () => {
  const {
    changeProfile,
    engines,
    gitStatus,
    inspection,
    profile,
    profileSecrets,
    setProfileSecrets,
    setScreen,
    showToast,
    t,
    uatPreviewCmd,
  } = useWorkspace();

  return (
    <AdvancedUnrealView
      profile={profile}
      engines={engines}
      inspection={inspection}
      gitStatus={gitStatus}
      uatPreviewCmd={uatPreviewCmd}
      secretsStatus={profileSecrets}
      onChangeProfile={changeProfile}
      onUpdatePakSignPassword={async (pwd) => {
        const st = await api.updateProfileSecrets(profile.id, {
          pakSignPassword: pwd,
        });
        setProfileSecrets(st);
        showToast(
          t(
            "Senha da chave salva no cofre DPAPI.",
            "Key password saved in DPAPI vault."
          )
        );
      }}
      onPickKeyFile={async (field) => {
        const file = await api.pickFile(
          t(
            "Selecionar arquivo de chave Unreal",
            "Select Unreal key file"
          ),
          [{ name: "Key File", extensions: ["json", "txt", "key"] }]
        );
        if (file) {
          changeProfile({
            ...profile,
            unrealConfig: {
              ...profile.unrealConfig,
              [field]: file,
            },
          });
        }
      }}
      onResetDefaults={() => {
        changeProfile({
          ...profile,
          unrealConfig: buildSteamRecommendedUnrealConfig(
            profile.unrealConfig
          ),
        });
        showToast(
          t(
            "Flags restauradas para o padrão recomendado da Steam.",
            "Flags reset to Steam recommended defaults."
          )
        );
      }}
      onSaveAndBack={() => {
        void api.saveProfile(profile);
        setScreen("unreal");
      }}
      onNavigate={setScreen}
    />
  );
};

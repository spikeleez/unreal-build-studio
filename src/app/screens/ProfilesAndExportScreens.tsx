import React from "react";
import { api } from "../../api/tauri";
import type { BuildProfile } from "../../types/models";
import { ExportProfileView, ProfilesView } from "../../views/ProfilesAndExportView";
import { useWorkspace } from "../AppControllerContext";

export const ProfilesScreen: React.FC = () => {
  const {
    changeProfile,
    deleteProfile,
    engines,
    history,
    importProfileJson,
    isRunning,
    openExportProfile,
    profile,
    profiles,
    requestDuplicateProfile,
    requestNewProfile,
    selectProfile,
    setScreen,
  } = useWorkspace();

  return (
    <ProfilesView
      profiles={profiles}
      activeProfile={profile}
      engines={engines}
      history={history}
      isRunning={isRunning}
      onSelectProfile={(id) => void selectProfile(id)}
      onChangeProfileColor={(profileId, color) => {
        const target = profiles.find((p) => p.id === profileId);
        if (!target) return;
        changeProfile({ ...target, accentColor: color });
      }}
      onNewProfile={requestNewProfile}
      onDuplicateProfile={requestDuplicateProfile}
      onDeleteProfile={deleteProfile}
      onImportProfileJson={() => void importProfileJson()}
      onOpenExportProfile={(p) => void openExportProfile(p)}
      onNavigate={setScreen}
    />
  );
};

export const ExportProfileScreen: React.FC<{ target: BuildProfile }> = ({ target }) => {
  const {
    exportedJson,
    setScreen,
    showToast,
    t,
  } = useWorkspace();

  return (
    <ExportProfileView
      profile={target}
      exportedJson={exportedJson}
      onSaveToFile={async (fileName) => {
        const path = await api.saveJsonFile(fileName);
        if (!path) return;
        await api.writeTextFile(path, exportedJson);
        showToast(
          t(
            `Perfil exportado com segurança para ${path}`,
            `Profile safely exported to ${path}`
          )
        );
      }}
      onNavigate={setScreen}
    />
  );
};

import React from "react";
import { NotificationsView } from "../../views/NotificationsView";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";

export const NotificationsScreen: React.FC = () => {
  const { actions } = useAppControllerContext();
  const {
    changeProfile,
    isRunning,
    openSettings,
    profile,
    profiles,
    selectProfile,
    setScreen,
    settings,
  } = useWorkspace();

  return (
    <NotificationsView
      profile={profile}
      profiles={profiles}
      settings={settings}
      isRunning={isRunning}
      onSelectProfile={(id) => void selectProfile(id)}
      onChangeProfile={changeProfile}
      onSaveSettings={(next) => void actions.saveSettingsNow(next)}
      onOpenNotificationSettings={() => openSettings("notifications")}
      onNavigate={setScreen}
    />
  );
};

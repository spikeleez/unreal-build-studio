import React from "react";
import { NotificationsView } from "../../views/NotificationsView";
import { useWorkspace } from "../AppControllerContext";

export const NotificationsScreen: React.FC = () => {
  const { changeProfile, isRunning, profile, setScreen } = useWorkspace();

  return (
    <NotificationsView
      profile={profile}
      isRunning={isRunning}
      onChangeProfile={changeProfile}
      onNavigate={setScreen}
    />
  );
};

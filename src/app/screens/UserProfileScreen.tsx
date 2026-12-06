import React from "react";
import { UserProfileView } from "../../views/UserProfileView";
import { useWorkspace } from "../AppControllerContext";

export const UserProfileScreen: React.FC = () => {
  const {
    history,
    persistSettings,
    profile,
    profiles,
    setScreen,
    settings,
  } = useWorkspace();

  return (
    <UserProfileView
      settings={settings}
      profiles={profiles}
      activeProfile={profile}
      history={history}
      onChangeSettings={(next) => {
        void persistSettings(next);
      }}
      onNavigate={setScreen}
      onReopenWelcome={() => setScreen("welcome")}
    />
  );
};

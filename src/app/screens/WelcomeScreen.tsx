import React from "react";
import { WelcomeView } from "../../views/WelcomeAndPatchNotesView";
import { useWorkspace } from "../AppControllerContext";

export const WelcomeScreen: React.FC = () => {
  const {
    changeTheme,
    completeWelcome,
    currentAppVersion,
    persistSettings,
    setPatchNotesOpen,
    settings,
    theme,
  } = useWorkspace();

  return (
    <WelcomeView
      settings={settings}
      theme={theme}
      appVersion={currentAppVersion}
      onChangeSettings={(next) => {
        void persistSettings(next);
      }}
      onChangeTheme={(nextTheme, ev) => void changeTheme(nextTheme, ev)}
      onOpenPatchNotes={() => setPatchNotesOpen(true)}
      onCompleteWelcome={completeWelcome}
    />
  );
};

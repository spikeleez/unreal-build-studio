import React from "react";
import { WelcomeView } from "../../views/WelcomeAndPatchNotesView";
import { useWorkspace } from "../AppControllerContext";

export const WelcomeScreen: React.FC = () => {
  const {
    changeProfile,
    changeTheme,
    completeWelcome,
    currentAppVersion,
    persistSettings,
    profile,
    setPatchNotesOpen,
    settings,
    theme,
  } = useWorkspace();

  return (
    <WelcomeView
      settings={settings}
      activeProfile={profile}
      theme={theme}
      appVersion={currentAppVersion}
      onChangeSettings={(next) => {
        void persistSettings(next);
      }}
      onChangeTheme={(nextTheme, ev) =>
        void changeTheme(nextTheme, ev)
      }
      onChangeAccent={(accent) => {
        changeProfile({
          ...profile,
          accentColor: accent,
        });
      }}
      onOpenPatchNotes={() => setPatchNotesOpen(true)}
      onCompleteWelcome={completeWelcome}
    />
  );
};

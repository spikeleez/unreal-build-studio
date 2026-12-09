import React from "react";
import { ForgeSidebar } from "../../components/ForgeUI";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";

export const AppSidebar: React.FC = () => {
  const { profilesState } = useAppControllerContext();
  const {
    changeTheme,
    currentAppVersion,
    diskInfo,
    openSettings,
    screen,
    setScreen,
    settings,
    theme,
    toggleSidebarMode,
    updaterSnapshot,
  } = useWorkspace();

  return (
    <ForgeSidebar
      screen={screen}
      onNavigate={(nextScreen) => {
        if (nextScreen === "settings") {
          openSettings(null);
          return;
        }
        setScreen(nextScreen);
      }}
      theme={theme}
      onChangeTheme={(nextTheme, e) => void changeTheme(nextTheme, e)}
      sidebarMode={settings.sidebarMode ?? "expanded"}
      onToggleSidebarMode={toggleSidebarMode}
      diskInfo={diskInfo}
      appVersion={currentAppVersion}
      dirtyDraft={profilesState.dirtyDraft}
      updaterSnapshot={updaterSnapshot}
      onOpenUpdates={() => openSettings("updates")}
    />
  );
};

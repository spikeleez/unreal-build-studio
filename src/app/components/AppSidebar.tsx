import React from "react";
import { ForgeSidebar, type ScreenId } from "../../components/ForgeUI";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";
import { PROJECT_SCOPED_SCREENS } from "../projectSections";

const HUB_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>([
  ...PROJECT_SCOPED_SCREENS,
  "onboarding",
  "review",
  "run",
  "failure",
  "cancelled",
]);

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
      hubScreens={HUB_SCREENS}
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

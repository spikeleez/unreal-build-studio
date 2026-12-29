import React from "react";
import { MotionPreferenceProvider } from "./components/motion/MotionPreference";
import { AppTitleBar } from "./components/shell/AppTitleBar";
import { StartupSplash } from "./components/StartupSplash";
import { AppControllerProvider } from "./app/AppControllerContext";
import { AppGlobalModals } from "./app/components/AppGlobalModals";
import { AppNotificationStack } from "./app/components/AppNotificationStack";
import { MainWindow } from "./app/components/MainWindow";
import { UiScaleIndicator } from "./app/components/UiScaleIndicator";
import { useAppController } from "./app/useAppController";
import { I18nProvider } from "./i18n";

export const App: React.FC = () => {
  const controller = useAppController();
  const { booting, startup, language, closeFlow, appearance } = controller;
  const settings = controller.settingsState.settings;
  const ready = !booting && Boolean(settings) && Boolean(controller.profilesState.activeProfile);

  return (
    <I18nProvider language={language}>
      <MotionPreferenceProvider level={appearance.resolvedMotionLevel}>
        <div className="relative h-screen w-screen overflow-hidden flex flex-col pt-[44px] forge-ambient-window text-[var(--label-primary)]">
          {ready ? (
            <AppControllerProvider controller={controller}>
              <MainWindow />
              <AppGlobalModals />
              <AppNotificationStack />
              <UiScaleIndicator controller={appearance} />
            </AppControllerProvider>
          ) : (
            <>
              <AppTitleBar onRequestClose={() => void closeFlow.requestClose()} />
              <StartupSplash progress={startup.progress} stageLabel={startup.stageLabel} />
            </>
          )}
        </div>
      </MotionPreferenceProvider>
    </I18nProvider>
  );
};

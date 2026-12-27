import React from "react";
import { AmbientAuraCanvas } from "./components/AmbientAuraCanvas";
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
import { normalizeThemeMode } from "./utils/format";

export const App: React.FC = () => {
  const controller = useAppController();
  const { booting, startup, language, closeFlow, aura, appearance } = controller;
  const settings = controller.settingsState.settings;
  const ready = !booting && Boolean(settings) && Boolean(controller.profilesState.activeProfile);

  return (
    <I18nProvider language={language}>
      <MotionPreferenceProvider level={appearance.resolvedMotionLevel}>
        <div className="relative h-screen w-screen overflow-hidden flex flex-col pt-[44px] forge-ambient-window text-[var(--label-primary)]">
          <AmbientAuraCanvas
            theme={normalizeThemeMode(settings?.theme)}
            accent={settings?.appAccent ?? "mint"}
            auraState={aura.state}
            progressPercent={aura.progressPercent}
            particlesEnabled={aura.particlesEnabled}
          />
          <div
            aria-hidden="true"
            className="forge-top-accent-glow fixed inset-x-0 top-0 h-[360px] pointer-events-none z-0"
          />
          <div
            aria-hidden="true"
            className="forge-aura-overlay fixed inset-0 pointer-events-none z-0"
          />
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

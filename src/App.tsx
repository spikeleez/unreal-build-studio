import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { ForgeTitleBar } from "./components/ForgeUI";
import { AmbientAuraCanvas } from "./components/AmbientAuraCanvas";
import { StartupSplash } from "./components/StartupSplash";
import { MotionPreferenceProvider, useMotionTokens } from "./components/motion/MotionPreference";
import { PROJECT_SCOPED_SCREENS } from "./components/ProjectConfigHeader";
import { normalizeThemeMode } from "./utils/format";
import { I18nProvider } from "./i18n";
import { AppControllerProvider } from "./app/AppControllerContext";
import { AppScreenRouter } from "./app/AppScreenRouter";
import { AppGlobalModals } from "./app/components/AppGlobalModals";
import { AppNotificationStack } from "./app/components/AppNotificationStack";
import { AppSidebar } from "./app/components/AppSidebar";
import { UiScaleIndicator } from "./app/components/UiScaleIndicator";
import { useAppController } from "./app/useAppController";

const AnimatedScreen: React.FC<{
  screen: React.ComponentProps<typeof AppScreenRouter>["screen"];
  direction: number;
}> = ({ screen, direction }) => {
  const { screen: screenMotion } = useMotionTokens();
  // Project tabs share one screen slot so the project header stays put; the tab body
  // transitions inside AppScreenRouter instead.
  const screenSlotKey = PROJECT_SCOPED_SCREENS.has(screen) ? "project" : screen;
  return (
    <AnimatePresence mode="wait" custom={direction}>
      <motion.div
        key={screenSlotKey}
        custom={direction}
        variants={screenMotion.variants}
        initial="enter"
        animate="center"
        exit="exit"
        transition={screenMotion.transition}
        className="h-full w-full flex flex-col min-h-0"
      >
        <AppScreenRouter screen={screen} />
      </motion.div>
    </AnimatePresence>
  );
};

export const App: React.FC = () => {
  const controller = useAppController();
  const { booting, startup, t, language, navigation, pipeline, closeFlow, aura, appearance } = controller;
  const activeProfile = controller.profilesState.activeProfile;
  const settings = controller.settingsState.settings;
  const { screen, navDir } = navigation;
  const { isRunning, progress } = pipeline;

  if (booting || !activeProfile || !settings) {
    return (
      <I18nProvider language={language}>
        <div className="h-screen w-screen overflow-hidden flex flex-col forge-ambient-window text-[var(--label-primary)] relative">
          <AmbientAuraCanvas
            theme={normalizeThemeMode(settings?.theme)}
            accent={settings?.appAccent ?? "mint"}
            auraState="idle"
            progressPercent={0}
            particlesEnabled={settings?.ambientParticles !== false}
          />
          <div
            aria-hidden="true"
            className="forge-top-accent-glow fixed inset-x-0 top-0 h-[360px] pointer-events-none z-0"
          />
          <div className="relative z-10 h-full w-full flex flex-col overflow-hidden">
            <ForgeTitleBar
              centerText="UNREAL BUILD STUDIO"
              isRunning={false}
              onRequestClose={() => void closeFlow.requestClose()}
            />
            <StartupSplash
              progress={startup.progress}
              stageLabel={startup.stageLabel}
              countsLabel={startup.countsLabel}
            />
          </div>
        </div>
      </I18nProvider>
    );
  }

  const titlebarCenter = isRunning
    ? `${t("EM EXECUÇÃO", "RUNNING")}  ·  ${progress?.stage.toUpperCase() || "PIPELINE"} (${
        progress?.percent ?? 0
      }%)`
    : screen === "welcome"
    ? t("BOAS-VINDAS", "WELCOME")
    : activeProfile.name.toUpperCase();

  return (
    <I18nProvider language={language}>
      <AppControllerProvider controller={controller}>
        <MotionPreferenceProvider level={appearance.resolvedMotionLevel}>
          <div className="h-screen w-screen overflow-hidden flex flex-col forge-ambient-window text-[var(--label-primary)] relative">
            <AmbientAuraCanvas
              theme={settings.theme ?? "dark"}
              accent={settings.appAccent ?? "mint"}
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

            <div className="relative z-10 h-full w-full flex flex-col overflow-hidden">
              <ForgeTitleBar
                centerText={titlebarCenter}
                isRunning={isRunning}
                onRequestClose={() => void closeFlow.requestClose()}
                updaterSnapshot={controller.updates.updaterSnapshot}
                onOpenUpdateModal={controller.updates.openUpdateModal}
              />

              {(aura.state === "running" ||
                aura.state === "warning" ||
                aura.state === "steam_guard") && (
                <div className="h-[2px] w-full bg-[var(--fill-tertiary)] overflow-hidden shrink-0">
                  <div
                    className="h-full forge-reactive-progress transition-[width] duration-500 ease-out"
                    style={{ width: `${Math.max(4, Math.min(100, aura.progressPercent))}%` }}
                  />
                </div>
              )}

              <div className="flex-1 min-h-0 flex overflow-hidden">
                {screen !== "welcome" && <AppSidebar />}

                <main className="flex-1 min-w-0 h-full overflow-hidden flex flex-col relative">
                  <AnimatedScreen screen={screen} direction={navDir} />

                  <AppNotificationStack />
                </main>
              </div>
            </div>

            <AppGlobalModals />
            <UiScaleIndicator controller={appearance} />
          </div>
        </MotionPreferenceProvider>
      </AppControllerProvider>
    </I18nProvider>
  );
};

import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { ForgeTitleBar } from "./components/ForgeUI";
import { MotionPreferenceProvider, useMotionTokens } from "./components/motion/MotionPreference";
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
  return (
    <AnimatePresence mode="wait" custom={direction}>
      <motion.div
        key={screen}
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
  const { booting, t, language, navigation, pipeline, closeFlow, appearance } = controller;
  const activeProfile = controller.profilesState.activeProfile;
  const settings = controller.settingsState.settings;
  const { screen, navDir } = navigation;
  const { isRunning, progress } = pipeline;

  if (booting || !activeProfile || !settings) {
    return (
      <I18nProvider language={language}>
        <div className="h-screen w-screen bg-[var(--window-background)] text-[var(--label-primary)] flex flex-col">
          <ForgeTitleBar
            centerText={t("CARREGANDO WORKSPACE…", "LOADING WORKSPACE…")}
            isRunning={false}
            onRequestClose={() => void closeFlow.requestClose()}
          />
          <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--label-secondary)]">
            {t("Inicializando Unreal Build Studio…", "Initializing Unreal Build Studio…")}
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
          <div className="h-screen w-screen overflow-hidden flex flex-col forge-ambient-window text-[var(--label-primary)]">
            <ForgeTitleBar
              centerText={titlebarCenter}
              isRunning={isRunning}
              onRequestClose={() => void closeFlow.requestClose()}
            />

            <div className="flex-1 min-h-0 flex overflow-hidden">
              {screen !== "welcome" && <AppSidebar />}

              <main className="flex-1 min-w-0 h-full overflow-hidden flex flex-col relative">
                <AnimatedScreen screen={screen} direction={navDir} />

                <AppNotificationStack />
              </main>
            </div>

            <AppGlobalModals />
            <UiScaleIndicator controller={appearance} />
          </div>
        </MotionPreferenceProvider>
      </AppControllerProvider>
    </I18nProvider>
  );
};

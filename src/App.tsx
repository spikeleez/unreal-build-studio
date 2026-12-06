import React from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { PREMIUM_EASE, SCREEN_VARIANTS } from "./components/MotionPrimitives";
import { ForgeTitleBar } from "./components/ForgeUI";
import { I18nProvider } from "./i18n";
import { AppControllerProvider } from "./app/AppControllerContext";
import { AppScreenRouter } from "./app/AppScreenRouter";
import { AppGlobalModals } from "./app/components/AppGlobalModals";
import { AppNotificationStack } from "./app/components/AppNotificationStack";
import { AppSidebar } from "./app/components/AppSidebar";
import { useAppController } from "./app/useAppController";

export const App: React.FC = () => {
  const controller = useAppController();
  const { booting, t, language, navigation, pipeline, closeFlow } = controller;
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
        <MotionConfig reducedMotion="user">
          <div className="h-screen w-screen overflow-hidden flex flex-col forge-ambient-window text-[var(--label-primary)]">
            <ForgeTitleBar
              centerText={titlebarCenter}
              isRunning={isRunning}
              onRequestClose={() => void closeFlow.requestClose()}
            />

            <div className="flex-1 min-h-0 flex overflow-hidden">
              {screen !== "welcome" && <AppSidebar />}

              <main className="flex-1 min-w-0 h-full overflow-hidden flex flex-col relative">
                <AnimatePresence mode="wait" custom={navDir}>
                  <motion.div
                    key={screen}
                    custom={navDir}
                    variants={SCREEN_VARIANTS}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.19, ease: PREMIUM_EASE }}
                    className="h-full w-full flex flex-col min-h-0"
                  >
                    <AppScreenRouter screen={screen} />
                  </motion.div>
                </AnimatePresence>

                <AppNotificationStack />
              </main>
            </div>

            <AppGlobalModals />
          </div>
        </MotionConfig>
      </AppControllerProvider>
    </I18nProvider>
  );
};

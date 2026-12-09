import React from "react";
import { motion, MotionConfig } from "motion/react";
import { PREMIUM_EASE } from "./components/MotionPrimitives";
import { ForgeTitleBar } from "./components/ForgeUI";
import { AmbientAuraCanvas } from "./components/AmbientAuraCanvas";
import { StartupSplash } from "./components/StartupSplash";
import { normalizeThemeMode } from "./utils/format";
import { I18nProvider } from "./i18n";
import { AppControllerProvider } from "./app/AppControllerContext";
import { AppScreenRouter } from "./app/AppScreenRouter";
import { AppGlobalModals } from "./app/components/AppGlobalModals";
import { AppNotificationStack } from "./app/components/AppNotificationStack";
import { AppSidebar } from "./app/components/AppSidebar";
import { useAppController } from "./app/useAppController";

export const App: React.FC = () => {
  const controller = useAppController();
  const { booting, startup, t, language, navigation, pipeline, closeFlow, aura } = controller;
  const activeProfile = controller.profilesState.activeProfile;
  const settings = controller.settingsState.settings;
  const { screen } = navigation;
  const { isRunning, progress } = pipeline;

  if (booting || !activeProfile || !settings) {
    return (
      <I18nProvider language={language}>
        <div className="h-screen w-screen overflow-hidden flex flex-col forge-ambient-window text-[var(--label-primary)] relative">
          <AmbientAuraCanvas
            theme={normalizeThemeMode(settings?.theme)}
            auraState="idle"
            progressPercent={0}
            particlesEnabled={settings?.ambientParticles !== false}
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
        <MotionConfig reducedMotion="user">
          <div className="h-screen w-screen overflow-hidden flex flex-col forge-ambient-window text-[var(--label-primary)] relative">
            <AmbientAuraCanvas
              theme={settings.theme ?? "dark"}
              auraState={aura.state}
              progressPercent={aura.progressPercent}
              particlesEnabled={aura.particlesEnabled}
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
                  <motion.div
                    key={screen}
                    initial={{ opacity: 0.72, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.085, ease: PREMIUM_EASE }}
                    className="h-full w-full flex flex-col min-h-0"
                  >
                    <AppScreenRouter screen={screen} />
                  </motion.div>

                  <AppNotificationStack />
                </main>
              </div>
            </div>

            <AppGlobalModals />
          </div>
        </MotionConfig>
      </AppControllerProvider>
    </I18nProvider>
  );
};

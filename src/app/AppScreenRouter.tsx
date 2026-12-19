import React from "react";
import type { ScreenId } from "../components/ForgeUI";
import {
  PROJECT_SCOPED_SCREENS,
  ProjectConfigHeader,
  projectTabIndex,
} from "../components/ProjectConfigHeader";
import { SlideCrossfade } from "../components/MotionPrimitives";
import { useNavigationDirection } from "../hooks/useNavigationDirection";
import { useAppControllerContext } from "./AppControllerContext";
import { AutomationScreen } from "./screens/AutomationScreen";
import { AppearanceScreen } from "./screens/AppearanceScreen";
import { CloudScreen } from "./screens/CloudScreen";
import { NotificationsScreen } from "./screens/NotificationsScreen";
import { HistoryScreen, BuildDetailsScreen } from "./screens/HistoryAndDetailsScreens";
import { OnboardingScreen, OverviewScreen } from "./screens/OnboardingAndOverviewScreens";
import { OutputScreen } from "./screens/OutputDiskScreen";
import { PlatformBuildScreen } from "./screens/PlatformBuildScreen";
import {
  CancelledScreen,
  FailureScreen,
  ReviewScreen,
  RunScreen,
} from "./screens/PipelineExecutionScreens";
import { ExportConfigScreen } from "./screens/ProfilesAndExportScreens";
import { SettingsScreen } from "./screens/SettingsScreen";
import { SourceScreen, VersionScreen } from "./screens/SourceAndVersionScreens";
import { DepotsScreen, SteamGuardScreen, SteamScreen } from "./screens/SteamAndDepotsScreens";
import { AdvancedScreen, MapsScreen, UnrealScreen } from "./screens/UnrealMapsAdvancedScreens";
import { WelcomeScreen } from "./screens/WelcomeScreen";

const STATIC_SCREENS: Partial<Record<ScreenId, React.FC>> = {
  welcome: WelcomeScreen,
  onboarding: OnboardingScreen,
  overview: OverviewScreen,
  platform_build: PlatformBuildScreen,
  source: SourceScreen,
  version: VersionScreen,
  unreal: UnrealScreen,
  maps: MapsScreen,
  advanced: AdvancedScreen,
  output: OutputScreen,
  steam: SteamScreen,
  depots: DepotsScreen,
  steam_guard: SteamGuardScreen,
  notifications: NotificationsScreen,
  appearance: AppearanceScreen,
  review: ReviewScreen,
  run: RunScreen,
  cancelled: CancelledScreen,
  failure: FailureScreen,
  history: HistoryScreen,
  automation: AutomationScreen,
  cloud: CloudScreen,
  settings: SettingsScreen,
};

export const AppScreenRouter: React.FC<{ screen: ScreenId }> = ({ screen }) => {
  const {
    selectedHistoryEntry,
    history,
    exportedProfileTarget,
    profilesState,
  } = useAppControllerContext();

  let content: React.ReactNode = null;

  if (screen === "build_details") {
    const entry = selectedHistoryEntry || history[0];
    content = entry ? <BuildDetailsScreen entry={entry} /> : <HistoryScreen />;
  } else if (screen === "export_config") {
    const target = exportedProfileTarget || profilesState.activeProfile;
    content = target ? <ExportConfigScreen target={target} /> : null;
  } else {
    const Screen = STATIC_SCREENS[screen];
    content = Screen ? <Screen /> : null;
  }

  if (!PROJECT_SCOPED_SCREENS.has(screen)) {
    return <>{content}</>;
  }

  return <ProjectScreenFrame screen={screen}>{content}</ProjectScreenFrame>;
};

const ProjectScreenFrame: React.FC<{ screen: ScreenId; children: React.ReactNode }> = ({
  screen,
  children,
}) => {
  const direction = useNavigationDirection(projectTabIndex(screen));

  return (
    <div className="flex flex-col h-full min-h-0">
      <ProjectConfigHeader screen={screen} />
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <SlideCrossfade contentKey={screen} direction={direction}>
          {children}
        </SlideCrossfade>
      </div>
    </div>
  );
};

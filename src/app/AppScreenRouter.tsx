import React from "react";
import type { ScreenId } from "../components/ForgeUI";
import { useAppControllerContext } from "./AppControllerContext";
import { AutomationScreen } from "./screens/AutomationScreen";
import { NotificationsScreen } from "./screens/NotificationsScreen";
import { HistoryScreen, BuildDetailsScreen } from "./screens/HistoryAndDetailsScreens";
import { OnboardingScreen, OverviewScreen } from "./screens/OnboardingAndOverviewScreens";
import { OutputScreen } from "./screens/OutputDiskScreen";
import {
  CancelledScreen,
  FailureScreen,
  ReviewScreen,
  RunScreen,
} from "./screens/PipelineExecutionScreens";
import { ExportProfileScreen, ProfilesScreen } from "./screens/ProfilesAndExportScreens";
import { SettingsScreen } from "./screens/SettingsScreen";
import { SourceScreen, VersionScreen } from "./screens/SourceAndVersionScreens";
import { DepotsScreen, SteamGuardScreen, SteamScreen } from "./screens/SteamAndDepotsScreens";
import { AdvancedScreen, MapsScreen, UnrealScreen } from "./screens/UnrealMapsAdvancedScreens";
import { UserProfileScreen } from "./screens/UserProfileScreen";
import { WelcomeScreen } from "./screens/WelcomeScreen";

const STATIC_SCREENS: Partial<Record<ScreenId, React.FC>> = {
  welcome: WelcomeScreen,
  onboarding: OnboardingScreen,
  overview: OverviewScreen,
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
  review: ReviewScreen,
  run: RunScreen,
  cancelled: CancelledScreen,
  failure: FailureScreen,
  history: HistoryScreen,
  automation: AutomationScreen,
  profiles: ProfilesScreen,
  user_profile: UserProfileScreen,
  settings: SettingsScreen,
};

export const AppScreenRouter: React.FC<{ screen: ScreenId }> = ({ screen }) => {
  const { selectedHistoryEntry, history, exportedProfileTarget } = useAppControllerContext();

  if (screen === "build_details") {
    const entry = selectedHistoryEntry || history[0];
    return entry ? <BuildDetailsScreen entry={entry} /> : null;
  }

  if (screen === "export_profile") {
    return exportedProfileTarget ? <ExportProfileScreen target={exportedProfileTarget} /> : null;
  }

  const Screen = STATIC_SCREENS[screen];
  return Screen ? <Screen /> : null;
};

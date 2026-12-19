import React, { useEffect } from "react";
import type { ScreenId } from "../components/ForgeUI";
import { ProjectConfigHeader } from "../components/ProjectConfigHeader";
import { ProjectNavRail } from "../components/projectPage/ProjectNavRail";
import {
  PROJECT_SCOPED_SCREENS,
  findProjectSection,
  projectScreenIndex,
  rememberProjectScreen,
  resolveSectionEntryScreen,
  type ProjectSectionDef,
} from "./projectSections";
import { SlideCrossfade } from "../components/MotionPrimitives";
import { useNavigationDirection } from "../hooks/useNavigationDirection";
import { useAppControllerContext, useWorkspace } from "./AppControllerContext";
import { AutomationScreen } from "./screens/AutomationScreen";
import { AppearanceScreen } from "./screens/AppearanceScreen";
import { CloudScreen } from "./screens/CloudScreen";
import { NotificationsScreen } from "./screens/NotificationsScreen";
import { HistoryScreen, BuildDetailsScreen } from "./screens/HistoryAndDetailsScreens";
import { OnboardingScreen, OverviewScreen } from "./screens/OnboardingAndOverviewScreens";
import { OutputScreen } from "./screens/OutputDiskScreen";
import { PlatformBuildScreen } from "./screens/PlatformBuildScreen";
import {
  ProjectGitScreen,
  ProjectOverviewScreen,
  ProjectSteamScreen,
  ProjectUnrealScreen,
  ProjectVersionScreen,
} from "./screens/ProjectPanelScreens";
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
  project_overview: ProjectOverviewScreen,
  project_unreal: ProjectUnrealScreen,
  project_git: ProjectGitScreen,
  project_steam: ProjectSteamScreen,
  project_version: ProjectVersionScreen,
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
  const { openExportProfile, profile, setScreen } = useWorkspace();
  const direction = useNavigationDirection(projectScreenIndex(screen));

  useEffect(() => {
    rememberProjectScreen(screen);
  }, [screen]);

  const openPage = (target: ScreenId) => {
    if (target === screen) return;
    if (target === "export_config") {
      void openExportProfile(profile);
      return;
    }
    setScreen(target);
  };

  const openSection = (section: ProjectSectionDef) => {
    if (section.id === findProjectSection(screen)?.id) return;
    openPage(resolveSectionEntryScreen(section));
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ProjectConfigHeader screen={screen} />
      <div className="flex-1 min-h-0 flex">
        <ProjectNavRail screen={screen} onSelectSection={openSection} onSelectPage={openPage} />
        <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
          <SlideCrossfade contentKey={screen} direction={direction} axis="y">
            {children}
          </SlideCrossfade>
        </div>
      </div>
    </div>
  );
};

import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { ScreenId } from "../../components/ForgeUI";
import type { ReviewScope } from "../../views/PipelineExecutionViews";
import type { SettingsTab } from "../../views/SettingsView";

const SCREEN_ORDER: ScreenId[] = [
  "welcome",
  "onboarding",
  "overview",
  "project_overview",
  "platform_build",
  "project_unreal",
  "project_git",
  "project_steam",
  "project_version",
  "source",
  "version",
  "unreal",
  "maps",
  "advanced",
  "output",
  "steam",
  "depots",
  "steam_guard",
  "notifications",
  "review",
  "run",
  "failure",
  "cancelled",
  "history",
  "build_details",
  "automation",
  "cloud",
  "appearance",
  "export_config",
  "settings",
];

export interface ScreenNavigation {
  screen: ScreenId;
  navDir: number;
  setScreen: Dispatch<SetStateAction<ScreenId>>;
  reviewScope: ReviewScope;
  setReviewScope: (scope: ReviewScope) => void;
  settingsRequestedTab: SettingsTab | null;
  openReview: (scope: ReviewScope) => void;
  openSettings: (tab: SettingsTab | null) => void;
}

export function useScreenNavigation(initialScreen: ScreenId = "overview"): ScreenNavigation {
  const [screen, setScreen] = useState<ScreenId>(initialScreen);
  const [reviewScope, setReviewScope] = useState<ReviewScope>("full");
  const [settingsRequestedTab, setSettingsRequestedTab] = useState<SettingsTab | null>(null);

  const prevScreenRef = useRef<ScreenId>(initialScreen);
  const navDirRef = useRef<number>(1);
  if (screen !== prevScreenRef.current) {
    const prevIdx = SCREEN_ORDER.indexOf(prevScreenRef.current);
    const nextIdx = SCREEN_ORDER.indexOf(screen);
    navDirRef.current = nextIdx >= prevIdx ? 1 : -1;
    prevScreenRef.current = screen;
  }

  const openReview = useCallback((scope: ReviewScope) => {
    setReviewScope(scope);
    setScreen("review");
  }, []);

  const openSettings = useCallback((tab: SettingsTab | null) => {
    setSettingsRequestedTab(tab);
    setScreen("settings");
  }, []);

  return {
    screen,
    navDir: navDirRef.current,
    setScreen,
    reviewScope,
    setReviewScope,
    settingsRequestedTab,
    openReview,
    openSettings,
  };
}

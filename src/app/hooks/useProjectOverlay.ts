import { useCallback, useState } from "react";

export type ProjectOverlayTab = "info" | "build" | "git" | "steam" | "version";

export const PROJECT_OVERLAY_TABS: readonly ProjectOverlayTab[] = [
  "info",
  "build",
  "git",
  "steam",
  "version",
];

export function useProjectOverlay() {
  const [activeTab, setActiveTab] = useState<ProjectOverlayTab | null>(null);

  const openOverlay = useCallback((tab: ProjectOverlayTab) => {
    setActiveTab(tab);
  }, []);

  const closeOverlay = useCallback(() => {
    setActiveTab(null);
  }, []);

  return {
    overlayTab: activeTab,
    overlayOpen: activeTab !== null,
    openOverlay,
    closeOverlay,
    setOverlayTab: setActiveTab,
  };
}

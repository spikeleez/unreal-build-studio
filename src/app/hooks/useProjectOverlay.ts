import { useCallback, useRef, useState } from "react";
import { readRememberedState, writeRememberedState } from "../../hooks/useRememberedState";

export type ProjectOverlayTab = "info" | "build" | "git" | "steam" | "version";

const DEFAULT_OVERLAY_TAB: ProjectOverlayTab = "info";

function overlayTabMemoryKey(profileId: string): string {
  return `projectOverlay.tab.${profileId}`;
}

export function useProjectOverlay() {
  const [activeTab, setActiveTab] = useState<ProjectOverlayTab | null>(null);
  const profileIdRef = useRef<string | null>(null);

  const selectTab = useCallback((tab: ProjectOverlayTab) => {
    if (profileIdRef.current) {
      writeRememberedState(overlayTabMemoryKey(profileIdRef.current), tab);
    }
    setActiveTab(tab);
  }, []);

  /** Opens the overlay for a profile; without an explicit tab it restores the last one used. */
  const openOverlay = useCallback(
    (profileId: string, tab?: ProjectOverlayTab) => {
      profileIdRef.current = profileId;
      selectTab(
        tab ??
          readRememberedState<ProjectOverlayTab>(overlayTabMemoryKey(profileId)) ??
          DEFAULT_OVERLAY_TAB
      );
    },
    [selectTab]
  );

  const closeOverlay = useCallback(() => {
    setActiveTab(null);
  }, []);

  return {
    overlayTab: activeTab,
    overlayOpen: activeTab !== null,
    openOverlay,
    closeOverlay,
    setOverlayTab: selectTab,
  };
}

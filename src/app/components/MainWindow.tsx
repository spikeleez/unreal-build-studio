import React, { useEffect, useState } from "react";
import { HubView } from "../../components/hub/HubView";
import { useAddGame } from "../../components/hub/useAddGame";
import { useHubDialogs } from "../../components/hub/useHubDialogs";
import { AppTitleBar } from "../../components/shell/AppTitleBar";
import { TitleBarActions } from "../../components/shell/TitleBarActions";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useAppControllerContext } from "../AppControllerContext";
import { PANEL_DOCK_QUERY } from "../surfaces/panelLayout";
import { SurfaceHost } from "../surfaces/SurfaceHost";
import { SURFACE_REGISTRY } from "../surfaces/surfaceRegistry";

/** Space between a docked panel and the Hub, plus the margin of the panel itself. */
const PANEL_GUTTER_PX = 14;

/** The only page of the app and the single surface that can float over it. */
export const MainWindow: React.FC = () => {
  const { surfaces, closeFlow } = useAppControllerContext();
  const dialogs = useHubDialogs();
  const { addGame } = useAddGame();
  const canDock = useMediaQuery(PANEL_DOCK_QUERY);

  const definition = surfaces.surface ? SURFACE_REGISTRY[surfaces.surface.id] : null;
  const dockedWidth =
    definition?.presentation === "panel" && canDock ? definition.width + PANEL_GUTTER_PX : 0;

  // One commit after the window opens: a menu that closes with it still has to give the focus back
  // to its button, which an inert Hub would refuse.
  const covered = definition?.presentation === "window";
  const [inert, setInert] = useState(false);
  useEffect(() => setInert(covered), [covered]);

  return (
    <>
      <AppTitleBar onRequestClose={() => void closeFlow.requestClose()}>
        <TitleBarActions
          onAddGame={() => void addGame()}
          onAddEngine={() => dialogs.openDialog({ kind: "add_engine" })}
        />
      </AppTitleBar>
      <main
        inert={inert}
        style={{ paddingRight: dockedWidth }}
        className="relative z-10 flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable_both-edges] transition-[padding] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        <HubView dialogs={dialogs} addGame={addGame} />
      </main>
      <SurfaceHost />
    </>
  );
};

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { accentFromImage, accentFromPalette, type CoverAccent } from "../utils/coverAccent";
import type { GeneratedCoverPalette } from "../utils/projectCover";

export interface ProjectAccentProps {
  className: string;
  style: React.CSSProperties;
}

const APP_ACCENT: ProjectAccentProps = { className: "", style: {} };

const ProjectAccentContext = createContext<ProjectAccentProps>(APP_ACCENT);

/** Color of the project cover. Uses the generated palette until the image is read. */
export function useCoverAccent(
  thumbnailUrl: string | null,
  palette: GeneratedCoverPalette
): CoverAccent {
  const [imageAccent, setImageAccent] = useState<CoverAccent | null>(null);

  useEffect(() => {
    setImageAccent(null);
    if (!thumbnailUrl) return;
    let alive = true;
    accentFromImage(thumbnailUrl)
      .then((accent) => alive && setImageAccent(accent))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [thumbnailUrl]);

  return useMemo(() => imageAccent ?? accentFromPalette(palette), [imageAccent, palette]);
}

/** Gives the project color to everything below, portals included. Null keeps the app accent. */
export const ProjectAccentProvider: React.FC<{
  accent: CoverAccent | null;
  children: React.ReactNode;
}> = ({ accent, children }) => {
  const hue = accent?.hue;
  const chroma = accent?.chroma;
  const value = useMemo<ProjectAccentProps>(
    () =>
      hue === undefined
        ? APP_ACCENT
        : {
            className: "forge-project-scope",
            style: { "--cover-hue": hue, "--cover-chroma": chroma } as React.CSSProperties,
          },
    [hue, chroma]
  );
  return <ProjectAccentContext.Provider value={value}>{children}</ProjectAccentContext.Provider>;
};

/** Class and style for the root element of a card, popover or dialog that shows the project color. */
export function useProjectAccentProps(): ProjectAccentProps {
  return useContext(ProjectAccentContext);
}

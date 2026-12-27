import React from "react";
import { getProjectCoverShortName, type GeneratedCoverPalette } from "../../utils/projectCover";

/** Left side of a card: the project image, or its generated gradient, dissolving into the card. */
export const ProjectCover: React.FC<{
  thumbnailUrl: string | null;
  projectName: string;
  palette: GeneratedCoverPalette;
}> = ({ thumbnailUrl, projectName, palette }) => (
  <div
    aria-hidden="true"
    className="forge-card-cover absolute inset-y-0 left-0 w-[250px] @max-[760px]:w-[170px] overflow-hidden pointer-events-none select-none"
    style={
      thumbnailUrl
        ? undefined
        : {
            backgroundImage: `linear-gradient(${palette.angleDeg}deg, ${palette.from} 0%, ${palette.to} 78%)`,
          }
    }
  >
    {thumbnailUrl ? (
      <img src={thumbnailUrl} alt="" draggable={false} className="w-full h-full object-cover" />
    ) : (
      <span className="absolute left-[16px] bottom-[4px] text-[58px] leading-[64px] font-black tracking-[-0.04em] text-white/25">
        {getProjectCoverShortName(projectName).slice(0, 2)}
      </span>
    )}
  </div>
);

import React from "react";
import { getProjectInitials, type GeneratedCoverPalette } from "../../utils/projectCover";

function gradientOf(palette: GeneratedCoverPalette): React.CSSProperties {
  return {
    backgroundImage: `linear-gradient(${palette.angleDeg}deg, ${palette.from} 0%, ${palette.to} 78%)`,
  };
}

/** Left side of a card: the project image, or its generated gradient, dissolving into the card. */
export const ProjectCover: React.FC<{
  thumbnailUrl: string | null;
  projectName: string;
  palette: GeneratedCoverPalette;
}> = ({ thumbnailUrl, projectName, palette }) => (
  <div
    aria-hidden="true"
    className="forge-card-cover absolute inset-y-0 left-0 w-[196px] @max-[760px]:w-[170px] overflow-hidden pointer-events-none select-none"
    style={thumbnailUrl ? undefined : gradientOf(palette)}
  >
    {thumbnailUrl ? (
      <img src={thumbnailUrl} alt="" draggable={false} className="w-full h-full object-cover" />
    ) : (
      <span className="absolute left-[16px] bottom-[4px] text-[48px] leading-[54px] font-black tracking-[-0.04em] text-white/25 @max-[560px]:hidden">
        {getProjectInitials(projectName)}
      </span>
    )}
  </div>
);

/** Reminds which project a surface belongs to. */
export const ProjectCoverThumb: React.FC<{
  thumbnailUrl: string | null;
  palette: GeneratedCoverPalette;
}> = ({ thumbnailUrl, palette }) => (
  <span
    aria-hidden="true"
    className="shrink-0 w-[36px] h-[24px] rounded-[6px] overflow-hidden border border-[var(--divider)] select-none"
    style={thumbnailUrl ? undefined : gradientOf(palette)}
  >
    {thumbnailUrl && (
      <img src={thumbnailUrl} alt="" draggable={false} className="w-full h-full object-cover" />
    )}
  </span>
);

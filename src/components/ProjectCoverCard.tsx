import React from "react";
import {
  getProjectCoverShortName,
  GENERATED_COVER_PALETTES,
  type GeneratedCoverPalette,
} from "../utils/projectCover";

export const ProjectCoverCard: React.FC<{
  thumbnailUrl?: string | null;
  projectName: string;
  palette?: GeneratedCoverPalette;
  size?: "xs" | "sm" | "md";
  className?: string;
}> = ({ thumbnailUrl, projectName, palette, size = "md", className = "" }) => {
  const pal = palette ?? GENERATED_COVER_PALETTES[0];
  const shortLabel = getProjectCoverShortName(projectName);

  const dims =
    size === "xs"
      ? "w-[36px] h-[24px] rounded-[6px]"
      : size === "sm"
      ? "w-[58px] h-[40px] rounded-[9px]"
      : "w-[96px] h-[58px] rounded-[10px]";

  return (
    <div
      className={`relative ${dims} overflow-hidden border border-[var(--divider)] shrink-0 shadow-sm flex items-center justify-center select-none ${className}`}
      style={
        thumbnailUrl
          ? undefined
          : {
              backgroundImage: `linear-gradient(${pal.angleDeg}deg, ${pal.from} 0%, ${pal.to} 76%)`,
            }
      }
    >
      {thumbnailUrl ? (
        <img
          src={thumbnailUrl}
          alt={projectName}
          className="w-full h-full object-cover"
          draggable={false}
        />
      ) : (
        <>
          {/* Figma 75:8448 translucent ambient ellipses */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-[28%] -right-[14%] w-[68%] aspect-square rounded-full bg-white/[0.16]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-[34%] -left-[16%] w-[54%] aspect-square rounded-full bg-white/[0.11]"
          />
          {size !== "xs" && (
            <span
              className={`absolute left-[7px] right-[7px] bottom-[5px] text-left font-bold tracking-[0.02em] text-white uppercase truncate drop-shadow-sm ${
                size === "sm"
                  ? "text-[9px] leading-[11px]"
                  : "text-[11px] leading-[13px]"
              }`}
            >
              {shortLabel}
            </span>
          )}
        </>
      )}

      {size !== "xs" && (
        <span className="absolute top-[5px] left-[5px] h-[14px] px-[5px] rounded-[4px] bg-[#0b0e14]/65 text-white text-[8px] leading-[10px] font-bold tracking-[0.04em] flex items-center justify-center">
          UE
        </span>
      )}
    </div>
  );
};

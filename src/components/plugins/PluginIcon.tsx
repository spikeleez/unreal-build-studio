import React from "react";
import { Puzzle } from "lucide-react";
import { useIconCover } from "../../hooks/useIconCover";
import type { CoverBackdrop } from "../../utils/iconCover";

const BACKDROP_CLASS: Record<CoverBackdrop, string> = {
  none: "",
  dark: "bg-[var(--cover-dark)]",
  light: "bg-[var(--cover-light)]",
};

/** Icon of the plugin, or a puzzle piece when it has none of its own. */
export const PluginIcon: React.FC<{ iconUrl: string | null; className: string }> = ({
  iconUrl,
  className,
}) =>
  iconUrl ? (
    <img src={iconUrl} alt="" draggable={false} className={`object-contain ${className}`} />
  ) : (
    <Puzzle
      aria-hidden="true"
      strokeWidth={1.5}
      className={`text-[var(--label-secondary)] ${className}`}
    />
  );

/** Left side of a plugin card. */
export const PluginCover: React.FC<{ iconUrl: string | null }> = ({ iconUrl }) => {
  const cover = useIconCover(iconUrl);
  return (
    <div
      aria-hidden="true"
      className={`absolute inset-y-0 left-0 w-[206px] @max-[960px]:w-[174px] @max-[760px]:w-[142px] @max-[560px]:w-[78px] flex items-center justify-center overflow-hidden pointer-events-none select-none ${
        cover ? `forge-card-cover ${BACKDROP_CLASS[cover.backdrop]}` : ""
      }`}
    >
      {cover && (
        <img
          src={cover.url}
          alt=""
          draggable={false}
          className="w-full h-full object-cover object-left @max-[560px]:object-[26%_50%]"
        />
      )}
      {!iconUrl && (
        <PluginIcon
          iconUrl={null}
          className="w-[46px] h-[46px] @max-[560px]:w-[30px] @max-[560px]:h-[30px]"
        />
      )}
    </div>
  );
};

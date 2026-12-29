import React from "react";
import { Puzzle } from "lucide-react";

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
export const PluginCover: React.FC<{ iconUrl: string | null }> = ({ iconUrl }) => (
  <div
    aria-hidden="true"
    className="absolute inset-y-0 left-0 w-[206px] @max-[960px]:w-[174px] @max-[760px]:w-[142px] @max-[560px]:w-[78px] flex items-center justify-center pointer-events-none select-none"
  >
    <PluginIcon
      iconUrl={iconUrl}
      className={
        iconUrl
          ? "w-[72px] h-[72px] @max-[560px]:w-[44px] @max-[560px]:h-[44px]"
          : "w-[46px] h-[46px] @max-[560px]:w-[30px] @max-[560px]:h-[30px]"
      }
    />
  </div>
);

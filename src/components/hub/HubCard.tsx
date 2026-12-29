import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMotionTokens } from "../motion/MotionPreference";

export interface HubCardProps {
  title: string;
  titleHint: string;
  cover: React.ReactNode;
  chips: React.ReactNode;
  tools: React.ReactNode;
  isRunning: boolean;
  /** Second row during a run. */
  live: React.ReactNode;
  /** Second row the rest of the time. */
  idle: React.ReactNode;
  /** Extra row under the other two. */
  children?: React.ReactNode;
}

/** Layout shared by everything that can be built from the Hub. */
export const HubCard: React.FC<HubCardProps> = ({
  title,
  titleHint,
  cover,
  chips,
  tools,
  isRunning,
  live,
  idle,
  children,
}) => {
  const motionTokens = useMotionTokens();
  return (
    <article
      aria-label={title}
      className={`@container relative rounded-[18px] border bg-[var(--surface-card)] overflow-hidden transition-colors duration-200 ${
        isRunning
          ? "border-[var(--divider-strong)]"
          : "border-[var(--divider)] hover:border-[var(--divider-strong)]"
      }`}
    >
      {cover}
      <div className="relative pl-[212px] @max-[960px]:pl-[180px] @max-[760px]:pl-[148px] @max-[560px]:pl-[84px] pr-[22px] py-[24px] flex flex-col gap-[20px] @max-[960px]:py-[18px] @max-[960px]:gap-[16px]">
        <div className="flex @max-[960px]:flex-wrap items-start gap-x-[12px] gap-y-[10px] min-w-0">
          <div className="min-w-0 flex-1 flex @max-[960px]:contents flex-wrap items-center gap-x-[12px] gap-y-[6px]">
            <h3
              title={titleHint}
              className="m-0 min-w-0 @max-[960px]:flex-1 truncate text-[18px] leading-[30px] font-semibold tracking-[-0.01em] text-[var(--label-primary)]"
            >
              {title}
            </h3>
            <div className="min-w-0 @max-[960px]:order-last @max-[960px]:basis-full flex flex-wrap items-center gap-[6px]">
              {chips}
            </div>
          </div>
          <div className="shrink-0 flex items-center gap-[2px]">{tools}</div>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {isRunning ? (
            <motion.div key="live" {...motionTokens.swap}>
              {live}
            </motion.div>
          ) : (
            <motion.div
              key="idle"
              {...motionTokens.swap}
              className="flex flex-wrap items-center justify-between gap-x-[16px] gap-y-[8px] min-w-0"
            >
              {idle}
            </motion.div>
          )}
        </AnimatePresence>

        {children}
      </div>
    </article>
  );
};

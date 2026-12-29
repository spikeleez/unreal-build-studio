import React, { useId } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { useMotionTokens } from "../motion/MotionPreference";

export interface HubGroupSectionProps {
  icon: React.ReactNode;
  title: string;
  detail: string;
  /** Right edge of the header: how many cards the group has. */
  summary: string;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  menu: React.ReactNode;
  children: React.ReactNode;
}

/** Collapsible header with the cards of one group of the Hub. */
export const HubGroupSection: React.FC<HubGroupSectionProps> = ({
  icon,
  title,
  detail,
  summary,
  collapsed,
  onCollapsedChange,
  menu,
  children,
}) => {
  const motionTokens = useMotionTokens();
  const contentId = useId();

  return (
    <section aria-label={title}>
      <header className="flex items-center gap-[9px] min-h-[34px] pl-[10px] pr-[23px] rounded-[10px] hover:bg-[var(--fill-hover)] transition-colors">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={contentId}
          title={detail}
          onClick={() => onCollapsedChange(!collapsed)}
          className="min-w-0 flex-1 h-[34px] flex items-center gap-[9px] text-left cursor-pointer"
        >
          <ChevronRight
            className={`w-[14px] h-[14px] shrink-0 text-[var(--label-secondary)] transition-transform duration-200 ${
              collapsed ? "" : "rotate-90"
            }`}
          />
          <span
            data-particle-shield
            className="shrink-0 flex items-center text-[var(--label-secondary)]"
          >
            {icon}
          </span>
          <h2
            data-particle-shield
            className="m-0 shrink-0 text-[13px] leading-[17px] font-semibold text-[var(--label-primary)]"
          >
            {title}
          </h2>
          <span
            data-particle-shield
            className="min-w-0 flex-1 truncate text-[12px] leading-[16px] text-[var(--label-tertiary)]"
          >
            {detail}
          </span>
          <span
            data-particle-shield
            className="shrink-0 text-[12px] leading-[16px] tabular-nums text-[var(--label-secondary)]"
          >
            {summary}
          </span>
        </button>
        {menu}
      </header>
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            id={contentId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={motionTokens.disclosure}
            className="overflow-hidden"
          >
            <div className="pt-[10px] flex flex-col gap-[12px]">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};

/** Takes the place of the cards while the group has none. */
export const EmptyGroupButton: React.FC<{
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
}> = ({ icon, children, onClick }) => (
  <button
    type="button"
    data-particle-shield="box"
    onClick={onClick}
    className="h-[64px] rounded-[18px] bg-[var(--fill-tertiary)] flex items-center justify-center gap-[8px] text-[13px] leading-[17px] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors"
  >
    {icon}
    {children}
  </button>
);

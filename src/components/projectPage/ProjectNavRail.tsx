import React from "react";
import { AnimatePresence, motion } from "motion/react";
import type { ScreenId } from "../ForgeUI";
import { ActiveIndicator } from "../MotionPrimitives";
import { useMotionTokens } from "../motion/MotionPreference";
import {
  PROJECT_SECTIONS,
  findProjectSection,
  type ProjectSectionDef,
} from "../../app/projectSections";
import { useI18n } from "../../i18n";

/**
 * Vertical navigation of the project page. Every section is always visible; the sub-pages
 * of the current section unfold below it, so there is never a second tab row to hunt for.
 */
export const ProjectNavRail: React.FC<{
  screen: ScreenId;
  onSelectSection: (section: ProjectSectionDef) => void;
  onSelectPage: (screen: ScreenId) => void;
}> = ({ screen, onSelectSection, onSelectPage }) => {
  const { t } = useI18n();
  const motionTokens = useMotionTokens();
  const activeSection = findProjectSection(screen);

  return (
    <nav
      aria-label={t("Seções do projeto", "Project sections")}
      className="no-select w-[224px] shrink-0 h-full overflow-y-auto overflow-x-hidden border-r border-[var(--divider)] px-[12px] py-[16px] flex flex-col gap-[2px]"
    >
      {PROJECT_SECTIONS.map((section, index) => {
        const isCurrent = section.id === activeSection?.id;
        const startsGroup = index > 0 && PROJECT_SECTIONS[index - 1].group !== section.group;
        const Icon = section.icon;
        const hasPages = section.pages.length > 1;

        return (
          <React.Fragment key={section.id}>
            {startsGroup && (
              <span aria-hidden="true" className="my-[8px] mx-[10px] h-[1px] bg-[var(--divider)]" />
            )}

            <button
              type="button"
              aria-current={isCurrent && !hasPages ? "page" : undefined}
              aria-expanded={hasPages ? isCurrent : undefined}
              onClick={() => onSelectSection(section)}
              className={`relative h-[36px] w-full rounded-[10px] px-[10px] flex items-center gap-[10px] text-left cursor-pointer transition-colors duration-150 ${
                isCurrent ? "" : "hover:bg-[var(--fill-primary)]"
              }`}
            >
              {isCurrent && (
                <ActiveIndicator
                  layoutId="project-rail-section"
                  className="absolute inset-0 rounded-[10px] forge-tab-active"
                />
              )}
              <Icon
                className={`relative z-10 w-[16px] h-[16px] shrink-0 transition-colors ${
                  isCurrent ? "text-[var(--profile-ink)]" : "text-[var(--label-secondary)]"
                }`}
              />
              <span
                className={`relative z-10 truncate text-[12.5px] leading-[16px] font-medium transition-colors ${
                  isCurrent ? "text-[var(--profile-ink)]" : "text-[var(--label-primary)]"
                }`}
              >
                {t(section.pt, section.en)}
              </span>
            </button>

            <AnimatePresence initial={false}>
              {isCurrent && hasPages && (
                <motion.div
                  key={`${section.id}-pages`}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={motionTokens.indicator}
                  className="overflow-hidden"
                >
                  <div className="ml-[18px] pl-[10px] border-l border-[var(--divider)] py-[4px] flex flex-col gap-[2px]">
                    {section.pages.map((page) => {
                      const isPageCurrent = page.screen === screen;
                      return (
                        <button
                          key={page.screen}
                          type="button"
                          aria-current={isPageCurrent ? "page" : undefined}
                          onClick={() => onSelectPage(page.screen)}
                          className={`relative h-[30px] w-full rounded-[8px] px-[10px] flex items-center text-left text-[12px] leading-[15px] font-medium cursor-pointer transition-colors duration-150 ${
                            isPageCurrent
                              ? "text-[var(--label-primary)]"
                              : "text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-primary)]"
                          }`}
                        >
                          {isPageCurrent && (
                            <ActiveIndicator
                              layoutId={`project-rail-page-${section.id}`}
                              className="absolute inset-0 rounded-[8px] bg-[var(--fill-primary)] border border-[var(--divider)]"
                            />
                          )}
                          <span className="relative z-10 truncate">{t(page.pt, page.en)}</span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </React.Fragment>
        );
      })}
    </nav>
  );
};

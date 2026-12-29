import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Radar, X } from "lucide-react";
import { useAppControllerContext, useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { projectsNotInHub } from "../../utils/detectedItems";
import { countOf } from "../../utils/plural";
import { ForgeButton } from "../ForgeUI";
import { useMotionTokens } from "../motion/MotionPreference";

/** One quiet line on the Hub, on the first launch, when the PC has projects that are not on it. */
export const DetectedProjectsNotice: React.FC = () => {
  const { t } = useI18n();
  const { autoDetect } = useAppControllerContext();
  const { profiles } = useWorkspace();
  const motionTokens = useMotionTokens();
  const found = projectsNotInHub(autoDetect.discoveredProjects, profiles).length;

  return (
    <AnimatePresence initial={false}>
      {autoDetect.suggesting && found > 0 && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={motionTokens.disclosure}
          className="overflow-hidden shrink-0"
        >
          <div
            data-particle-shield="box"
            className="min-h-[44px] rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] pl-[14px] pr-[8px] py-[6px] flex items-center gap-[10px]"
          >
            <Radar className="w-[15px] h-[15px] shrink-0 text-[var(--label-secondary)]" />
            <span className="min-w-0 flex-1 truncate text-[12.5px] leading-[16px] text-[var(--label-primary)]">
              {t(
                `${countOf(found, "projeto da Unreal encontrado", "projetos da Unreal encontrados")} neste PC`,
                `${countOf(found, "Unreal project", "Unreal projects")} found on this PC`
              )}
            </span>
            <ForgeButton size="sm" onClick={autoDetect.openSuggestion}>
              {t("Escolher", "Choose")}
            </ForgeButton>
            <ForgeButton
              size="sm"
              variant="ghost"
              title={t("Dispensar", "Dismiss")}
              aria-label={t("Dispensar", "Dismiss")}
              onClick={autoDetect.dismiss}
            >
              <X className="w-[14px] h-[14px]" />
            </ForgeButton>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

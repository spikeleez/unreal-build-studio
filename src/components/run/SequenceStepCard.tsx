import React, { useId } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowUp, ChevronRight, Trash2 } from "lucide-react";
import { useI18n } from "../../i18n";
import type { BuildAction, BuildProfile, BuildStep } from "../../types/models";
import { describeStep, platformLabel, resolveStep, type BuildStepChange } from "../../utils/buildSteps";
import { PlatformBrandIcon } from "../BrandIcons";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeFieldLabel } from "../ForgeUI";
import { useMotionTokens } from "../motion/MotionPreference";
import { BuildTargetFields } from "./BuildTargetFields";
import { ChoicePills } from "./ChoicePills";
import { SteamTargetFields } from "./SteamTargetFields";
import { actionLabel, BUILD_ACTIONS, StepIcon } from "./stepPresentation";

export interface SequenceStepCardProps {
  profile: BuildProfile;
  step: BuildStep;
  /** Counted from 1. */
  position: number;
  total: number;
  /** Earlier step that already builds the same package, so this one only uploads it. */
  sharedWith: number | null;
  open: boolean;
  onToggle: () => void;
  onChangeAction: (action: BuildAction) => void;
  onChange: (change: BuildStepChange) => void;
  onMove: (offset: -1 | 1) => void;
  onRemove: () => void;
  onOpenSteam: () => void;
}

export const SequenceStepCard: React.FC<SequenceStepCardProps> = ({
  profile,
  step,
  position,
  total,
  sharedWith,
  open,
  onToggle,
  onChangeAction,
  onChange,
  onMove,
  onRemove,
  onOpenSteam,
}) => {
  const { t } = useI18n();
  const motionTokens = useMotionTokens();
  const contentId = useId();
  const resolved = resolveStep(profile, step);
  const actionText = t("O que fazer", "What to do");
  const note = [
    actionLabel(step.action, t),
    platformLabel(resolved.platform),
    sharedWith !== null && t(`usa a build do passo ${sharedWith}`, `uses the build of step ${sharedWith}`),
  ].filter(Boolean);

  return (
    <motion.li
      layout="position"
      transition={motionTokens.disclosure}
      className="list-none rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] min-w-0"
    >
      <div className="flex items-center gap-[4px] pr-[8px]">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={onToggle}
          className="min-w-0 flex-1 min-h-[54px] rounded-[13px] pl-[14px] pr-[6px] py-[8px] flex items-center gap-[12px] text-left cursor-pointer"
        >
          <span className="w-[14px] shrink-0 text-center text-[12px] leading-[16px] font-semibold tabular-nums text-[var(--label-secondary)]">
            {position}
          </span>
          <PlatformBrandIcon platform={resolved.platform} className="w-[16px] h-[16px] shrink-0" />
          <span className="min-w-0 flex-1 flex flex-col gap-[1px]">
            <span className="truncate text-[13.5px] leading-[18px] font-semibold text-[var(--label-primary)]">
              {describeStep(resolved)}
            </span>
            <span className="truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
              {note.join(" · ")}
            </span>
          </span>
          <ChevronRight
            className={`w-[14px] h-[14px] shrink-0 text-[var(--label-secondary)] transition-transform duration-200 ${
              open ? "rotate-90" : ""
            }`}
          />
        </button>
        <ForgeIconButton
          size="sm"
          label={t("Rodar antes", "Run earlier")}
          disabled={position === 1}
          onClick={() => onMove(-1)}
        >
          <ArrowUp className="w-[14px] h-[14px]" />
        </ForgeIconButton>
        <ForgeIconButton
          size="sm"
          label={t("Rodar depois", "Run later")}
          disabled={position === total}
          onClick={() => onMove(1)}
        >
          <ArrowDown className="w-[14px] h-[14px]" />
        </ForgeIconButton>
        <ForgeIconButton
          size="sm"
          label={t("Tirar da sequência", "Remove from the sequence")}
          disabled={total === 1}
          onClick={onRemove}
        >
          <Trash2 className="w-[14px] h-[14px]" />
        </ForgeIconButton>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={contentId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={motionTokens.disclosure}
            className="overflow-hidden"
          >
            <div className="px-[14px] pt-[4px] pb-[16px] flex flex-col gap-[16px]">
              <ForgeFieldLabel label={actionText}>
                <ChoicePills<BuildAction>
                  label={actionText}
                  value={step.action}
                  onChange={onChangeAction}
                  options={BUILD_ACTIONS.map((action) => ({
                    id: action,
                    label: actionLabel(action, t),
                    icon: (
                      <StepIcon
                        step={{ action, platform: resolved.platform }}
                        className="w-[13px] h-[13px]"
                      />
                    ),
                  }))}
                />
              </ForgeFieldLabel>
              <BuildTargetFields step={resolved} onChange={onChange} />
              {step.action !== "build" && (
                <SteamTargetFields
                  profile={profile}
                  step={resolved}
                  onChange={onChange}
                  onOpenSteam={onOpenSteam}
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
};

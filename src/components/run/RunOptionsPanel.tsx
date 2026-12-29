import React from "react";
import { ChevronLeft } from "lucide-react";
import { useI18n } from "../../i18n";
import { ForgeIconButton } from "../ForgeIconButton";
import { ForgeButton } from "../ForgeUI";

/** Choices of one action, in the place of the menu, with the same action at the end of the list. */
export const RunOptionsPanel: React.FC<{
  title: string;
  onBack: () => void;
  runIcon: React.ReactNode;
  runLabel: string;
  runDisabled?: boolean;
  onRun: () => void;
  children: React.ReactNode;
}> = ({ title, onBack, runIcon, runLabel, runDisabled = false, onRun, children }) => {
  const { t } = useI18n();
  return (
    <>
      <div className="px-[8px] pt-[8px] flex items-center gap-[4px]">
        <ForgeIconButton size="sm" label={t("Todas as ações", "All actions")} onClick={onBack}>
          <ChevronLeft className="w-[15px] h-[15px]" />
        </ForgeIconButton>
        <span className="min-w-0 truncate text-[12.5px] leading-[17px] font-medium text-[var(--label-primary)]">
          {title}
        </span>
      </div>
      <div className="px-[14px] pt-[10px] pb-[12px] flex flex-col gap-[16px]">{children}</div>
      <div className="sticky bottom-0 px-[14px] py-[12px] border-t border-[var(--divider)] bg-[var(--surface-popover)]">
        <ForgeButton variant="primary" disabled={runDisabled} className="w-full" onClick={onRun}>
          {runIcon}
          <span className="min-w-0 truncate">{runLabel}</span>
        </ForgeButton>
      </div>
    </>
  );
};

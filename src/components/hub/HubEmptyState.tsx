import React from "react";
import { FolderOpen, Radar } from "lucide-react";
import { useI18n } from "../../i18n";
import { BrandIconUnreal } from "../BrandIcons";
import { ForgeButton } from "../ForgeUI";

export const HubEmptyState: React.FC<{ onDetect: () => void; onAddEngine: () => void }> = ({
  onDetect,
  onAddEngine,
}) => {
  const { t } = useI18n();
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-[16px] text-center">
      <BrandIconUnreal className="w-[34px] h-[34px] text-[var(--label-tertiary)]" />
      <p
        data-particle-shield
        className="m-0 max-w-[360px] text-[14px] leading-[21px] text-[var(--label-secondary)]"
      >
        {t(
          "Nenhuma Unreal Engine no Hub. Procure no PC ou escolha a pasta da engine.",
          "No Unreal Engine in the Hub. Search this PC or choose the engine folder."
        )}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-[8px]">
        <ForgeButton variant="primary" onClick={onDetect}>
          <Radar className="w-[14px] h-[14px]" />
          {t("Detectar no PC", "Detect on this PC")}
        </ForgeButton>
        <ForgeButton onClick={onAddEngine}>
          <FolderOpen className="w-[14px] h-[14px]" />
          {t("Escolher pasta", "Choose folder")}
        </ForgeButton>
      </div>
    </div>
  );
};

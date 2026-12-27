import React, { useState } from "react";
import { FolderOpen, Loader2, Plus } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { getEngineFolderLabel } from "../../utils/format";
import { BrandIconUnreal } from "../BrandIcons";
import { ForgeButton, ForgeCallout, ForgeModal } from "../ForgeUI";
import { useHubEngines } from "./useHubEngines";

export const AddEngineModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { t } = useI18n();
  const { engines, visibleEngines } = useWorkspace();
  const { restoreEngine, addEngineFromFolder } = useHubEngines();
  const [busy, setBusy] = useState(false);
  const [notAnEngine, setNotAnEngine] = useState(false);

  const visibleDirs = new Set(visibleEngines.map((engine) => engine.installDir));
  const available = engines.filter((engine) => !visibleDirs.has(engine.installDir));

  const close = () => {
    setNotAnEngine(false);
    onClose();
  };

  const browse = async () => {
    setNotAnEngine(false);
    setBusy(true);
    try {
      const result = await addEngineFromFolder();
      if (result === "added") close();
      setNotAnEngine(result === "not_an_engine");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ForgeModal
      open={open}
      onClose={close}
      dismissible={!busy}
      label={t("Adicionar Unreal Engine", "Add Unreal Engine")}
      maxWidth="max-w-[500px]"
      footer={
        <>
          <ForgeButton variant="ghost" disabled={busy} onClick={close}>
            {t("Fechar", "Close")}
          </ForgeButton>
          <ForgeButton variant="primary" disabled={busy} onClick={() => void browse()}>
            {busy ? (
              <Loader2 className="w-[14px] h-[14px] animate-spin" />
            ) : (
              <FolderOpen className="w-[14px] h-[14px]" />
            )}
            {t("Procurar pasta", "Browse folder")}
          </ForgeButton>
        </>
      }
    >
      <h2 className="m-0 text-[16px] leading-[21px] font-semibold text-[var(--label-primary)]">
        {t("Adicionar Unreal Engine", "Add Unreal Engine")}
      </h2>
      {available.length === 0 ? (
        <p className="m-0 text-[13px] leading-[19px] text-[var(--label-secondary)]">
          {t(
            "Todas as engines encontradas neste PC já estão no Hub. Escolha a pasta raiz de outra, por exemplo UE_5.8.",
            "Every engine found on this PC is already in the Hub. Choose the root folder of another one, for example UE_5.8."
          )}
        </p>
      ) : (
        <ul className="m-0 p-0 list-none flex flex-col gap-[6px]">
          {available.map((engine) => (
            <li
              key={engine.installDir}
              className="rounded-[11px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[12px] py-[9px] flex items-center gap-[11px]"
            >
              <BrandIconUnreal className="w-[17px] h-[17px] shrink-0 text-[var(--label-secondary)]" />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-[13px] leading-[17px] font-medium text-[var(--label-primary)]">
                  {getEngineFolderLabel(engine)}
                </p>
                <p
                  title={engine.installDir}
                  className="m-0 truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]"
                >
                  {engine.installDir}
                </p>
              </div>
              <ForgeButton size="sm" onClick={() => void restoreEngine(engine)}>
                <Plus className="w-[13px] h-[13px]" />
                {t("Adicionar", "Add")}
              </ForgeButton>
            </li>
          ))}
        </ul>
      )}
      {notAnEngine && (
        <ForgeCallout tone="red">
          {t(
            "Essa pasta não tem o RunUAT.bat. Escolha a pasta raiz da engine, a que contém a pasta Engine.",
            "That folder has no RunUAT.bat. Choose the engine root folder, the one that contains the Engine folder."
          )}
        </ForgeCallout>
      )}
    </ForgeModal>
  );
};

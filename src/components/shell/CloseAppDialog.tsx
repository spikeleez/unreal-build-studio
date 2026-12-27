import React, { useEffect, useState } from "react";
import type { CloseChoice } from "../../app/hooks/useAppCloseFlow";
import { useI18n } from "../../i18n";
import { ForgeButton, ForgeCheckbox, ForgeModal } from "../ForgeUI";

/** Asks once what closing the window means. The answer can be kept and changed later in the settings. */
export const CloseAppDialog: React.FC<{
  open: boolean;
  onCancel: () => void;
  onConfirm: (choice: CloseChoice, remember: boolean) => void;
}> = ({ open, onCancel, onConfirm }) => {
  const { t } = useI18n();
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    if (open) setRemember(false);
  }, [open]);

  return (
    <ForgeModal
      open={open}
      onClose={onCancel}
      maxWidth="max-w-[480px]"
      label={t("Fechar a janela", "Close the window")}
      footer={
        <>
          <ForgeButton onClick={() => onConfirm("exit", remember)}>
            {t("Encerrar o app", "Quit the app")}
          </ForgeButton>
          <ForgeButton variant="primary" onClick={() => onConfirm("tray", remember)}>
            {t("Continuar perto do relógio", "Keep running in the tray")}
          </ForgeButton>
        </>
      }
    >
      <h2 className="m-0 text-[18px] leading-[23px] font-bold text-[var(--label-primary)]">
        {t("Deixar o app rodando?", "Keep the app running?")}
      </h2>
      <p className="m-0 text-[13px] leading-[19px] text-[var(--label-secondary)]">
        {t(
          "Builds em andamento e agendadas só continuam com o app aberto. Ele fica como um ícone perto do relógio.",
          "Running and scheduled builds only go on while the app is open. It stays as an icon near the clock."
        )}
      </p>
      <ForgeCheckbox
        checked={remember}
        onChange={setRemember}
        label={t("Fazer sempre assim", "Always do this")}
      />
    </ForgeModal>
  );
};

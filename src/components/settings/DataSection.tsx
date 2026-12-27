import React, { useState } from "react";
import { Database, Trash2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import { ForgeButton, ForgeConfirmDialog } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow } from "../surface/ForgeSurface";
import type { SettingsSectionProps } from "./settingsSection";

export const DataSection: React.FC<SettingsSectionProps> = ({ revealed }) => {
  const { t } = useI18n();
  const { isRunning, showToast } = useWorkspace();
  const [confirming, setConfirming] = useState(false);
  const [erasing, setErasing] = useState(false);

  const erase = async () => {
    setErasing(true);
    try {
      await api.resetAppData();
    } catch (e) {
      showToast(String(e));
      setErasing(false);
      setConfirming(false);
    }
  };

  return (
    <SurfaceDisclosure
      id="settings_data"
      title={t("Dados do app", "App data")}
      icon={<Database className="w-[15px] h-[15px]" />}
      revealed={revealed}
      flush
    >
      <SurfaceRow
        label={t("Apagar todos os dados", "Erase all data")}
        hint={
          isRunning
            ? t("Espere a build atual terminar.", "Wait for the current build to finish.")
            : t(
                "O app volta a ficar como recém-instalado.",
                "The app goes back to how it was when installed."
              )
        }
      >
        <ForgeButton
          size="sm"
          variant="danger"
          disabled={isRunning}
          onClick={() => setConfirming(true)}
        >
          <Trash2 className="w-[13px] h-[13px]" />
          {t("Apagar tudo", "Erase everything")}
        </ForgeButton>
      </SurfaceRow>
      <ForgeConfirmDialog
        open={confirming}
        busy={erasing}
        title={t("Apagar todos os dados do app?", "Erase all app data?")}
        message={
          <div className="flex flex-col gap-[10px]">
            <p className="m-0">
              {t(
                "Saem os projetos e engines do Hub, os ajustes, o histórico com os logs, a fila, os agendamentos, as contas e senhas salvas e as cópias de branches que o app criou. Não dá para desfazer.",
                "This erases the projects and engines in the Hub, settings, history and logs, the queue, schedules, saved accounts and passwords, and the branch copies the app created. It cannot be undone."
              )}
            </p>
            <p className="m-0">
              {t(
                "Seus projetos, as engines instaladas e as builds prontas continuam no disco. O app reinicia em seguida.",
                "Your projects, the installed engines and the finished builds stay on disk. The app restarts afterwards."
              )}
            </p>
          </div>
        }
        confirmLabel={t("Apagar tudo", "Erase everything")}
        cancelLabel={t("Cancelar", "Cancel")}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void erase()}
      />
    </SurfaceDisclosure>
  );
};

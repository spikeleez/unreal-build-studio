import React from "react";
import { ArrowDown, Loader2, RefreshCw } from "lucide-react";
import { useAppControllerContext } from "../../app/AppControllerContext";
import { hasVisibleTitlebarUpdate } from "../../app/hooks/useAppUpdates";
import { useI18n } from "../../i18n";
import { TitleBarButton } from "./TitleBarButton";
import { useUpdateCheck } from "./useUpdateCheck";

const ICON_CLASS = "w-[15px] h-[15px]";

/** Checks for a new version, and turns green to install it once there is one. */
export const UpdateButton: React.FC = () => {
  const { t } = useI18n();
  const { updates } = useAppControllerContext();
  const { checking, check } = useUpdateCheck();
  const snapshot = updates.updaterSnapshot;

  if (hasVisibleTitlebarUpdate(snapshot)) {
    const version = snapshot.availableVersion ?? "";
    const labels: Partial<Record<typeof snapshot.phase, string>> = {
      downloading: t(`Baixando, ${snapshot.progressPercent}%`, `Downloading, ${snapshot.progressPercent}%`),
      installing: t(`Instalando ${version}`, `Installing ${version}`),
    };
    const progressLabel = labels[snapshot.phase];
    return (
      <TitleBarButton
        tone="success"
        label={progressLabel ?? t(`Atualizar para ${version}`, `Update to ${version}`)}
        icon={
          progressLabel ? (
            <Loader2 className={`${ICON_CLASS} animate-spin`} />
          ) : (
            <ArrowDown className={ICON_CLASS} />
          )
        }
        onClick={updates.openUpdateModal}
      />
    );
  }

  return (
    <TitleBarButton
      label={t("Buscar atualização", "Check for updates")}
      icon={<RefreshCw className={`w-[14px] h-[14px] ${checking ? "animate-spin" : ""}`} />}
      onClick={() => void check()}
    />
  );
};

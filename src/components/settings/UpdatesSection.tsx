import React, { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Download, Loader2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import { useI18n } from "../../i18n";
import type { UpdateChannel } from "../../types/models";
import { formatRelativePtBr } from "../../utils/format";
import { ForgeButton, ForgeCallout, ForgeSelect } from "../ForgeUI";
import { SurfaceDisclosure, SurfaceRow, SurfaceToggleRow } from "../surface/ForgeSurface";
import type { SettingsSectionProps } from "./settingsSection";
import { useSettingsEditor } from "./useSettingsEditor";

const FALLBACK_REPO_URL = "https://github.com/spikeleez/unreal-build-studio";

export const UpdatesSection: React.FC<SettingsSectionProps> = ({ revealed }) => {
  const { t, lang } = useI18n();
  const {
    currentAppVersion,
    isRunning,
    setUpdaterSnapshot,
    showPatchNotes,
    updateStatus,
    updaterSnapshot: snapshot,
  } = useWorkspace();
  const { settings, patchSettings } = useSettingsEditor();
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phase = snapshot?.phase ?? "idle";
  const nextVersion = snapshot?.availableVersion ?? "";
  const isReady = phase === "ready";
  const isWorking =
    requesting || phase === "checking" || phase === "downloading" || phase === "installing";
  const repoUrl = (snapshot?.repoUrl || updateStatus?.repoUrl || FALLBACK_REPO_URL).replace(/\/$/, "");
  const problem = error ?? (phase === "error" ? snapshot?.message : null);

  const run = async () => {
    setRequesting(true);
    setError(null);
    try {
      if (isReady) {
        await api.installPendingUpdate(true);
      } else {
        setUpdaterSnapshot(await api.checkAppUpdates(true, !isRunning));
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setRequesting(false);
    }
  };

  const describe = (): string => {
    if (phase === "downloading") {
      return t(
        `Baixando ${nextVersion} (${snapshot?.progressPercent ?? 0}%)`,
        `Downloading ${nextVersion} (${snapshot?.progressPercent ?? 0}%)`
      );
    }
    if (phase === "installing") return t(`Instalando ${nextVersion}`, `Installing ${nextVersion}`);
    if (isReady && isRunning) {
      return t(
        `${nextVersion} baixada. Instale quando a build terminar.`,
        `${nextVersion} downloaded. Install it when the build ends.`
      );
    }
    if (isReady) return t(`${nextVersion} baixada`, `${nextVersion} downloaded`);
    if (phase === "available") return t(`${nextVersion} disponível`, `${nextVersion} available`);
    if (!snapshot?.lastCheckedAt) return t("Ainda não conferido.", "Not checked yet.");
    const checked = formatRelativePtBr(snapshot.lastCheckedAt, lang);
    return phase === "upToDate"
      ? t(`Você tem a mais nova. Conferido ${checked}.`, `You have the latest. Checked ${checked}.`)
      : t(`Conferido ${checked}.`, `Checked ${checked}.`);
  };

  const actionLabel = isReady
    ? t("Reiniciar e atualizar", "Restart and update")
    : phase === "available"
    ? t("Baixar", "Download")
    : t("Procurar", "Check");

  return (
    <SurfaceDisclosure
      id="settings_updates"
      title={t("Atualizações", "Updates")}
      summary={nextVersion && phase !== "upToDate" ? describe() : `v${currentAppVersion}`}
      icon={<Download className="w-[15px] h-[15px]" />}
      revealed={revealed}
      flush
    >
      <SurfaceRow label={t(`Versão ${currentAppVersion}`, `Version ${currentAppVersion}`)} hint={describe()}>
        <ForgeButton size="sm" variant="ghost" onClick={showPatchNotes}>
          {t("Novidades", "What's new")}
        </ForgeButton>
        <ForgeButton
          size="sm"
          variant={isReady ? "primary" : "secondary"}
          disabled={isWorking || (isReady && isRunning)}
          onClick={() => void run()}
        >
          {isWorking && <Loader2 className="w-[13px] h-[13px] animate-spin" />}
          {actionLabel}
        </ForgeButton>
      </SurfaceRow>
      {problem && (
        <div className="p-[12px]">
          <ForgeCallout tone="red">{problem}</ForgeCallout>
        </div>
      )}
      <SurfaceToggleRow
        label={t("Baixar atualizações sozinho", "Download updates automatically")}
        hint={t("Só quando nenhuma build está rodando.", "Only while no build is running.")}
        checked={settings.autoCheckUpdates !== false && settings.autoDownloadUpdates !== false}
        onChange={(v) => void patchSettings({ autoCheckUpdates: v, autoDownloadUpdates: v })}
      />
      <SurfaceToggleRow
        label={t("Instalar ao fechar o app", "Install when closing the app")}
        checked={settings.autoInstallOnExit !== false}
        onChange={(v) => void patchSettings({ autoInstallOnExit: v })}
      />
      <SurfaceRow label={t("Versões que eu recebo", "Versions I get")}>
        <ForgeSelect
          aria-label={t("Versões que eu recebo", "Versions I get")}
          value={settings.updateChannel ?? "stable"}
          onChange={(e) => void patchSettings({ updateChannel: e.target.value as UpdateChannel })}
        >
          <option value="stable">{t("Só as prontas", "Stable only")}</option>
          <option value="beta">{t("Também as de teste", "Test versions too")}</option>
        </ForgeSelect>
        <ForgeButton size="sm" variant="ghost" onClick={() => void openUrl(`${repoUrl}/releases`)}>
          {t("Ver todas", "See all")}
        </ForgeButton>
      </SurfaceRow>
    </SurfaceDisclosure>
  );
};

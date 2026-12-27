import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";
import { api } from "../../api/tauri";
import { useWorkspace } from "../../app/AppControllerContext";
import type { SurfaceProps } from "../../app/surfaces/surfaceTypes";
import { useI18n } from "../../i18n";
import type { SteamConfig } from "../../types/models";
import { STEAMWORKS_SDK_URL } from "../../utils/steamLinks";
import { ForgeButton, ForgeSwitch, ForgeTextField } from "../ForgeUI";
import { SteamDefaultPublishField } from "../run/SteamDefaultPublishField";
import {
  SurfaceAdvanced,
  SurfaceBody,
  SurfaceRow,
  SurfaceRows,
  SurfaceSection,
} from "../surface/ForgeSurface";
import { SteamAccountSection } from "./SteamAccountSection";
import { SteamDepotEditor } from "./SteamDepotEditor";
import { SteamGuardPrompt } from "./SteamGuardPrompt";
import { SteamSdkFolderField } from "./SteamSdkFolderField";
import { SteamVdfPreview } from "./SteamVdfPreview";
import { useSteamGuard } from "./useSteamGuard";

const SHORT_FIELD = "w-[220px] max-w-full";
const PATH_FIELD = "w-[340px] max-w-full";

/** Everything a project needs to upload to Steam. */
export const SteamSurface: React.FC<SurfaceProps<"steam">> = () => {
  const { t } = useI18n();
  const {
    profile,
    settings,
    changeProfile,
    saveSpecificProfile,
    persistSettings,
    showToast,
    steamSessions,
    isRunning,
    runningProfileId,
    lastRunError,
    lastRunActionMode,
    previewOutDir,
    vdfPreview,
  } = useWorkspace();
  const config = profile.steamConfig;
  const session = steamSessions.statusOf(profile.id);
  const isProjectRunning = isRunning && runningProfileId === profile.id;
  const guard = useSteamGuard(isProjectRunning);

  const patchConfig = (partial: Partial<SteamConfig>) =>
    changeProfile({ ...profile, steamConfig: { ...config, ...partial } });

  const report = (action: Promise<unknown>) =>
    action.catch((e: unknown) => showToast(String(e)));

  // The backend reads the folder from disk, so the state is read again only after it is saved.
  const saveProjectSdk = async (path: string) => {
    await saveSpecificProfile({
      ...profile,
      steamConfig: { ...config, steamSdkPathOverride: path },
    });
    await steamSessions.refresh();
  };
  const saveSharedSdk = async (path: string) => {
    await persistSettings({ ...settings, defaultSteamSdkPath: path });
    await steamSessions.refresh();
  };

  const usesProjectSdk = config.steamSdkPathOverride.trim() !== "";
  const sdkPath = usesProjectSdk ? config.steamSdkPathOverride : settings.defaultSteamSdkPath;
  const isLoginRun = lastRunActionMode === "steam_login_test";
  const connecting = isProjectRunning && isLoginRun;
  const connectionError =
    !isRunning && isLoginRun && steamSessions.lastAttemptProfileId === profile.id
      ? lastRunError
      : null;

  return (
    <SurfaceBody>
      {session?.state === "sdk_missing" ? (
        <SurfaceSection
          title="Steamworks SDK"
          hint={
            usesProjectSdk
              ? t("Pasta usada só por este projeto.", "Folder used by this project only.")
              : t("Vale para todos os projetos.", "Shared by every project.")
          }
          action={
            <ForgeButton size="sm" variant="ghost" onClick={() => void openUrl(STEAMWORKS_SDK_URL)}>
              {t("Baixar", "Download")}
              <ExternalLink className="w-[13px] h-[13px]" />
            </ForgeButton>
          }
        >
          <SteamSdkFolderField
            value={sdkPath}
            placeholder="C:\SDKs\Steamworks"
            onCommit={(path) => void report(usesProjectSdk ? saveProjectSdk(path) : saveSharedSdk(path))}
          />
          {sdkPath && (
            <p className="m-0 text-[12px] leading-[16px] text-[var(--red)]">
              {t(
                "O steamcmd não está nessa pasta. Escolha a pasta do SDK extraído do ZIP.",
                "steamcmd is not in this folder. Choose the SDK folder extracted from the ZIP."
              )}
            </p>
          )}
        </SurfaceSection>
      ) : (
        <SurfaceSection title={t("Conta", "Account")}>
          {session && (
            <SteamAccountSection
              key={profile.id}
              status={session}
              connecting={connecting}
              blocked={isRunning && !connecting}
              error={connectionError}
              reusableAccounts={steamSessions.reusableAccountsFor(profile.id)}
              onConnect={(account) => void report(steamSessions.connect(profile, account))}
              onReuseAccount={(sourceId) =>
                void report(steamSessions.reuseAccount(profile.id, sourceId))
              }
              onCancel={() => void report(api.cancelPipeline())}
            />
          )}
          {guard && <SteamGuardPrompt prompt={guard.prompt} onSubmitCode={guard.submitCode} />}
        </SurfaceSection>
      )}

      <SurfaceSection title={t("Destino", "Destination")}>
        <SurfaceRows>
          <SurfaceRow label="App ID">
            <div className={SHORT_FIELD}>
              <ForgeTextField
                aria-label="App ID"
                inputMode="numeric"
                value={config.appId}
                onChange={(e) => patchConfig({ appId: e.target.value.trim() })}
              />
            </div>
          </SurfaceRow>
          <SurfaceRow
            label={t("Branch ativada no envio", "Branch set live on upload")}
            hint={t(
              "Vazio envia a build sem ativar em nenhuma branch.",
              "Empty uploads the build without setting any branch live."
            )}
          >
            <div className={SHORT_FIELD}>
              <ForgeTextField
                aria-label={t("Branch ativada no envio", "Branch set live on upload")}
                spellCheck={false}
                value={config.setLiveBranch}
                onChange={(e) => patchConfig({ setLiveBranch: e.target.value })}
                placeholder={t("nenhuma", "none")}
              />
            </div>
          </SurfaceRow>
        </SurfaceRows>
        <SteamDefaultPublishField appId={config.appId} />
      </SurfaceSection>

      <SurfaceSection title="Depots">
        <SteamDepotEditor
          appId={config.appId}
          depots={config.depots}
          automaticContentDir={previewOutDir}
          onChange={(depots) => patchConfig({ depots })}
        />
      </SurfaceSection>

      <SurfaceAdvanced id="steam">
        <SurfaceRows>
          <SurfaceRow
            label={t("Remover steam_appid.txt da build", "Remove steam_appid.txt from the build")}
          >
            <ForgeSwitch
              ariaLabel={t("Remover steam_appid.txt da build", "Remove steam_appid.txt from the build")}
              checked={config.removeSteamAppIdTxt}
              onChange={(removeSteamAppIdTxt) => patchConfig({ removeSteamAppIdTxt })}
              showStateText={false}
            />
          </SurfaceRow>
          <SurfaceRow
            label={t("Só simular o envio", "Only simulate the upload")}
            hint={t("Confere os arquivos sem mandar nada.", "Checks the files without sending anything.")}
          >
            <ForgeSwitch
              ariaLabel={t("Só simular o envio", "Only simulate the upload")}
              checked={config.previewOnly}
              onChange={(previewOnly) => patchConfig({ previewOnly })}
              showStateText={false}
            />
          </SurfaceRow>
          <SurfaceRow label={t("Log detalhado do envio", "Detailed upload log")}>
            <ForgeSwitch
              ariaLabel={t("Log detalhado do envio", "Detailed upload log")}
              checked={config.verbose}
              onChange={(verbose) => patchConfig({ verbose })}
              showStateText={false}
            />
          </SurfaceRow>
          {session?.state !== "sdk_missing" && (
            <SurfaceRow
              label={t("SDK só deste projeto", "SDK for this project only")}
              hint={t("Vazio usa o SDK dos Ajustes.", "Empty uses the SDK from Settings.")}
            >
              <div className={PATH_FIELD}>
                <SteamSdkFolderField
                  value={config.steamSdkPathOverride}
                  placeholder={settings.defaultSteamSdkPath}
                  onCommit={(path) => void report(saveProjectSdk(path))}
                />
              </div>
            </SurfaceRow>
          )}
          {session?.state === "connected" && (
            <SurfaceRow
              label={t("Testar a conexão", "Test the connection")}
              hint={t("Entra na Steam sem enviar nada.", "Signs in to Steam without uploading anything.")}
            >
              <ForgeButton
                size="sm"
                disabled={isRunning}
                onClick={() => void report(steamSessions.connect(profile))}
              >
                {t("Testar", "Test")}
              </ForgeButton>
            </SurfaceRow>
          )}
        </SurfaceRows>
        <SteamVdfPreview preview={vdfPreview} />
      </SurfaceAdvanced>
    </SurfaceBody>
  );
};

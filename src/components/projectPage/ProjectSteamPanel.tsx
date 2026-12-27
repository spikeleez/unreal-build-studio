import React, { useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Plus, Trash2, Upload } from "lucide-react";
import {
  ForgeButton,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeSwitch,
  ForgeTextField,
} from "../ForgeUI";
import { SteamDefaultBranchNotice } from "../SteamDefaultBranchNotice";
import { useI18n } from "../../i18n";
import type {
  BuildProfile,
  ProfileSecretsStatus,
  SteamDepotConfig,
  SteamSdkInfo,
  VdfPreview,
} from "../../types/models";

export interface ProjectSteamPanelProps {
  profile: BuildProfile;
  defaultSdkPath: string;
  sdkInfo: SteamSdkInfo | null;
  secretsStatus: ProfileSecretsStatus;
  vdfPreview: VdfPreview | null;
  isRunning: boolean;
  onChangeProfile: (updated: BuildProfile) => void;
  onSaveSteamSecrets: (username?: string, password?: string) => void;
  onPickSdkDir: () => void;
  onReinspectSdk: () => void;
  onOpenSteamGuard: () => void;
  onOpenGlobalSteamSettings: () => void;
  onUploadExistingBuild: () => void;
}

export const ProjectSteamPanel: React.FC<ProjectSteamPanelProps> = ({
  profile,
  defaultSdkPath,
  sdkInfo,
  secretsStatus,
  vdfPreview,
  isRunning,
  onChangeProfile,
  onSaveSteamSecrets,
  onPickSdkDir,
  onReinspectSdk,
  onOpenSteamGuard,
  onOpenGlobalSteamSettings,
  onUploadExistingBuild,
}) => {
  const { t } = useI18n();
  const sc = profile.steamConfig;
  const [showCredentials, setShowCredentials] = useState(false);
  const [showVdf, setShowVdf] = useState(false);
  const [editingDepotId, setEditingDepotId] = useState<string | null>(null);
  const [userInput, setUserInput] = useState("");
  const [passInput, setPassInput] = useState("");

  const patchSc = (partial: Partial<BuildProfile["steamConfig"]>) => {
    onChangeProfile({
      ...profile,
      steamConfig: { ...sc, ...partial },
    });
  };

  const updateDepot = (id: string, partial: Partial<SteamDepotConfig>) => {
    patchSc({
      depots: sc.depots.map((d) => (d.id === id ? { ...d, ...partial } : d)),
    });
  };

  const addDepot = () => {
    const newId = `depot-${Date.now()}`;
    const next: SteamDepotConfig = {
      id: newId,
      enabled: true,
      label: t(`Depot ${sc.depots.length + 1}`, `Depot ${sc.depots.length + 1}`),
      depotId: "",
      sourceTarget: "client",
      contentRootOverride: "",
      fileMappings: [{ localPath: "*", depotPath: ".", recursive: true }],
      fileExclusions: ["*.pdb"],
      installScript: "",
      fileProperties: [],
    };
    patchSc({ depots: [...sc.depots, next] });
    setEditingDepotId(newId);
  };

  const removeDepot = (id: string) => {
    patchSc({ depots: sc.depots.filter((d) => d.id !== id) });
    if (editingDepotId === id) setEditingDepotId(null);
  };

  const activeDepotsCount = sc.depots.filter((d) => d.enabled).length;
  const branchEnabled = sc.setLiveBranch.trim().length > 0;
  const effectiveSdk = sc.steamSdkPathOverride.trim() || defaultSdkPath;

  return (
    <div className="flex flex-col gap-[16px]">
      {/* Top Banner: Pipeline Switch + Global SDK Status + Steam Guard */}
      <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--modal-panel)] px-[16px] py-[13px] flex items-center justify-between gap-[12px] flex-wrap">
        <div className="flex items-center gap-[12px] min-w-0">
          <ForgeSwitch
            checked={sc.enabledInPipeline}
            onChange={(v) => patchSc({ enabledInPipeline: v })}
            showStateText={false}
          />
          <div className="flex flex-col gap-[2px] min-w-0">
            <span className="text-[13px] font-semibold text-[var(--label-primary)]">
              {t(
                "Enviar automaticamente para a Steam ao finalizar build",
                "Upload automatically to Steam when build finishes"
              )}
            </span>
            <span className="text-[11.5px] text-[var(--label-secondary)] truncate">
              {sdkInfo?.valid
                ? t(
                    `SDK ${sdkInfo.sdkVersion} (${effectiveSdk}) · ${
                      sdkInfo.hasCachedSession
                        ? `Sessão: ${sdkInfo.cachedAccounts[0] || "OK"}`
                        : secretsStatus.hasSteamUsername
                        ? `DPAPI: ${secretsStatus.steamUsernameMasked}`
                        : "Autenticação pendente"
                    }`,
                    `SDK ${sdkInfo.sdkVersion} (${effectiveSdk}) · ${
                      sdkInfo.hasCachedSession
                        ? `Session: ${sdkInfo.cachedAccounts[0] || "OK"}`
                        : secretsStatus.hasSteamUsername
                        ? `DPAPI: ${secretsStatus.steamUsernameMasked}`
                        : "Auth pending"
                    }`
                  )
                : t(
                    "Steamworks SDK não validado — configure no Cofre Global ou informe um override.",
                    "Steamworks SDK not validated — set it in Global Settings or override below."
                  )}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-[8px] flex-wrap shrink-0">
          <ForgeStatusBadge tone={sdkInfo?.valid ? "green" : "red"}>
            {sdkInfo?.valid
              ? t("● SDK & Sessão OK", "● SDK Ready")
              : t("● SDK pendente", "● SDK missing")}
          </ForgeStatusBadge>
          <ForgeButton size="sm" onClick={onReinspectSdk}>
            {t("Validar SDK", "Validate SDK")}
          </ForgeButton>
          <ForgeButton
            size="sm"
            disabled={!sdkInfo?.valid || isRunning}
            onClick={onOpenSteamGuard}
          >
            {t("Steam Guard / Testar", "Steam Guard / Test")}
          </ForgeButton>
        </div>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
        {/* Left: SteamPipe Distribution */}
        <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[12px]">
          <h3 className="text-[13.5px] font-semibold text-[var(--label-primary)] m-0">
            {t("Destino SteamPipe", "SteamPipe target")}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
            <ForgeFieldLabel label="Steam AppID">
              <ForgeTextField
                value={sc.appId}
                onChange={(e) => patchSc({ appId: e.target.value })}
                placeholder="2941200"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Após o upload", "After upload")}>
              <ForgeSelect
                value={branchEnabled ? "activate" : "none"}
                onChange={(e) => {
                  if (e.target.value === "none") {
                    patchSc({ setLiveBranch: "" });
                  } else if (!sc.setLiveBranch.trim()) {
                    patchSc({ setLiveBranch: "qa-internal" });
                  }
                }}
              >
                <option value="activate">
                  {t("Ativar na branch beta", "Set live on beta branch")}
                </option>
                <option value="none">
                  {t("Apenas subir build", "Upload only (no SetLive)")}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>
          </div>

          {branchEnabled && (
            <ForgeFieldLabel
              label={t("Branch Steam (Set Live)", "Steam branch (Set Live)")}
              hint={t(
                "Branch configurada no Steamworks Partner (independente da branch Git).",
                "Branch configured in Steamworks Partner (independent from your Git branch)."
              )}
            >
              <ForgeTextField
                value={sc.setLiveBranch}
                onChange={(e) => patchSc({ setLiveBranch: e.target.value })}
                placeholder="qa-internal, playtest, beta"
              />
            </ForgeFieldLabel>
          )}
          <SteamDefaultBranchNotice config={sc} />

          <div className="flex flex-col gap-[8px] pt-[2px]">
            <ForgeCheckbox
              checked={sc.removeSteamAppIdTxt}
              onChange={(v) => patchSc({ removeSteamAppIdTxt: v })}
              label={t(
                "Remover steam_appid.txt do pacote antes do upload",
                "Remove steam_appid.txt from package before upload"
              )}
            />
            <ForgeCheckbox
              checked={sc.previewOnly}
              onChange={(v) => patchSc({ previewOnly: v })}
              label={t(
                "Modo Preview (-preview): validar manifests sem publicar na Steam",
                "Preview mode (-preview): validate manifests without uploading"
              )}
            />
            <ForgeCheckbox
              checked={sc.verbose}
              onChange={(v) => patchSc({ verbose: v })}
              label={t(
                "Logs detalhados do SteamPipe (-verbose)",
                "Verbose SteamPipe logs (-verbose)"
              )}
            />
          </div>

          {/* Single Global SDK Reference + Optional Per-Project Credentials Collapsible */}
          <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[12px] flex flex-col gap-[10px]">
            <div className="flex items-center justify-between gap-[10px] flex-wrap">
              <button
                type="button"
                onClick={() => setShowCredentials((v) => !v)}
                className="inline-flex items-center gap-[6px] text-[12px] font-semibold text-[var(--label-primary)] cursor-pointer bg-transparent border-0 p-0"
              >
                {showCredentials ? (
                  <ChevronDown className="w-[14px] h-[14px] text-[var(--profile-ink)]" />
                ) : (
                  <ChevronRight className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
                )}
                {t("Conta DPAPI & Override de SDK do projeto", "Project DPAPI account & SDK override")}
              </button>
              <button
                type="button"
                onClick={onOpenGlobalSteamSettings}
                className="inline-flex items-center gap-[4px] text-[11.5px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer bg-transparent border-0 p-0"
              >
                {t("SDK Global", "Global SDK")}
                <ExternalLink className="w-[12px] h-[12px]" />
              </button>
            </div>

            {showCredentials && (
              <div className="flex flex-col gap-[10px] pt-[6px] border-t border-[var(--divider)]">
                <ForgeFieldLabel label={t("Override da pasta do SDK (opcional)", "SDK folder override (optional)")}>
                  <ForgeTextField
                    value={sc.steamSdkPathOverride}
                    onChange={(e) => patchSc({ steamSdkPathOverride: e.target.value })}
                    placeholder={defaultSdkPath || "C:\\SDKs\\Steamworks"}
                    actionLabel={t("Procurar…", "Browse…")}
                    onAction={onPickSdkDir}
                  />
                </ForgeFieldLabel>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px]">
                  <ForgeFieldLabel label={t("Usuário Steamworks (DPAPI)", "Steamworks user (DPAPI)")}>
                    <ForgeTextField
                      value={userInput}
                      onChange={(e) => setUserInput(e.target.value)}
                      placeholder={
                        secretsStatus.hasSteamUsername
                          ? secretsStatus.steamUsernameMasked
                          : t("usuário de build", "build username")
                      }
                    />
                  </ForgeFieldLabel>
                  <ForgeFieldLabel label={t("Senha (DPAPI)", "Password (DPAPI)")}>
                    <ForgeTextField
                      type="password"
                      value={passInput}
                      onChange={(e) => setPassInput(e.target.value)}
                      placeholder={
                        secretsStatus.hasSteamPassword
                          ? t("•••••••• (salva)", "•••••••• (saved)")
                          : t("opcional se cacheado", "optional if cached")
                      }
                    />
                  </ForgeFieldLabel>
                </div>

                {(userInput.trim() || passInput.trim()) && (
                  <div>
                    <ForgeButton
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        onSaveSteamSecrets(
                          userInput.trim() || undefined,
                          passInput.trim() || undefined
                        );
                        setUserInput("");
                        setPassInput("");
                      }}
                    >
                      {t("Salvar credenciais no cofre DPAPI", "Save credentials to DPAPI vault")}
                    </ForgeButton>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Unified Depots List (replaces separate Depots tab!) */}
        <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[12px]">
          <div className="flex items-center justify-between gap-[8px]">
            <h3 className="text-[13.5px] font-semibold text-[var(--label-primary)] m-0">
              {t("Depots deste projeto (Unificado)", "Project Depots (Unified)")}
            </h3>
            <ForgeStatusBadge tone="accent">
              {t(
                `${activeDepotsCount} de ${sc.depots.length} ativo(s)`,
                `${activeDepotsCount} of ${sc.depots.length} active`
              )}
            </ForgeStatusBadge>
          </div>

          <div className="flex flex-col gap-[8px]">
            {sc.depots.map((depot) => {
              const isEditing = editingDepotId === depot.id;
              return (
                <div
                  key={depot.id}
                  className={`rounded-[10px] border p-[12px] flex flex-col gap-[8px] transition-colors ${
                    depot.enabled
                      ? "border-[var(--profile-accent)]/35 bg-[var(--profile-tint)]/45"
                      : "border-[var(--divider)] bg-[var(--surface-control)]/55"
                  }`}
                >
                  <div className="flex items-center justify-between gap-[8px]">
                    <button
                      type="button"
                      onClick={() => setEditingDepotId(isEditing ? null : depot.id)}
                      className="flex items-center gap-[8px] min-w-0 text-left cursor-pointer bg-transparent border-0 p-0"
                    >
                      <ForgeStatusBadge
                        tone={depot.enabled ? "accent" : "neutral"}
                        className="font-mono-code shrink-0"
                      >
                        {depot.depotId.trim() || t("Sem ID", "No ID")}
                      </ForgeStatusBadge>
                      <span className="text-[12.5px] font-semibold text-[var(--label-primary)] truncate">
                        {depot.label || t("Depot sem nome", "Unnamed depot")}
                      </span>
                    </button>
                    <div className="flex items-center gap-[8px] shrink-0">
                      <ForgeSwitch
                        checked={depot.enabled}
                        onChange={(v) => updateDepot(depot.id, { enabled: v })}
                        showStateText={false}
                      />
                      {sc.depots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeDepot(depot.id)}
                          title={t("Remover depot", "Remove depot")}
                          className="h-[26px] w-[26px] rounded-[7px] hover:bg-[var(--tint-red)] text-[var(--label-secondary)] hover:text-[var(--red)] flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-[13px] h-[13px]" />
                        </button>
                      )}
                    </div>
                  </div>

                  {!isEditing ? (
                    <div className="flex items-center justify-between gap-[8px] text-[11px] font-mono-code text-[var(--label-secondary)]">
                      <span className="truncate">
                        {depot.contentRootOverride.trim() || `{output} (${depot.sourceTarget})`}
                      </span>
                      <span className="text-[var(--label-tertiary)] shrink-0">
                        {depot.fileExclusions.length > 0
                          ? depot.fileExclusions.slice(0, 2).join(", ")
                          : t("Sem exclusões", "No exclusions")}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-[8px] pt-[6px] border-t border-[var(--divider)]">
                      <div className="grid grid-cols-2 gap-[8px]">
                        <ForgeFieldLabel label="Depot ID">
                          <ForgeTextField
                            value={depot.depotId}
                            onChange={(e) => updateDepot(depot.id, { depotId: e.target.value })}
                            placeholder="2941201"
                          />
                        </ForgeFieldLabel>
                        <ForgeFieldLabel label={t("Rótulo", "Label")}>
                          <ForgeTextField
                            value={depot.label}
                            onChange={(e) => updateDepot(depot.id, { label: e.target.value })}
                            placeholder="Windows Content (Win64)"
                          />
                        </ForgeFieldLabel>
                      </div>
                      <ForgeFieldLabel label={t("Exclusões (separadas por vírgula)", "Exclusions (comma-separated)")}>
                        <ForgeTextField
                          value={depot.fileExclusions.join(", ")}
                          onChange={(e) =>
                            updateDepot(depot.id, {
                              fileExclusions: e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="*.pdb, Saved/, *.sym"
                        />
                      </ForgeFieldLabel>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-[8px]">
            <ForgeButton size="sm" onClick={addDepot}>
              <Plus className="w-[13.5px] h-[13.5px]" />
              {t("Adicionar Depot", "Add Depot")}
            </ForgeButton>
            <ForgeButton size="sm" onClick={() => setShowVdf((v) => !v)}>
              {showVdf
                ? t("Ocultar .vdf", "Hide .vdf")
                : t("Pré-visualizar app_build.vdf", "Preview app_build.vdf")}
            </ForgeButton>
            <ForgeButton size="sm" onClick={onUploadExistingBuild}>
              <Upload className="w-[13.5px] h-[13.5px]" />
              {t("Enviar build pronta…", "Upload existing build…")}
            </ForgeButton>
          </div>

          {showVdf && vdfPreview && (
            <pre className="m-0 rounded-[9px] border border-[var(--divider)] bg-[var(--surface-code)] p-[12px] text-[11px] leading-[16px] font-mono-code text-[var(--label-secondary)] overflow-x-auto max-h-[180px]">
              {vdfPreview.appVdfContent}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};

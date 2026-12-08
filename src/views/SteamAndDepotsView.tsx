import React, { useState } from "react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  BuildProfile,
  ProfileSecretsStatus,
  SteamDepotConfig,
  SteamSdkInfo,
  VdfPreview,
} from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeFooterBar,
  ForgeKeyValue,
  ForgePageHeader,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeSwitch,
  ForgeTextField,
  type ScreenId,
} from "../components/ForgeUI";

export const SteamView: React.FC<{
  profile: BuildProfile;
  defaultSdkPath: string;
  sdkInfo: SteamSdkInfo | null;
  secretsStatus: ProfileSecretsStatus;
  existingUploadDir: string | null;
  isRunning: boolean;
  onChangeProfile: (p: BuildProfile) => void;
  onChangeExistingUploadDir: (dir: string | null) => void;
  onSaveSteamSecrets: (username?: string, password?: string) => void;
  onPickSdkDir: () => void;
  onReinspectSdk: () => void;
  onPickExistingArtifactDir: () => void;
  onOpenReviewUpload: () => void;
  onOpenReviewFull: () => void;
  onTestSteamLogin: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  defaultSdkPath,
  sdkInfo,
  secretsStatus,
  existingUploadDir,
  isRunning,
  onChangeProfile,
  onChangeExistingUploadDir,
  onSaveSteamSecrets,
  onPickSdkDir,
  onReinspectSdk,
  onPickExistingArtifactDir,
  onOpenReviewUpload,
  onOpenReviewFull,
  onTestSteamLogin,
  onNavigate,
}) => {
  const { t } = useI18n();
  const sc = profile.steamConfig;
  const [userInput, setUserInput] = useState("");
  const [passInput, setPassInput] = useState("");

  const patchSc = (partial: Partial<BuildProfile["steamConfig"]>) => {
    onChangeProfile({
      ...profile,
      steamConfig: { ...sc, ...partial },
    });
  };

  const effectiveSdk = sc.steamSdkPathOverride.trim() || defaultSdkPath;
  const uploadSourceMode = existingUploadDir ? "existing" : "pipeline";
  const branchEnabled = sc.setLiveBranch.trim().length > 0;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   STEAM"
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={t("Da sua máquina para a Steam.", "From your workstation to Steam.")}
        subtitle={t(
          "Configure o SDK, a conta de build e o destino da distribuição.",
          "Configure Steamworks SDK, build account credentials, and upload target."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
          {/* Card 1 */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("SDK e autenticação", "SDK and authentication")}
              </h2>
              <ForgeSwitch
                checked={sc.enabledInPipeline}
                onChange={(v) => patchSc({ enabledInPipeline: v })}
                onText={t("Na pipeline", "In pipeline")}
                offText={t("Opcional", "Optional")}
              />
            </div>

            <ForgeFieldLabel
              label={t("Diretório do SDK Steamworks", "Steamworks SDK folder")}
              hint={t(
                "Aponte para a pasta raiz do SDK (usa tools\\ContentBuilder\\builder\\steamcmd.exe).",
                "Point to the SDK root directory (uses tools\\ContentBuilder\\builder\\steamcmd.exe)."
              )}
            >
              <ForgeTextField
                value={sc.steamSdkPathOverride}
                onChange={(e) => patchSc({ steamSdkPathOverride: e.target.value })}
                placeholder={defaultSdkPath || "C:\\SDKs\\Steamworks"}
                actionLabel={t("Procurar…", "Browse…")}
                onAction={onPickSdkDir}
              />
            </ForgeFieldLabel>

            <div className="flex flex-wrap items-center gap-[10px]">
              <ForgeStatusBadge tone={sdkInfo?.valid ? "green" : "red"}>
                {sdkInfo?.valid
                  ? t(
                      `Estrutura válida · SDK ${sdkInfo.sdkVersion}`,
                      `Valid structure · SDK ${sdkInfo.sdkVersion}`
                    )
                  : effectiveSdk
                  ? t("steamcmd.exe não encontrado", "steamcmd.exe not found")
                  : t("SDK não configurado", "SDK not configured")}
              </ForgeStatusBadge>
              <ForgeButton size="sm" onClick={onReinspectSdk}>
                {t("Validar instalação", "Validate install")}
              </ForgeButton>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-[10px]">
              <ForgeFieldLabel label={t("Conta de build (DPAPI local)", "Build account (local DPAPI)")}>
                <ForgeTextField
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  placeholder={
                    secretsStatus.hasSteamUsername
                      ? secretsStatus.steamUsernameMasked
                      : t("usuário Steamworks", "Steamworks username")
                  }
                />
              </ForgeFieldLabel>

              <ForgeFieldLabel label={t("Senha (DPAPI local)", "Password (local DPAPI)")}>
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

            <div className="flex flex-wrap items-center gap-[8px]">
              {(userInput.trim() || passInput.trim()) && (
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
                  {t("Salvar credenciais no cofre", "Save credentials to vault")}
                </ForgeButton>
              )}

              <ForgeButton
                disabled={!sdkInfo?.valid || isRunning}
                onClick={() => onNavigate("steam_guard")}
              >
                {t("Autenticar / Steam Guard", "Authenticate / Steam Guard")}
              </ForgeButton>

              <ForgeStatusBadge
                tone={
                  sdkInfo?.hasCachedSession || secretsStatus.hasSteamUsername
                    ? "green"
                    : "neutral"
                }
              >
                {sdkInfo?.hasCachedSession
                  ? t(
                      `Sessão cacheada (${sdkInfo.cachedAccounts[0] || "OK"})`,
                      `Cached session (${sdkInfo.cachedAccounts[0] || "OK"})`
                    )
                  : secretsStatus.hasSteamUsername
                  ? t("Credenciais salvas no DPAPI", "Credentials saved in DPAPI")
                  : t("Sem sessão cacheada", "No cached session")}
              </ForgeStatusBadge>
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "Credenciais são criptografadas com Windows DPAPI e nunca são incluídas em JSONs exportados nem nos logs.",
                "Credentials are encrypted using Windows DPAPI and are never included in exported JSON profiles or logs."
              )}
            </p>
          </ForgeCard>

          {/* Card 2 */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Destino da distribuição", "Distribution target")}
            </h2>

            <ForgeFieldLabel label="Steam AppID">
              <ForgeTextField
                value={sc.appId}
                onChange={(e) => patchSc({ appId: e.target.value })}
                placeholder={t("Ex: 480000", "e.g. 480000")}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Após o upload", "After upload")}>
              <ForgeSelect
                value={branchEnabled ? "activate" : "none"}
                onChange={(e) => {
                  if (e.target.value === "none") {
                    patchSc({ setLiveBranch: "" });
                  } else if (!sc.setLiveBranch.trim()) {
                    patchSc({ setLiveBranch: "development" });
                  }
                }}
              >
                <option value="activate">
                  {t("Ativar na branch beta selecionada", "Set live on selected beta branch")}
                </option>
                <option value="none">
                  {t("Apenas subir build (não ativar branch)", "Upload build only (do not set live)")}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {branchEnabled && (
              <ForgeFieldLabel
                label={t(
                  "Branch Steam (não é a branch GitHub)",
                  "Steam branch (not your GitHub branch)"
                )}
              >
                <ForgeTextField
                  value={sc.setLiveBranch}
                  onChange={(e) => patchSc({ setLiveBranch: e.target.value })}
                  placeholder={t(
                    "Ex: qa-internal, development, playtest",
                    "e.g. qa-internal, development, playtest"
                  )}
                />
              </ForgeFieldLabel>
            )}

            <div className="flex flex-col gap-[8px] pt-[2px]">
              <ForgeCheckbox
                checked={sc.previewOnly}
                onChange={(v) => patchSc({ previewOnly: v })}
                label={t(
                  "Modo Preview (-preview): gerar manifests sem enviar para a Steam",
                  "Preview mode (-preview): build manifests without uploading to Steam"
                )}
              />
              <ForgeCheckbox
                checked={sc.removeSteamAppIdTxt}
                onChange={(v) => patchSc({ removeSteamAppIdTxt: v })}
                label={t(
                  "Remover steam_appid.txt do pacote antes do upload",
                  "Remove steam_appid.txt from package before upload"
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

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "A branch default nunca é ativada automaticamente sem configuração explícita no Steamworks Partner.",
                "The default branch is never made live automatically without explicit configuration in Steamworks Partner."
              )}
            </p>
          </ForgeCard>

          {/* Card 3 */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Qual build enviar?", "Which build to upload?")}
            </h2>

            <ForgeFieldLabel
              label={t("Artefato", "Artifact")}
              hint={t(
                "Para upload independente: selecione uma pasta de build pronta.",
                "For standalone uploads: choose an already packaged build folder."
              )}
            >
              <ForgeSelect
                value={uploadSourceMode}
                onChange={(e) => {
                  if (e.target.value === "pipeline") {
                    onChangeExistingUploadDir(null);
                  } else {
                    onPickExistingArtifactDir();
                  }
                }}
              >
                <option value="pipeline">
                  {t("Saída desta pipeline", "Output from this pipeline")}
                </option>
                <option value="existing">
                  {t("Pasta existente no computador", "Existing folder on disk")}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {existingUploadDir && (
              <ForgeTextField
                value={existingUploadDir}
                readOnly
                actionLabel={t("Limpar", "Clear")}
                onAction={() => onChangeExistingUploadDir(null)}
              />
            )}

            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeButton onClick={onPickExistingArtifactDir}>
                {t("Selecionar artefato existente", "Select existing artifact")}
              </ForgeButton>
              <ForgeButton
                disabled={!sdkInfo?.valid}
                onClick={onOpenReviewUpload}
              >
                {t("Revisar somente upload →", "Review upload only →")}
              </ForgeButton>
            </div>
          </ForgeCard>

          {/* Card 4 */}
          <ForgeCard className="flex flex-col gap-[12px] justify-between">
            <div className="flex flex-col gap-[10px]">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Conteúdo e intermediários SteamPipe", "SteamPipe content and paths")}
              </h2>

              <ForgeKeyValue
                label={t("Depots configurados", "Configured depots")}
                value={t(
                  `${sc.depots.filter((d) => d.enabled).length} ativo(s) / ${
                    sc.depots.length
                  } total`,
                  `${sc.depots.filter((d) => d.enabled).length} active / ${
                    sc.depots.length
                  } total`
                )}
              />
              <ForgeKeyValue
                label="ContentRoot"
                value={
                  sc.contentRoot || t("Saída automática do perfil", "Automatic profile output")
                }
              />
              <ForgeKeyValue
                label="BuildOutput"
                value={sc.buildOutputPath || "ContentBuilder\\output (SDK)"}
              />
            </div>

            <div>
              <ForgeButton onClick={() => onNavigate("depots")}>
                {t(
                  `Configurar depots e arquivos (${sc.depots.length})`,
                  `Configure depots & files (${sc.depots.length})`
                )}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        <ForgeCallout tone="yellow">
          {t(
            "Upload não lança o jogo na loja. A branch default deve ser ativada manualmente no Steamworks Partner, com as confirmações exigidas pela Valve.",
            "Uploading never releases the game on the store. The default branch can only be promoted manually in Steamworks Partner."
          )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("output")}>{t("Voltar", "Back")}</ForgeButton>
        <ForgeButton disabled={!sdkInfo?.valid || isRunning} onClick={onTestSteamLogin}>
          {t("Testar login Steam", "Test Steam login")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={onOpenReviewFull}>
          {t("Revisar pipeline", "Review pipeline")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const DepotsView: React.FC<{
  profile: BuildProfile;
  vdfPreview: VdfPreview | null;
  previewOutDir: string;
  onChangeProfile: (p: BuildProfile) => void;
  onPreviewDryRunSteam: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  vdfPreview,
  previewOutDir,
  onChangeProfile,
  onPreviewDryRunSteam,
  onNavigate,
}) => {
  const { t } = useI18n();
  const sc = profile.steamConfig;
  const [selectedDepotIdx, setSelectedDepotIdx] = useState(0);
  const [newLocalPath, setNewLocalPath] = useState("*");
  const [newDepotPath, setNewDepotPath] = useState(".");
  const [newExclusion, setNewExclusion] = useState("");
  const [showVdfModal, setShowVdfModal] = useState(false);

  const safeIdx = Math.min(selectedDepotIdx, Math.max(0, sc.depots.length - 1));
  const activeDepot = sc.depots[safeIdx] ?? null;

  const updateDepot = (partial: Partial<SteamDepotConfig>) => {
    if (!activeDepot) return;
    const next = sc.depots.map((d, idx) =>
      idx === safeIdx ? { ...d, ...partial } : d
    );
    onChangeProfile({
      ...profile,
      steamConfig: { ...sc, depots: next },
    });
  };

  const handleAddDepot = () => {
    const newItem: SteamDepotConfig = {
      id: `depot-${Date.now()}`,
      enabled: true,
      label: `Depot ${sc.depots.length + 1}`,
      depotId: "",
      sourceTarget: "custom",
      contentRootOverride: "",
      fileMappings: [{ localPath: "*", depotPath: ".", recursive: true }],
      fileExclusions: ["*.pdb"],
      installScript: "",
      fileProperties: [],
    };
    const next = [...sc.depots, newItem];
    onChangeProfile({
      ...profile,
      steamConfig: { ...sc, depots: next },
    });
    setSelectedDepotIdx(next.length - 1);
  };

  const handleRemoveDepot = () => {
    if (sc.depots.length <= 1) return;
    const next = sc.depots.filter((_, idx) => idx !== safeIdx);
    onChangeProfile({
      ...profile,
      steamConfig: { ...sc, depots: next },
    });
    setSelectedDepotIdx(Math.max(0, safeIdx - 1));
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   STEAM   /   DEPOTS E ARQUIVOS",
          "WORKSPACE   /   STEAM   /   DEPOTS & FILES"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={t("Cada arquivo no lugar certo.", "Every file in the right place.")}
        subtitle={t(
          "Mapeie o conteúdo da distribuição para os depots do seu app.",
          "Map package contents to your Steam app depots."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)] gap-[16px] items-start">
          {/* Left card: Depots list */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Depots do app", "App depots")} {sc.appId || "—"}
            </h2>

            <div className="flex flex-col gap-[6px]">
              {sc.depots.map((d, idx) => {
                const isSel = idx === safeIdx;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDepotIdx(idx)}
                    className={`w-full rounded-[12px] px-[12px] py-[10px] flex items-center justify-between gap-[8px] text-left cursor-pointer transition-colors ${
                      isSel
                        ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                        : "hover:bg-[var(--fill-tertiary)] text-[var(--label-secondary)]"
                    }`}
                  >
                    <span className="text-[13px] leading-[16px] truncate">
                      {d.depotId || t("Sem ID", "No ID")} · {d.label}
                    </span>
                    {!d.enabled && (
                      <span className="text-[11px] opacity-75">
                        {t("Inativo", "Inactive")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-[8px] pt-[2px]">
              <ForgeButton size="sm" onClick={handleAddDepot}>
                {t("Adicionar depot", "Add depot")}
              </ForgeButton>
              {sc.depots.length > 1 && (
                <ForgeButton size="sm" onClick={handleRemoveDepot}>
                  {t("Remover", "Remove")}
                </ForgeButton>
              )}
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "Os IDs precisam existir no Steamworks e pertencer ao app.",
                "Depot IDs must exist in Steamworks and belong to this AppID."
              )}
            </p>
          </ForgeCard>

          {/* Right card: Selected depot rules */}
          {activeDepot && (
            <ForgeCard className="flex flex-col gap-[12px]">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                  {activeDepot.label || "Depot"} ·{" "}
                  {activeDepot.depotId || t("Novo", "New")}
                </h2>
                <ForgeSwitch
                  checked={activeDepot.enabled}
                  onChange={(v) => updateDepot({ enabled: v })}
                />
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-3 gap-[10px]">
                <ForgeFieldLabel label={t("Nome / descrição", "Label / description")}>
                  <ForgeTextField
                    value={activeDepot.label}
                    onChange={(e) => updateDepot({ label: e.target.value })}
                    placeholder="Windows Client"
                  />
                </ForgeFieldLabel>

                <ForgeFieldLabel label="DepotID">
                  <ForgeTextField
                    value={activeDepot.depotId}
                    onChange={(e) => updateDepot({ depotId: e.target.value })}
                    placeholder="480001"
                  />
                </ForgeFieldLabel>

                <ForgeFieldLabel label={t("Origem / Plataforma", "Source / Platform")}>
                  <ForgeSelect
                    value={activeDepot.sourceTarget}
                    onChange={(e) =>
                      updateDepot({
                        sourceTarget: e.target.value as "client" | "server" | "custom",
                      })
                    }
                  >
                    <option value="client">Client / Game</option>
                    <option value="server">Dedicated Server</option>
                    <option value="custom">
                      {t("ContentRoot customizado", "Custom ContentRoot")}
                    </option>
                  </ForgeSelect>
                </ForgeFieldLabel>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-[10px]">
                <ForgeFieldLabel
                  label={t("ContentRoot deste depot (opcional)", "Depot ContentRoot (optional)")}
                  hint={t(
                    "Deixe vazio para usar o diretório automático da build.",
                    "Leave empty to use the automatic build output directory."
                  )}
                >
                  <ForgeTextField
                    value={activeDepot.contentRootOverride}
                    onChange={(e) =>
                      updateDepot({ contentRootOverride: e.target.value })
                    }
                    placeholder={previewOutDir || t("Automático", "Automatic")}
                  />
                </ForgeFieldLabel>

                <ForgeFieldLabel label={t("InstallScript (opcional)", "InstallScript (optional)")}>
                  <ForgeTextField
                    value={activeDepot.installScript}
                    onChange={(e) => updateDepot({ installScript: e.target.value })}
                    placeholder={t(
                      "Ex: _CommonRedist\\installscript.vdf",
                      "e.g. _CommonRedist\\installscript.vdf"
                    )}
                  />
                </ForgeFieldLabel>
              </div>
            </ForgeCard>
          )}
        </div>

        {/* FileMapping & Exclusions Table */}
        {activeDepot && (
          <ForgeCard className="px-[16px] py-[10px] flex flex-col gap-[8px]">
            <div className="grid grid-cols-[minmax(110px,1fr)_minmax(110px,1fr)_82px_88px_64px] gap-[12px] py-[8px] border-b border-[var(--divider)] text-[10px] text-[var(--label-secondary)] uppercase">
              <span>LOCALPATH</span>
              <span>DEPOTPATH</span>
              <span>{t("RECURSIVO", "RECURSIVE")}</span>
              <span>{t("REGRA", "RULE")}</span>
              <span />
            </div>

            <div className="divide-y divide-[var(--divider)]">
              {activeDepot.fileMappings.map((fm, idx) => (
                <div
                  key={`inc-${idx}`}
                  className="grid grid-cols-[minmax(110px,1fr)_minmax(110px,1fr)_82px_88px_64px] gap-[12px] items-center py-[10px] text-[12px]"
                >
                  <span className="font-mono-code text-[var(--label-primary)] truncate">
                    {fm.localPath}
                  </span>
                  <span className="font-mono-code text-[var(--label-primary)] truncate">
                    {fm.depotPath}
                  </span>
                  <span className="text-[var(--label-primary)]">
                    {fm.recursive ? t("Sim", "Yes") : t("Não", "No")}
                  </span>
                  <span className="text-[var(--profile-ink)]">
                    {t("Incluir", "Include")}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateDepot({
                        fileMappings: activeDepot.fileMappings.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-[11px] text-[var(--red)] hover:underline cursor-pointer text-right"
                  >
                    {t("Remover", "Remove")}
                  </button>
                </div>
              ))}

              {activeDepot.fileExclusions.map((ex, idx) => (
                <div
                  key={`exc-${idx}`}
                  className="grid grid-cols-[minmax(110px,1fr)_minmax(110px,1fr)_82px_88px_64px] gap-[12px] items-center py-[10px] text-[12px]"
                >
                  <span className="font-mono-code text-[var(--label-primary)] truncate">
                    {ex}
                  </span>
                  <span className="text-[var(--label-secondary)]">—</span>
                  <span className="text-[var(--label-primary)]">{t("Sim", "Yes")}</span>
                  <span className="text-[var(--yellow)]">{t("Excluir", "Exclude")}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateDepot({
                        fileExclusions: activeDepot.fileExclusions.filter(
                          (_, i) => i !== idx
                        ),
                      })
                    }
                    className="text-[11px] text-[var(--red)] hover:underline cursor-pointer text-right"
                  >
                    {t("Remover", "Remove")}
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-[8px] pt-[6px] border-t border-[var(--divider)]">
              <ForgeTextField
                value={newLocalPath}
                onChange={(e) => setNewLocalPath(e.target.value)}
                placeholder={t("LocalPath (ex: * ou Engine\\*)", "LocalPath (e.g. * or Engine\\*)")}
              />
              <ForgeTextField
                value={newDepotPath}
                onChange={(e) => setNewDepotPath(e.target.value)}
                placeholder={t("DepotPath (ex: .)", "DepotPath (e.g. .)")}
              />
              <div className="flex items-center gap-[8px]">
                <ForgeButton
                  size="sm"
                  onClick={() => {
                    if (!newLocalPath.trim()) return;
                    updateDepot({
                      fileMappings: [
                        ...activeDepot.fileMappings,
                        {
                          localPath: newLocalPath.trim(),
                          depotPath: newDepotPath.trim() || ".",
                          recursive: true,
                        },
                      ],
                    });
                  }}
                >
                  {t("+ Regra FileMapping", "+ FileMapping rule")}
                </ForgeButton>
                <ForgeButton
                  size="sm"
                  onClick={() => {
                    const pat = newExclusion.trim() || "*.log";
                    updateDepot({
                      fileExclusions: [...activeDepot.fileExclusions, pat],
                    });
                    setNewExclusion("");
                  }}
                >
                  {t("+ Exclusão", "+ Exclusion")}
                </ForgeButton>
              </div>
            </div>
          </ForgeCard>
        )}

        {/* Bottom VDF Preview + Dry-Run Validation */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px]">
          <ForgeCard className="flex flex-col gap-[10px]">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Prévia dos VDFs gerados", "Generated VDF preview")}
              </h3>
              <ForgeButton
                size="sm"
                onClick={() => setShowVdfModal((v) => !v)}
              >
                {showVdfModal
                  ? t("Ocultar VDF", "Hide VDF")
                  : t("Inspecionar VDF", "Inspect VDF")}
              </ForgeButton>
            </div>
            <ForgeKeyValue
              label="App Build VDF"
              value={vdfPreview?.appVdfName || `app_${sc.appId || "APPID"}.vdf`}
            />
            <ForgeKeyValue
              label="Depot VDFs"
              value={
                vdfPreview?.depotVdfs.map(([n]) => n).join(", ") ||
                t("Nenhum", "None")
              }
            />
            {showVdfModal && vdfPreview && (
              <pre className="mt-[4px] max-h-[180px] overflow-y-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px] font-mono-code text-[11px] text-[var(--profile-ink)] whitespace-pre-wrap break-all">
                {`// ${vdfPreview.appVdfName}\n${vdfPreview.appVdfContent}\n\n${vdfPreview.depotVdfs
                  .map(([name, body]) => `// ${name}\n${body}`)
                  .join("\n\n")}`}
              </pre>
            )}
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[6px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Validação sem upload (Preview)", "Dry-run validation (Preview)")}
              </h3>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                {t(
                  "Executa SteamPipe em modo Preview para gerar manifests e logs locais. Não envia conteúdo e não ativa nenhuma branch.",
                  "Runs SteamPipe in Preview mode to build local manifests and logs. Uploads nothing and updates no branches."
                )}
              </p>
            </div>
            <div>
              <ForgeButton onClick={onPreviewDryRunSteam}>
                {t("Validar e gerar prévia no SteamCMD", "Validate & preview in SteamCMD")}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        <ForgeCallout tone="accent">
          {t(
            "Mapeamentos são avaliados por depot. Confira exclusões de símbolos (.pdb) e arquivos temporários antes do upload.",
            "Mappings are evaluated per depot. Double-check symbol (.pdb) and temp exclusions before uploading."
          )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("steam")}>{t("Voltar", "Back")}</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("steam")}>
          {t("Salvar depots", "Save depots")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const SteamGuardView: React.FC<{
  profile: BuildProfile;
  secretsStatus: ProfileSecretsStatus;
  promptMessage: string | null;
  promptType: "code" | "mobile_confirm" | "password" | null;
  isRunning: boolean;
  onSubmitCode: (code: string) => void;
  onTriggerLoginTest: () => void;
  onCancelPipeline: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  secretsStatus,
  promptMessage,
  promptType,
  isRunning,
  onSubmitCode,
  onTriggerLoginTest,
  onCancelPipeline,
  onNavigate,
}) => {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [showManualFallback, setShowManualFallback] = useState(false);

  const isMobileApproval = isRunning && promptType === "mobile_confirm";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    onSubmitCode(code.trim());
    setCode("");
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   STEAM   /   AUTENTICAÇÃO",
          "WORKSPACE   /   STEAM   /   AUTHENTICATION"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={t("Confirme que é você.", "Confirm it's you.")}
        subtitle={t(
          "A execução aguarda sua autenticação Steam Guard. Nenhum progresso será perdido.",
          "Execution is waiting for your Steam Guard authentication. No build progress will be lost."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        <div className="flex items-center gap-[8px]">
          <ForgeStatusBadge tone="yellow">
            {isRunning
              ? t("AÇÃO NECESSÁRIA", "ACTION REQUIRED")
              : t("AUTENTICAÇÃO STEAM", "STEAM AUTHENTICATION")}
          </ForgeStatusBadge>
          <ForgeStatusBadge tone="neutral">
            Build #{profile.versionConfig.buildNumber} · {t("Conta", "Account")}{" "}
            {secretsStatus.steamUsernameMasked || "—"}
          </ForgeStatusBadge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          <ForgeCard className="flex flex-col gap-[14px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Steam Guard
            </h2>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {promptMessage ||
                t(
                  "Informe o código enviado por e-mail / Steam Mobile ou inicie o teste de sessão para autenticar este computador.",
                  "Enter the code sent via email / Steam Mobile or run a session test to authenticate this computer."
                )}
            </p>

            {isMobileApproval ? (
              <div className="flex flex-col gap-[12px]">
                <ForgeCallout tone="yellow">
                  {t(
                    "Aprove a solicitação de login no aplicativo Steam Mobile no seu celular. Assim que confirmar no celular, a pipeline continua automaticamente — não é necessário clicar em nada aqui.",
                    "Approve the sign-in request in the Steam Mobile app on your phone. Once approved on mobile, the pipeline continues automatically — no click needed here."
                  )}
                </ForgeCallout>

                <div className="flex flex-wrap items-center gap-[8px]">
                  <ForgeButton variant="primary" onClick={() => onNavigate("run")}>
                    {t("Acompanhar logs ao vivo →", "Watch live logs →")}
                  </ForgeButton>
                  <ForgeButton
                    onClick={() => setShowManualFallback((v) => !v)}
                  >
                    {showManualFallback
                      ? t("Ocultar entrada de código", "Hide code input")
                      : t("Digitar código manualmente", "Enter code manually")}
                  </ForgeButton>
                </div>

                {showManualFallback && (
                  <form onSubmit={handleSubmit} className="flex flex-col gap-[10px] pt-[4px]">
                    <ForgeFieldLabel
                      label={t("Código Steam Guard (opcional)", "Steam Guard code (optional)")}
                      hint={t(
                        "Use apenas se o SteamCMD solicitar um código de 5 dígitos em vez da aprovação no celular.",
                        "Use only if SteamCMD asks for a 5-character code instead of mobile approval."
                      )}
                    >
                      <ForgeTextField
                        type="text"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        placeholder="—   —   —   —   —"
                      />
                    </ForgeFieldLabel>
                    <div>
                      <ForgeButton type="submit" disabled={!code.trim()}>
                        {t("Enviar código para SteamCMD", "Send code to SteamCMD")}
                      </ForgeButton>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-[12px]">
                <ForgeFieldLabel label={t("Conta de build", "Build account")}>
                  <ForgeTextField
                    readOnly
                    value={
                      secretsStatus.steamUsernameMasked ||
                      t("Configure a conta na aba Steam", "Configure account on Steam tab")
                    }
                  />
                </ForgeFieldLabel>

                <ForgeFieldLabel
                  label={
                    promptType === "password"
                      ? t("Senha da conta Steam", "Steam account password")
                      : t("Código de autenticação", "Authentication code")
                  }
                  hint={t(
                    "O código é temporário, vai direto para o PTY seguro do SteamCMD e não é salvo.",
                    "This code is ephemeral, sent directly into SteamCMD's secure PTY, and never saved."
                  )}
                >
                  <ForgeTextField
                    type={promptType === "password" ? "password" : "text"}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="—   —   —   —   —"
                    autoFocus
                  />
                </ForgeFieldLabel>

                <div className="flex flex-wrap items-center gap-[8px]">
                  {isRunning ? (
                    <ForgeButton
                      type="submit"
                      variant="primary"
                      disabled={!code.trim()}
                    >
                      {t("Confirmar e continuar upload", "Confirm and resume upload")}
                    </ForgeButton>
                  ) : (
                    <ForgeButton variant="primary" onClick={onTriggerLoginTest}>
                      {t("Iniciar autenticação SteamCMD", "Start SteamCMD sign-in")}
                    </ForgeButton>
                  )}
                </div>
              </form>
            )}

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {isMobileApproval
                ? t("Aguardando retorno do SteamCMD…", "Waiting for SteamCMD response…")
                : t(
                    "Também pode ser necessário aprovar pelo aplicativo Steam Mobile antes de prosseguir.",
                    "You may also need to approve the request via Steam Mobile before proceeding."
                  )}
            </p>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Não precisa gerar outra build.", "No need to recompile.")}
            </h2>
            <ForgeKeyValue label={t("Build local", "Local build")} value={t("Preservada", "Preserved")} />
            <ForgeKeyValue label={t("Arquivo ZIP", "ZIP archive")} value={t("Preservado", "Preserved")} />
            <ForgeKeyValue
              label={t("Versão", "Version")}
              value={`#${profile.versionConfig.buildNumber} · ${t("Reservada", "Reserved")}`}
            />
            <ForgeKeyValue label={t("Etapa pendente", "Pending stage")} value="SteamPipe Upload" />
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] pt-[4px]">
              {t(
                "Código expirado? Digite o novo código e confirme enquanto o processo aguarda.",
                "Code expired? Enter the new code and submit while the process is waiting."
              )}
            </p>
          </ForgeCard>
        </div>

        <ForgeCallout tone="accent">
          {t(
            "A sessão autenticada permanece apenas no SteamCMD deste computador. Não compartilhe config.vdf, senhas ou tokens do Steam Guard.",
            "The authenticated session remains strictly in SteamCMD on this PC. Never share config.vdf, passwords, or Steam Guard tokens."
          )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        {isRunning && (
          <ForgeButton onClick={onCancelPipeline}>
            {t("Cancelar execução", "Cancel execution")}
          </ForgeButton>
        )}
        <ForgeButton variant="primary" onClick={() => onNavigate("steam")}>
          {t("Voltar à configuração Steam", "Back to Steam settings")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

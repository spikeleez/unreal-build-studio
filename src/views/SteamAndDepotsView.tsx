import React, { useState } from "react";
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
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Da sua máquina para a Steam."
        subtitle="Configure o SDK, a conta de build e o destino da distribuição."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          {/* Card 1: SDK e autenticação */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                SDK e autenticação
              </h2>
              <ForgeSwitch
                checked={sc.enabledInPipeline}
                onChange={(v) => patchSc({ enabledInPipeline: v })}
                onText="Na pipeline"
                offText="Opcional"
              />
            </div>

            <ForgeFieldLabel
              label="Diretório do SDK Steamworks"
              hint="Aponte para a pasta raiz do SDK (usa tools\\ContentBuilder\\builder\\steamcmd.exe)."
            >
              <ForgeTextField
                value={sc.steamSdkPathOverride}
                onChange={(e) => patchSc({ steamSdkPathOverride: e.target.value })}
                placeholder={defaultSdkPath || "C:\\SDKs\\Steamworks"}
                actionLabel="Procurar…"
                onAction={onPickSdkDir}
              />
            </ForgeFieldLabel>

            <div className="flex flex-wrap items-center gap-[10px]">
              <ForgeStatusBadge tone={sdkInfo?.valid ? "green" : "red"}>
                {sdkInfo?.valid
                  ? `Estrutura válida · SDK ${sdkInfo.sdkVersion}`
                  : effectiveSdk
                  ? "steamcmd.exe não encontrado"
                  : "SDK não configurado"}
              </ForgeStatusBadge>
              <ForgeButton size="sm" onClick={onReinspectSdk}>
                Validar instalação
              </ForgeButton>
            </div>

            <div className="grid grid-cols-2 gap-[10px]">
              <ForgeFieldLabel label="Conta de build (DPAPI local)">
                <ForgeTextField
                  value={userInput}
                  onChange={(e) => setUserInput(e.target.value)}
                  placeholder={
                    secretsStatus.hasSteamUsername
                      ? secretsStatus.steamUsernameMasked
                      : "usuário Steamworks"
                  }
                />
              </ForgeFieldLabel>

              <ForgeFieldLabel label="Senha (DPAPI local)">
                <ForgeTextField
                  type="password"
                  value={passInput}
                  onChange={(e) => setPassInput(e.target.value)}
                  placeholder={
                    secretsStatus.hasSteamPassword ? "•••••••• (salva)" : "opcional se cacheado"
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
                  Salvar credenciais no cofre
                </ForgeButton>
              )}

              <ForgeButton
                disabled={!sdkInfo?.valid || isRunning}
                onClick={() => onNavigate("steam_guard")}
              >
                Autenticar / Steam Guard
              </ForgeButton>

              <ForgeStatusBadge
                tone={
                  sdkInfo?.hasCachedSession || secretsStatus.hasSteamUsername
                    ? "green"
                    : "neutral"
                }
              >
                {sdkInfo?.hasCachedSession
                  ? `Sessão cacheada (${sdkInfo.cachedAccounts[0] || "OK"})`
                  : secretsStatus.hasSteamUsername
                  ? "Credenciais salvas no DPAPI"
                  : "Sem sessão cacheada"}
              </ForgeStatusBadge>
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              Credenciais são criptografadas com Windows DPAPI e nunca são incluídas em JSONs exportados nem nos logs.
            </p>
          </ForgeCard>

          {/* Card 2: Destino da distribuição */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Destino da distribuição
            </h2>

            <ForgeFieldLabel label="Steam AppID">
              <ForgeTextField
                value={sc.appId}
                onChange={(e) => patchSc({ appId: e.target.value })}
                placeholder="Ex: 480000"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Após o upload">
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
                <option value="activate">Ativar na branch beta selecionada</option>
                <option value="none">Apenas subir build (não ativar branch)</option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {branchEnabled && (
              <ForgeFieldLabel label="Branch Steam (não é a branch GitHub)">
                <ForgeTextField
                  value={sc.setLiveBranch}
                  onChange={(e) => patchSc({ setLiveBranch: e.target.value })}
                  placeholder="Ex: qa-internal, development, playtest"
                />
              </ForgeFieldLabel>
            )}

            <div className="flex flex-col gap-[8px] pt-[2px]">
              <ForgeCheckbox
                checked={sc.previewOnly}
                onChange={(v) => patchSc({ previewOnly: v })}
                label="Modo Preview (-preview): gerar manifests sem enviar para a Steam"
              />
              <ForgeCheckbox
                checked={sc.removeSteamAppIdTxt}
                onChange={(v) => patchSc({ removeSteamAppIdTxt: v })}
                label="Remover steam_appid.txt do pacote antes do upload"
              />
              <ForgeCheckbox
                checked={sc.verbose}
                onChange={(v) => patchSc({ verbose: v })}
                label="Logs detalhados do SteamPipe (-verbose)"
              />
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              A branch default nunca é ativada automaticamente sem configuração explícita no Steamworks Partner.
            </p>
          </ForgeCard>

          {/* Card 3: Qual build enviar? */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Qual build enviar?
            </h2>

            <ForgeFieldLabel
              label="Artefato"
              hint="Para upload independente: selecione uma pasta de build pronta."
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
                <option value="pipeline">Saída desta pipeline</option>
                <option value="existing">Pasta existente no computador</option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {existingUploadDir && (
              <ForgeTextField
                value={existingUploadDir}
                readOnly
                actionLabel="Limpar"
                onAction={() => onChangeExistingUploadDir(null)}
              />
            )}

            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeButton onClick={onPickExistingArtifactDir}>
                Selecionar artefato existente
              </ForgeButton>
              <ForgeButton
                disabled={!sdkInfo?.valid}
                onClick={onOpenReviewUpload}
              >
                Revisar somente upload →
              </ForgeButton>
            </div>
          </ForgeCard>

          {/* Card 4: Conteúdo e intermediários SteamPipe */}
          <ForgeCard className="flex flex-col gap-[12px] justify-between">
            <div className="flex flex-col gap-[10px]">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Conteúdo e intermediários SteamPipe
              </h2>

              <ForgeKeyValue
                label="Depots configurados"
                value={`${sc.depots.filter((d) => d.enabled).length} ativo(s) / ${
                  sc.depots.length
                } total`}
              />
              <ForgeKeyValue
                label="ContentRoot"
                value={sc.contentRoot || "Saída automática do perfil"}
              />
              <ForgeKeyValue
                label="BuildOutput"
                value={sc.buildOutputPath || "ContentBuilder\\output (SDK)"}
              />
            </div>

            <div>
              <ForgeButton onClick={() => onNavigate("depots")}>
                Configurar depots e arquivos ({sc.depots.length})
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        <ForgeCallout tone="yellow">
          Upload não lança o jogo na loja. A branch default deve ser ativada manualmente no Steamworks Partner, com as confirmações exigidas pela Valve.
        </ForgeCallout>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("output")}>Voltar</ForgeButton>
        <ForgeButton disabled={!sdkInfo?.valid || isRunning} onClick={onTestSteamLogin}>
          Testar login Steam
        </ForgeButton>
        <ForgeButton variant="primary" onClick={onOpenReviewFull}>
          Revisar pipeline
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
        breadcrumb="WORKSPACE   /   STEAM   /   DEPOTS E ARQUIVOS"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Cada arquivo no lugar certo."
        subtitle="Mapeie o conteúdo da distribuição para os depots do seu app."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-[12px] items-start">
          {/* Left card: Depots list */}
          <ForgeCard className="flex flex-col gap-[10px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Depots do app {sc.appId || "—"}
            </h2>

            <div className="flex flex-col gap-[6px]">
              {sc.depots.map((d, idx) => {
                const isSel = idx === safeIdx;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDepotIdx(idx)}
                    className={`w-full rounded-[7px] px-[10px] py-[8px] flex items-center justify-between gap-[8px] text-left cursor-pointer transition-colors ${
                      isSel
                        ? "bg-[var(--profile-tint)] text-[var(--profile-ink)] font-semibold"
                        : "hover:bg-[var(--fill-tertiary)] text-[var(--label-secondary)]"
                    }`}
                  >
                    <span className="text-[12px] truncate">
                      {d.depotId || "Sem ID"} · {d.label}
                    </span>
                    {!d.enabled && (
                      <span className="text-[10px] opacity-70">Inativo</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-[8px] pt-[2px]">
              <ForgeButton size="sm" onClick={handleAddDepot}>
                Adicionar depot
              </ForgeButton>
              {sc.depots.length > 1 && (
                <ForgeButton size="sm" onClick={handleRemoveDepot}>
                  Remover
                </ForgeButton>
              )}
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              Os IDs precisam existir no Steamworks e pertencer ao app.
            </p>
          </ForgeCard>

          {/* Right card: Selected depot rules */}
          {activeDepot && (
            <ForgeCard className="flex flex-col gap-[12px]">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                  {activeDepot.label || "Depot"} · {activeDepot.depotId || "Novo"}
                </h2>
                <ForgeSwitch
                  checked={activeDepot.enabled}
                  onChange={(v) => updateDepot({ enabled: v })}
                />
              </div>

              <div className="grid grid-cols-3 gap-[10px]">
                <ForgeFieldLabel label="Nome / descrição">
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

                <ForgeFieldLabel label="Origem / Plataforma">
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
                    <option value="custom">ContentRoot customizado</option>
                  </ForgeSelect>
                </ForgeFieldLabel>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-[10px]">
                <ForgeFieldLabel
                  label="ContentRoot deste depot (opcional)"
                  hint="Deixe vazio para usar o diretório automático da build."
                >
                  <ForgeTextField
                    value={activeDepot.contentRootOverride}
                    onChange={(e) =>
                      updateDepot({ contentRootOverride: e.target.value })
                    }
                    placeholder={previewOutDir || "Automático"}
                  />
                </ForgeFieldLabel>

                <ForgeFieldLabel label="InstallScript (opcional)">
                  <ForgeTextField
                    value={activeDepot.installScript}
                    onChange={(e) => updateDepot({ installScript: e.target.value })}
                    placeholder="Ex: _CommonRedist\\installscript.vdf"
                  />
                </ForgeFieldLabel>
              </div>
            </ForgeCard>
          )}
        </div>

        {/* FileMapping & Exclusions Table */}
        {activeDepot && (
          <ForgeCard className="px-[16px] py-[10px] flex flex-col gap-[8px]">
            <div className="grid grid-cols-[1fr_1fr_100px_110px_80px] gap-[12px] py-[8px] border-b border-[var(--divider)] text-[10px] text-[var(--label-secondary)] uppercase">
              <span>LOCALPATH</span>
              <span>DEPOTPATH</span>
              <span>RECURSIVO</span>
              <span>REGRA</span>
              <span />
            </div>

            <div className="divide-y divide-[var(--divider)]">
              {activeDepot.fileMappings.map((fm, idx) => (
                <div
                  key={`inc-${idx}`}
                  className="grid grid-cols-[1fr_1fr_100px_110px_80px] gap-[12px] items-center py-[10px] text-[12px]"
                >
                  <span className="font-mono-code text-[var(--label-primary)] truncate">
                    {fm.localPath}
                  </span>
                  <span className="font-mono-code text-[var(--label-primary)] truncate">
                    {fm.depotPath}
                  </span>
                  <span className="text-[var(--label-primary)]">
                    {fm.recursive ? "Sim" : "Não"}
                  </span>
                  <span className="text-[var(--profile-ink)]">Incluir</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateDepot({
                        fileMappings: activeDepot.fileMappings.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-[11px] text-[var(--red)] hover:underline cursor-pointer text-right"
                  >
                    Remover
                  </button>
                </div>
              ))}

              {activeDepot.fileExclusions.map((ex, idx) => (
                <div
                  key={`exc-${idx}`}
                  className="grid grid-cols-[1fr_1fr_100px_110px_80px] gap-[12px] items-center py-[10px] text-[12px]"
                >
                  <span className="font-mono-code text-[var(--label-primary)] truncate">
                    {ex}
                  </span>
                  <span className="text-[var(--label-secondary)]">—</span>
                  <span className="text-[var(--label-primary)]">Sim</span>
                  <span className="text-[var(--yellow)]">Excluir</span>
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
                    Remover
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-[8px] pt-[6px] border-t border-[var(--divider)]">
              <ForgeTextField
                value={newLocalPath}
                onChange={(e) => setNewLocalPath(e.target.value)}
                placeholder="LocalPath (ex: * ou Engine\\*)"
              />
              <ForgeTextField
                value={newDepotPath}
                onChange={(e) => setNewDepotPath(e.target.value)}
                placeholder="DepotPath (ex: .)"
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
                  + Regra FileMapping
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
                  + Exclusão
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
                Prévia dos VDFs gerados
              </h3>
              <ForgeButton
                size="sm"
                onClick={() => setShowVdfModal((v) => !v)}
              >
                {showVdfModal ? "Ocultar VDF" : "Inspecionar VDF"}
              </ForgeButton>
            </div>
            <ForgeKeyValue
              label="App Build VDF"
              value={vdfPreview?.appVdfName || `app_${sc.appId || "APPID"}.vdf`}
            />
            <ForgeKeyValue
              label="Depot VDFs"
              value={
                vdfPreview?.depotVdfs.map(([n]) => n).join(", ") || "Nenhum"
              }
            />
            {showVdfModal && vdfPreview && (
              <pre className="mt-[4px] max-h-[180px] overflow-y-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px] font-mono-code text-[11px] text-[var(--profile-ink)] whitespace-pre-wrap">
                {`// ${vdfPreview.appVdfName}\n${vdfPreview.appVdfContent}\n\n${vdfPreview.depotVdfs
                  .map(([name, body]) => `// ${name}\n${body}`)
                  .join("\n\n")}`}
              </pre>
            )}
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[6px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Validação sem upload (Preview)
              </h3>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                Executa SteamPipe em modo Preview para gerar manifests e logs locais. Não envia conteúdo e não ativa nenhuma branch.
              </p>
            </div>
            <div>
              <ForgeButton onClick={onPreviewDryRunSteam}>
                Validar e gerar prévia no SteamCMD
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        <ForgeCallout tone="accent">
          Mapeamentos são avaliados por depot. Confira exclusões de símbolos (.pdb) e arquivos temporários antes do upload.
        </ForgeCallout>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("steam")}>Voltar</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("steam")}>
          Salvar depots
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
        breadcrumb="WORKSPACE   /   STEAM   /   AUTENTICAÇÃO"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Confirme que é você."
        subtitle="A execução aguarda sua autenticação Steam Guard. Nenhum progresso será perdido."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        <div className="flex items-center gap-[8px]">
          <ForgeStatusBadge tone="yellow">
            {isRunning ? "AÇÃO NECESSÁRIA" : "AUTENTICAÇÃO STEAM"}
          </ForgeStatusBadge>
          <ForgeStatusBadge tone="neutral">
            Build #{profile.versionConfig.buildNumber} · Conta{" "}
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
                "Informe o código enviado por e-mail / Steam Mobile ou inicie o teste de sessão para autenticar este computador."}
            </p>

            {isMobileApproval ? (
              <div className="flex flex-col gap-[12px]">
                <ForgeCallout tone="yellow">
                  Aprove a solicitação de login no aplicativo Steam Mobile no seu celular. Assim que confirmar no celular, a pipeline continua automaticamente — não é necessário clicar em nada aqui.
                </ForgeCallout>

                <div className="flex flex-wrap items-center gap-[8px]">
                  <ForgeButton variant="primary" onClick={() => onNavigate("run")}>
                    Acompanhar logs ao vivo →
                  </ForgeButton>
                  <ForgeButton
                    onClick={() => setShowManualFallback((v) => !v)}
                  >
                    {showManualFallback
                      ? "Ocultar entrada de código"
                      : "Digitar código manualmente"}
                  </ForgeButton>
                </div>

                {showManualFallback && (
                  <form onSubmit={handleSubmit} className="flex flex-col gap-[10px] pt-[4px]">
                    <ForgeFieldLabel
                      label="Código Steam Guard (opcional)"
                      hint="Use apenas se o SteamCMD solicitar um código de 5 dígitos em vez da aprovação no celular."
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
                        Enviar código para SteamCMD
                      </ForgeButton>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-[12px]">
                <ForgeFieldLabel label="Conta de build">
                  <ForgeTextField
                    readOnly
                    value={secretsStatus.steamUsernameMasked || "Configure a conta na aba Steam"}
                  />
                </ForgeFieldLabel>

                <ForgeFieldLabel
                  label={
                    promptType === "password"
                      ? "Senha da conta Steam"
                      : "Código de autenticação"
                  }
                  hint="O código é temporário, vai direto para o PTY seguro do SteamCMD e não é salvo."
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
                      Confirmar e continuar upload
                    </ForgeButton>
                  ) : (
                    <ForgeButton variant="primary" onClick={onTriggerLoginTest}>
                      Iniciar autenticação SteamCMD
                    </ForgeButton>
                  )}
                </div>
              </form>
            )}

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {isMobileApproval
                ? "Aguardando retorno do SteamCMD…"
                : "Também pode ser necessário aprovar pelo aplicativo Steam Mobile antes de prosseguir."}
            </p>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Não precisa gerar outra build.
            </h2>
            <ForgeKeyValue label="Build local" value="Preservada" />
            <ForgeKeyValue label="Arquivo ZIP" value="Preservado" />
            <ForgeKeyValue
              label="Versão"
              value={`#${profile.versionConfig.buildNumber} · Reservada`}
            />
            <ForgeKeyValue label="Etapa pendente" value="Upload SteamPipe" />
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] pt-[4px]">
              Código expirado? Digite o novo código e confirme enquanto o processo aguarda.
            </p>
          </ForgeCard>
        </div>

        <ForgeCallout tone="accent">
          A sessão autenticada permanece apenas no SteamCMD deste computador. Não compartilhe config.vdf, senhas ou tokens do Steam Guard.
        </ForgeCallout>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        {isRunning && (
          <ForgeButton onClick={onCancelPipeline}>Cancelar execução</ForgeButton>
        )}
        <ForgeButton variant="primary" onClick={() => onNavigate("steam")}>
          Voltar à configuração Steam
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

import React, { useEffect, useState } from "react";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  BuildProfile,
  CloseBehavior,
  EngineInstallation,
  GlobalSecretsStatus,
  GlobalSettings,
  IdeInstallation,
  ThemeMode,
  UpdateChannel,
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
import { TrayRadioOption } from "../components/TrayUI";
import { api, type AppUpdateStatus } from "../api/tauri";

export type SettingsTab =
  | "env"
  | "integrations"
  | "security"
  | "prefs"
  | "tray"
  | "updates";

export const SettingsView: React.FC<{
  settings: GlobalSettings;
  profile: BuildProfile;
  engines: EngineInstallation[];
  ides: IdeInstallation[];
  globalSecretsStatus: GlobalSecretsStatus;
  updateStatus: AppUpdateStatus | null;
  rescanning: boolean;
  onChangeSettings: (s: GlobalSettings) => void;
  onSaveSettingsNow: (s: GlobalSettings) => void;
  onChangeTheme: (t: ThemeMode) => void;
  onRescanEnvironment: () => void;
  onSaveGithubPat: (pat: string) => void;
  onNavigate: (s: ScreenId) => void;
  requestedTab?: SettingsTab | null;
}> = ({
  settings,
  profile,
  engines,
  ides,
  globalSecretsStatus,
  updateStatus,
  rescanning,
  onChangeSettings,
  onSaveSettingsNow,
  onChangeTheme,
  onRescanEnvironment,
  onSaveGithubPat,
  onNavigate,
  requestedTab,
}) => {
  const [tab, setTab] = useState<SettingsTab>(requestedTab || "env");

  useEffect(() => {
    if (requestedTab) {
      setTab(requestedTab);
    }
  }, [requestedTab]);
  const [patInput, setPatInput] = useState("");
  const [customIdeName, setCustomIdeName] = useState("");
  const [customIdeExe, setCustomIdeExe] = useState("");
  const [customIdeArgs, setCustomIdeArgs] = useState("\"{uproject}\"");
  const [updaterState, setUpdaterState] = useState<{
    checking: boolean;
    downloading: boolean;
    percent: number;
    message: string | null;
    availableVersion: string | null;
    notes: string | null;
  }>({
    checking: false,
    downloading: false,
    percent: 0,
    message: null,
    availableVersion: null,
    notes: null,
  });

  const patchSettings = (partial: Partial<GlobalSettings>) => {
    onChangeSettings({ ...settings, ...partial });
  };

  const handleAddManualEngine = async () => {
    const dir = await api.pickFolder("Selecionar pasta raiz da Unreal Engine (contendo Engine/)");
    if (!dir) return;
    if (!settings.customEngines.includes(dir)) {
      const next = {
        ...settings,
        customEngines: [...settings.customEngines, dir],
      };
      onChangeSettings(next);
      onSaveSettingsNow(next);
    }
  };

  const handleBrowseDefaultSdk = async () => {
    const dir = await api.pickFolder("Selecionar pasta raiz do Steamworks SDK");
    if (dir) patchSettings({ defaultSteamSdkPath: dir });
  };

  const handleBrowseDefaultBuilds = async () => {
    const dir = await api.pickFolder("Selecionar pasta padrão para saída de builds");
    if (dir) patchSettings({ defaultBuildsRoot: dir });
  };

  const handleBrowseDefaultWorktrees = async () => {
    const dir = await api.pickFolder("Selecionar pasta padrão para Git Worktrees");
    if (dir) patchSettings({ defaultWorktreeRoot: dir });
  };

  const handleBrowseCustomIdeExe = async () => {
    const file = await api.pickFile("Selecionar executável da IDE", [
      { name: "Executável Windows", extensions: ["exe"] },
    ]);
    if (file) setCustomIdeExe(file);
  };

  const handleAddCustomIde = () => {
    if (!customIdeName.trim() || !customIdeExe.trim()) return;
    const item: IdeInstallation = {
      id: `custom-${Date.now()}`,
      name: customIdeName.trim(),
      kind: "custom",
      executablePath: customIdeExe.trim(),
      argsTemplate: customIdeArgs.trim() || "\"{uproject}\"",
      detected: false,
    };
    const next = {
      ...settings,
      customIdes: [...settings.customIdes, item],
    };
    onChangeSettings(next);
    onSaveSettingsNow(next);
    setCustomIdeName("");
    setCustomIdeExe("");
  };

  const handleCheckUpdates = async () => {
    setUpdaterState({
      checking: true,
      downloading: false,
      percent: 0,
      message: "Verificando releases no GitHub…",
      availableVersion: null,
      notes: null,
    });

    if (!updateStatus?.updaterConfigured) {
      // Check GitHub Releases API in read-only mode to show if release exists
      try {
        const res = await fetch(
          "https://api.github.com/repos/spikeleez/unreal-build-studio/releases/latest",
          { headers: { Accept: "application/vnd.github+json" } }
        );
        if (res.ok) {
          const data = (await res.json()) as { tag_name?: string; body?: string };
          setUpdaterState({
            checking: false,
            downloading: false,
            percent: 0,
            availableVersion: data.tag_name || null,
            notes: data.body || null,
            message:
              data.tag_name
                ? `Última release publicada no GitHub: ${data.tag_name}. Configure TAURI_SIGNING_PRIVATE_KEY e pubkey no tauri.conf.json para habilitar instalação automática assinada.`
                : "Conectado ao repositório de releases. Nenhuma release assinada encontrada ainda.",
          });
        } else {
          setUpdaterState({
            checking: false,
            downloading: false,
            percent: 0,
            availableVersion: null,
            notes: null,
            message:
              "Pipeline de releases pronta em .github/workflows/release.yml. Publique uma tag v* após gerar sua chave em `tauri signer generate` para habilitar auto-update.",
          });
        }
      } catch (e) {
        setUpdaterState({
          checking: false,
          downloading: false,
          percent: 0,
          availableVersion: null,
          notes: null,
          message: `Não foi possível consultar o GitHub agora: ${String(e)}`,
        });
      }
      return;
    }

    try {
      const update = await check({ timeout: 10000 });
      if (!update) {
        setUpdaterState({
          checking: false,
          downloading: false,
          percent: 0,
          availableVersion: null,
          notes: null,
          message: `Você já está na versão mais recente (v${updateStatus.currentVersion}).`,
        });
        return;
      }

      setUpdaterState({
        checking: false,
        downloading: true,
        percent: 0,
        availableVersion: update.version,
        notes: update.body ?? null,
        message: `Nova versão ${update.version} encontrada! Baixando instalador NSIS…`,
      });

      let downloaded = 0;
      let total = 0;
      await update.downloadAndInstall((evt) => {
        if (evt.event === "Started") {
          total = evt.data.contentLength ?? 0;
        } else if (evt.event === "Progress") {
          downloaded += evt.data.chunkLength;
          const pct = total > 0 ? Math.round((downloaded / total) * 100) : 50;
          setUpdaterState((prev) => ({ ...prev, percent: pct }));
        } else if (evt.event === "Finished") {
          setUpdaterState((prev) => ({
            ...prev,
            percent: 100,
            downloading: false,
            message: "Download concluído. Reiniciando para aplicar atualização…",
          }));
        }
      });

      await relaunch();
    } catch (e) {
      setUpdaterState({
        checking: false,
        downloading: false,
        percent: 0,
        availableVersion: null,
        notes: null,
        message: `Erro verificando atualizações: ${String(e)}`,
      });
    }
  };

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: "env", label: "Ambiente e IDEs" },
    { id: "integrations", label: "Integrações" },
    { id: "security", label: "Segurança" },
    { id: "prefs", label: "Preferências" },
    { id: "tray", label: "Bandeja do Windows" },
    { id: "updates", label: "Atualizações e Diagnóstico" },
  ];

  const themeMode: ThemeMode = settings.theme === "light" ? "light" : "dark";

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   CONFIGURAÇÕES"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title={
          tab === "tray" ? "Bandeja do Windows" : "Seu ambiente, do seu jeito."
        }
        subtitle={
          tab === "tray"
            ? "Controle o app em segundo plano, sem interromper seu fluxo."
            : "Preferências globais deste computador que não alteram os perfis de build."
        }
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-[8px]">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-[5px] px-[9px] py-[4px] text-[10px] leading-[13px] cursor-pointer transition-colors ${
                  active
                    ? "bg-[var(--profile-tint)] text-[var(--profile-ink)] font-semibold"
                    : "bg-[var(--window-background)] border border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Theme Switcher Card (always accessible at top of Settings matching Figma) */}
        <ForgeCard className="flex flex-wrap items-center justify-between gap-[16px]">
          <div className="flex flex-col gap-[4px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Aparência
            </h2>
            <p className="text-[13px] text-[var(--label-secondary)]">
              Claro ou escuro, em todos os seus projetos.
            </p>
            <p className="text-[11px] text-[var(--label-secondary)]">
              Preferência deste computador · Não altera perfis ou builds.
            </p>
          </div>

          <div className="h-[36px] w-[260px] rounded-[18px] bg-[var(--segmented-bg)] p-[4px] flex items-center gap-[4px]">
            <button
              type="button"
              onClick={() => onChangeTheme("light")}
              className={`flex-1 h-full rounded-[14px] text-[12px] cursor-pointer transition-all ${
                themeMode === "light"
                  ? "bg-[var(--segmented-active-bg)] text-[var(--label-primary)] font-semibold shadow-sm"
                  : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
              }`}
            >
              Claro
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme("dark")}
              className={`flex-1 h-full rounded-[14px] text-[12px] cursor-pointer transition-all ${
                themeMode === "dark"
                  ? "bg-[var(--segmented-active-bg)] text-[var(--label-primary)] font-semibold shadow-sm"
                  : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
              }`}
            >
              Escuro
            </button>
          </div>
        </ForgeCard>

        {tab === "env" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
            <ForgeCard className="flex flex-col gap-[12px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Engines Unreal disponíveis ({engines.length})
              </h3>
              <div className="flex flex-col gap-[8px] max-h-[180px] overflow-y-auto">
                {engines.map((e) => (
                  <ForgeKeyValue
                    key={e.installDir}
                    label={`UE ${e.version}${e.source === "custom" ? " (Manual)" : ""}`}
                    value={e.installDir}
                  />
                ))}
                {engines.length === 0 && (
                  <p className="text-[12px] text-[var(--label-secondary)]">
                    Nenhuma Unreal Engine detectada automaticamente.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-[8px]">
                <ForgeButton disabled={rescanning} onClick={onRescanEnvironment}>
                  {rescanning ? "Detectando…" : "Detectar instalações"}
                </ForgeButton>
                <ForgeButton onClick={() => void handleAddManualEngine()}>
                  Adicionar manualmente
                </ForgeButton>
              </div>
              <p className="text-[12px] text-[var(--label-secondary)]">
                Lê Registro do Windows, Epic Launcher e pastas manuais (Build.version).
              </p>
            </ForgeCard>

            <ForgeCard className="flex flex-col gap-[12px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                IDEs e atalhos ({ides.length})
              </h3>
              <div className="flex flex-col gap-[8px]">
                {ides.map((ide) => (
                  <ForgeKeyValue
                    key={ide.id}
                    label={ide.name}
                    value={ide.detected ? "Detectada" : "Personalizada"}
                  />
                ))}
              </div>

              <div className="border-t border-[var(--divider)] pt-[10px] flex flex-col gap-[8px]">
                <span className="text-[11px] font-semibold text-[var(--label-secondary)]">
                  Cadastrar executável personalizado
                </span>
                <div className="grid grid-cols-2 gap-[8px]">
                  <ForgeTextField
                    value={customIdeName}
                    onChange={(e) => setCustomIdeName(e.target.value)}
                    placeholder="Nome (ex: Neovim / Custom IDE)"
                  />
                  <ForgeTextField
                    value={customIdeArgs}
                    onChange={(e) => setCustomIdeArgs(e.target.value)}
                    placeholder='Args: "{uproject}"'
                  />
                </div>
                <ForgeTextField
                  value={customIdeExe}
                  onChange={(e) => setCustomIdeExe(e.target.value)}
                  placeholder="Caminho do executável .exe"
                  actionLabel="Procurar…"
                  onAction={() => void handleBrowseCustomIdeExe()}
                />
                <div>
                  <ForgeButton
                    size="sm"
                    disabled={!customIdeName.trim() || !customIdeExe.trim()}
                    onClick={handleAddCustomIde}
                  >
                    Adicionar IDE
                  </ForgeButton>
                </div>
              </div>
            </ForgeCard>
          </div>
        )}

        {tab === "integrations" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
            <ForgeCard className="flex flex-col gap-[12px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Caminhos padrão e Steam SDK
              </h3>

              <ForgeFieldLabel label="Steamworks SDK padrão">
                <ForgeTextField
                  value={settings.defaultSteamSdkPath}
                  onChange={(e) =>
                    patchSettings({ defaultSteamSdkPath: e.target.value })
                  }
                  placeholder="C:\SDKs\Steam SDK"
                  actionLabel="Procurar…"
                  onAction={() => void handleBrowseDefaultSdk()}
                />
              </ForgeFieldLabel>

              <ForgeFieldLabel label="Diretório raiz padrão de builds">
                <ForgeTextField
                  value={settings.defaultBuildsRoot}
                  onChange={(e) =>
                    patchSettings({ defaultBuildsRoot: e.target.value })
                  }
                  actionLabel="Procurar…"
                  onAction={() => void handleBrowseDefaultBuilds()}
                />
              </ForgeFieldLabel>

              <ForgeFieldLabel label="Diretório raiz de Git Worktrees">
                <ForgeTextField
                  value={settings.defaultWorktreeRoot}
                  onChange={(e) =>
                    patchSettings({ defaultWorktreeRoot: e.target.value })
                  }
                  actionLabel="Procurar…"
                  onAction={() => void handleBrowseDefaultWorktrees()}
                />
              </ForgeFieldLabel>
            </ForgeCard>

            <ForgeCard className="flex flex-col gap-[12px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                  GitHub Personal Access Token (PAT)
                </h3>
                <ForgeStatusBadge
                  tone={globalSecretsStatus.hasGithubPat ? "green" : "neutral"}
                >
                  {globalSecretsStatus.hasGithubPat ? "Configurado no DPAPI" : "Opcional"}
                </ForgeStatusBadge>
              </div>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                Usado para repositórios privados no Git fetch / GitHub API. Armazenado criptografado no cofre DPAPI do usuário Windows.
              </p>
              <ForgeFieldLabel label="Inserir ou atualizar Token PAT">
                <ForgeTextField
                  type="password"
                  value={patInput}
                  onChange={(e) => setPatInput(e.target.value)}
                  placeholder="ghp_... ou github_pat_..."
                  actionLabel="Salvar token"
                  actionDisabled={!patInput.trim()}
                  onAction={() => {
                    onSaveGithubPat(patInput.trim());
                    setPatInput("");
                  }}
                />
              </ForgeFieldLabel>
              {globalSecretsStatus.hasGithubPat && (
                <div>
                  <ForgeButton size="sm" onClick={() => onSaveGithubPat("")}>
                    Remover token salvo
                  </ForgeButton>
                </div>
              )}
            </ForgeCard>
          </div>
        )}

        {tab === "security" && (
          <ForgeCard className="flex flex-col gap-[12px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Segurança e persistência local
            </h3>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              Tokens GitHub, senhas Steamworks e chaves Pak ficam isolados no cofre criptografado pelo DPAPI do Windows (`CryptProtectData`) atrelado exclusivamente ao usuário atual do computador.
            </p>
            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeStatusBadge tone="green">
                ✓ DPAPI Windows ativo
              </ForgeStatusBadge>
              <ForgeStatusBadge tone="green">
                ✓ Exportação JSON livre de segredos
              </ForgeStatusBadge>
              <ForgeStatusBadge tone="green">
                ✓ Logs sanitizados antes de gravar
              </ForgeStatusBadge>
            </div>
            <div>
              <ForgeButton onClick={() => onNavigate("steam")}>
                Gerenciar credenciais do perfil ativo
              </ForgeButton>
            </div>
          </ForgeCard>
        )}

        {tab === "prefs" && (
          <ForgeCard className="flex flex-col gap-[14px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Preferências do aplicativo
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-[12px]">
              <ForgeFieldLabel label="Nome do responsável padrão (Histórico)">
                <ForgeTextField
                  value={settings.authorDisplayName}
                  onChange={(e) =>
                    patchSettings({ authorDisplayName: e.target.value })
                  }
                />
              </ForgeFieldLabel>

              <ForgeFieldLabel label="Limite máximo de entradas no histórico">
                <ForgeTextField
                  type="number"
                  min={20}
                  max={2000}
                  value={settings.maxHistoryEntries}
                  onChange={(e) =>
                    patchSettings({
                      maxHistoryEntries: Math.max(20, Number(e.target.value) || 200),
                    })
                  }
                />
              </ForgeFieldLabel>
            </div>

            <div className="flex flex-col gap-[10px]">
              <ForgeCheckbox
                checked={settings.autoScrollLogs}
                onChange={(v) => patchSettings({ autoScrollLogs: v })}
                label="Rolagem automática no console de logs ao vivo"
              />
              <ForgeCheckbox
                checked={settings.compactLogs}
                onChange={(v) => patchSettings({ compactLogs: v })}
                label="Modo compacto de logs"
              />
              <ForgeCheckbox
                checked={settings.confirmBeforeExitWhileRunning !== false}
                onChange={(v) =>
                  patchSettings({ confirmBeforeExitWhileRunning: v })
                }
                label="Confirmar antes de fechar a janela durante execução ativa"
              />
              <ForgeCheckbox
                checked={settings.notifyOnComplete !== false}
                onChange={(v) => patchSettings({ notifyOnComplete: v })}
                label="Notificar quando uma pipeline concluir"
              />
            </div>
          </ForgeCard>
        )}

        {tab === "tray" && (
          <div className="flex flex-col gap-[16px]">
            <div className="bg-[var(--profile-tint)] rounded-[12px] px-[24px] py-[16px] flex flex-wrap items-center justify-between gap-[12px]">
              <span className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)]">
                Segundo plano, sob seu controle
              </span>
              <span className="text-[12px] leading-[15px] font-medium text-[var(--profile-ink)]">
                Preferência global · este computador
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
              {/* Left Column */}
              <div className="flex flex-col gap-[16px]">
                <ForgeCard className="flex flex-col gap-[16px] !p-[24px]">
                  <h3 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                    Ao fechar a janela
                  </h3>
                  <p className="text-[13px] leading-[16px] text-[var(--label-secondary)] m-0">
                    Escolha o que acontece ao clicar no ×.
                  </p>

                  <div className="flex flex-col gap-[14px]">
                    <TrayRadioOption
                      selected={(settings.closeBehavior || "ask") === "ask"}
                      label="Perguntar sempre"
                      description="Mostra as opções de fechamento a cada vez."
                      onSelect={() => {
                        const next = {
                          ...settings,
                          closeBehavior: "ask" as CloseBehavior,
                        };
                        onChangeSettings(next);
                        onSaveSettingsNow(next);
                      }}
                    />

                    <TrayRadioOption
                      selected={settings.closeBehavior === "tray"}
                      label="Minimizar para a bandeja"
                      description="Mantém o app e as tarefas em segundo plano."
                      onSelect={() => {
                        const next = {
                          ...settings,
                          closeBehavior: "tray" as CloseBehavior,
                        };
                        onChangeSettings(next);
                        onSaveSettingsNow(next);
                      }}
                    />

                    <TrayRadioOption
                      selected={settings.closeBehavior === "exit"}
                      label="Encerrar o aplicativo"
                      description="Fecha completamente quando não há tarefas ativas."
                      onSelect={() => {
                        const next = {
                          ...settings,
                          closeBehavior: "exit" as CloseBehavior,
                        };
                        onChangeSettings(next);
                        onSaveSettingsNow(next);
                      }}
                    />
                  </div>
                </ForgeCard>

                <ForgeCard className="flex flex-col gap-[8px] !p-[20px]">
                  <p className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] m-0">
                    Nenhuma tarefa interrompida sem aviso
                  </p>
                  <p className="text-[13px] leading-[16px] text-[var(--label-secondary)] m-0">
                    Se houver sincronização, build ou envio em execução, o app sempre pede confirmação antes de encerrar. Minimizar mantém a execução ativa.
                  </p>
                </ForgeCard>
              </div>

              {/* Right Column */}
              <div className="flex flex-col gap-[16px]">
                <ForgeCard className="flex flex-col gap-[16px] !p-[24px]">
                  <h3 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                    Inicialização e notificações
                  </h3>

                  <div className="flex items-center justify-between gap-[12px]">
                    <div className="flex flex-col gap-[4px] flex-1 min-w-0">
                      <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
                        Iniciar com o Windows
                      </span>
                      <span className="text-[13px] leading-[16px] text-[var(--label-secondary)]">
                        Abre após entrar na sua conta.
                      </span>
                    </div>
                    <ForgeSwitch
                      checked={Boolean(settings.launchOnStartup)}
                      onChange={(v) => {
                        const next = { ...settings, launchOnStartup: v };
                        onChangeSettings(next);
                        onSaveSettingsNow(next);
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-[12px]">
                    <div className="flex flex-col gap-[4px] flex-1 min-w-0">
                      <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
                        Iniciar na bandeja
                      </span>
                      <span className="text-[13px] leading-[16px] text-[var(--label-secondary)]">
                        Não abre a janela principal ao iniciar.
                      </span>
                    </div>
                    <ForgeSwitch
                      checked={Boolean(settings.startInTray)}
                      onChange={(v) => {
                        const next = { ...settings, startInTray: v };
                        onChangeSettings(next);
                        onSaveSettingsNow(next);
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-[12px]">
                    <div className="flex flex-col gap-[4px] flex-1 min-w-0">
                      <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
                        Notificar conclusão e falhas
                      </span>
                      <span className="text-[13px] leading-[16px] text-[var(--label-secondary)]">
                        Mostra alertas mesmo com o app na bandeja.
                      </span>
                    </div>
                    <ForgeSwitch
                      checked={settings.notifyOnComplete !== false}
                      onChange={(v) => {
                        const next = { ...settings, notifyOnComplete: v };
                        onChangeSettings(next);
                        onSaveSettingsNow(next);
                      }}
                    />
                  </div>
                </ForgeCard>

                <ForgeCard className="flex flex-col gap-[8px] !p-[20px]">
                  <p className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] m-0">
                    Atalhos usam o perfil ativo
                  </p>
                  <p className="text-[13px] leading-[16px] text-[var(--label-secondary)] m-0">
                    Git, build, Steam e pipeline completa ficam disponíveis pelo ícone na bandeja. O menu sempre mostra o perfil e o destino antes de executar.
                  </p>
                </ForgeCard>
              </div>
            </div>

            <p className="text-[10px] leading-[13px] text-[var(--label-secondary)] m-0">
              A ação &ldquo;Sair do aplicativo&rdquo; na bandeja sempre encerra o app. Ela não altera a preferência do botão ×.
            </p>
          </div>
        )}

        {tab === "updates" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
            <ForgeCard className="flex flex-col gap-[12px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                  Atualizações automáticas & Instalador NSIS
                </h3>
                <ForgeStatusBadge
                  tone={updateStatus?.updaterConfigured ? "green" : "accent"}
                >
                  v{updateStatus?.currentVersion || "1.0.0"}
                </ForgeStatusBadge>
              </div>

              <ForgeKeyValue
                label="Repositório de releases"
                value={
                  updateStatus?.repoUrl ||
                  "https://github.com/spikeleez/unreal-build-studio"
                }
              />
              <ForgeKeyValue
                label="Assinatura digital Tauri"
                value={
                  updateStatus?.updaterConfigured
                    ? "Chave pública configurada ✓"
                    : "Aguardando pubkey de assinatura"
                }
              />

              <ForgeFieldLabel label="Canal de releases">
                <ForgeSelect
                  value={settings.updateChannel || "stable"}
                  onChange={(e) =>
                    patchSettings({
                      updateChannel: e.target.value as UpdateChannel,
                    })
                  }
                >
                  <option value="stable">Estável (Releases oficiais)</option>
                  <option value="beta">Beta & Hotfixes rápidos</option>
                </ForgeSelect>
              </ForgeFieldLabel>

              <div className="flex flex-wrap items-center gap-[8px]">
                <ForgeButton
                  variant="primary"
                  disabled={updaterState.checking || updaterState.downloading}
                  onClick={() => void handleCheckUpdates()}
                >
                  {updaterState.checking
                    ? "Verificando…"
                    : updaterState.downloading
                    ? `Baixando (${updaterState.percent}%)…`
                    : "Verificar atualizações agora"}
                </ForgeButton>

                <ForgeButton
                  onClick={() =>
                    void openUrl(
                      "https://github.com/spikeleez/unreal-build-studio/releases"
                    )
                  }
                >
                  Abrir GitHub Releases ↗
                </ForgeButton>
              </div>

              {updaterState.message && (
                <ForgeCallout tone={updaterState.availableVersion ? "accent" : "yellow"}>
                  {updaterState.message}
                </ForgeCallout>
              )}
            </ForgeCard>

            <ForgeCard className="flex flex-col gap-[12px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Parâmetros avançados e diagnóstico
              </h3>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                Acesse as flags detalhadas de UAT/UBT ou abra as configurações avançadas do perfil atual.
              </p>
              <ForgeKeyValue
                label="Workflow GitHub Actions"
                value=".github/workflows/release.yml"
              />
              <ForgeKeyValue label="Empacotamento Windows" value="NSIS (setup .exe)" />
              <div className="flex items-center gap-[8px]">
                <ForgeButton onClick={() => onNavigate("advanced")}>
                  Abrir parâmetros avançados →
                </ForgeButton>
              </div>
            </ForgeCard>
          </div>
        )}
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     CONFIGURAÇÕES GLOBAIS`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>
          Voltar ao painel
        </ForgeButton>
        <ForgeButton
          variant="primary"
          onClick={() => onSaveSettingsNow(settings)}
        >
          Salvar configurações
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

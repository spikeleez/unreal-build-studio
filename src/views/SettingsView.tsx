import React, { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { AnimatePresence, motion } from "motion/react";
import {
  ElasticScrollArea,
  H_TAB_VARIANTS,
  PREMIUM_EASE,
  TAB_SPRING,
} from "../components/MotionPrimitives";
import type {
  AppLanguage,
  AppUpdaterSnapshot,
  BuildProfile,
  CloseBehavior,
  EngineInstallation,
  GlobalSecretsStatus,
  GlobalSettings,
  IdeInstallation,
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
import { useI18n } from "../i18n";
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
  updaterSnapshot: AppUpdaterSnapshot | null;
  isRunning: boolean;
  rescanning: boolean;
  onChangeSettings: (s: GlobalSettings) => void;
  onSaveSettingsNow: (s: GlobalSettings) => void;
  onRescanEnvironment: () => void;
  onSaveGithubPat: (pat: string) => void;
  onUpdaterSnapshot: (snap: AppUpdaterSnapshot) => void;
  onNavigate: (s: ScreenId) => void;
  requestedTab?: SettingsTab | null;
}> = ({
  settings,
  profile,
  engines,
  ides,
  globalSecretsStatus,
  updateStatus,
  updaterSnapshot,
  isRunning,
  rescanning,
  onChangeSettings,
  onSaveSettingsNow,
  onRescanEnvironment,
  onSaveGithubPat,
  onUpdaterSnapshot,
  onNavigate,
  requestedTab,
}) => {
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<SettingsTab>(requestedTab || "env");

  useEffect(() => {
    if (requestedTab) {
      setTab(requestedTab);
    }
  }, [requestedTab]);

  const tabOrder: SettingsTab[] = [
    "env",
    "integrations",
    "security",
    "prefs",
    "tray",
    "updates",
  ];
  const prevTabRef = useRef<SettingsTab>(tab);
  const tabDirRef = useRef<number>(1);
  if (tab !== prevTabRef.current) {
    tabDirRef.current =
      tabOrder.indexOf(tab) >= tabOrder.indexOf(prevTabRef.current) ? 1 : -1;
    prevTabRef.current = tab;
  }
  const tabDir = tabDirRef.current;
  const [patInput, setPatInput] = useState("");
  const [customIdeName, setCustomIdeName] = useState("");
  const [customIdeExe, setCustomIdeExe] = useState("");
  const [customIdeArgs, setCustomIdeArgs] = useState("\"{uproject}\"");
  const [manualActionError, setManualActionError] = useState<string | null>(null);
  const [manualBusy, setManualBusy] = useState(false);

  const patchSettings = (partial: Partial<GlobalSettings>) => {
    onChangeSettings({ ...settings, ...partial });
  };

  const handleAddManualEngine = async () => {
    const dir = await api.pickFolder(
      t("Selecionar pasta raiz da Unreal Engine (contendo Engine/)", "Select Unreal Engine root folder (containing Engine/)")
    );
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
    const dir = await api.pickFolder(t("Selecionar pasta raiz do Steamworks SDK", "Select Steamworks SDK root folder"));
    if (dir) patchSettings({ defaultSteamSdkPath: dir });
  };

  const handleBrowseDefaultBuilds = async () => {
    const dir = await api.pickFolder(t("Selecionar pasta padrão para saída de builds", "Select default build output folder"));
    if (dir) patchSettings({ defaultBuildsRoot: dir });
  };

  const handleBrowseDefaultWorktrees = async () => {
    const dir = await api.pickFolder(t("Selecionar pasta padrão para Git Worktrees", "Select default Git Worktrees folder"));
    if (dir) patchSettings({ defaultWorktreeRoot: dir });
  };

  const handleBrowseCustomIdeExe = async () => {
    const file = await api.pickFile(t("Selecionar executável da IDE", "Select IDE executable"), [
      { name: t("Executável Windows", "Windows Executable"), extensions: ["exe"] },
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
    setManualActionError(null);
    setManualBusy(true);
    try {
      if (updaterSnapshot?.phase === "ready") {
        await api.installPendingUpdate(true);
        return;
      }
      const nextSnap = await api.checkAppUpdates(true, !isRunning);
      onUpdaterSnapshot(nextSnap);
    } catch (e) {
      setManualActionError(
        t(`Erro verificando atualizações: ${String(e)}`, `Error checking for updates: ${String(e)}`)
      );
    } finally {
      setManualBusy(false);
    }
  };

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: "env", label: t("Ambiente e IDEs", "Environment & IDEs") },
    { id: "integrations", label: t("Integrações", "Integrations") },
    { id: "security", label: t("Segurança", "Security") },
    { id: "prefs", label: t("Idioma e preferências", "Language & preferences") },
    { id: "tray", label: t("Bandeja do Windows", "Windows Tray") },
    { id: "updates", label: t("Atualizações e Diagnóstico", "Updates & Diagnostics") },
  ];

  const handleSelectLanguage = (nextLang: AppLanguage) => {
    if ((settings.language || "pt-BR") === nextLang) return;
    const next: GlobalSettings = { ...settings, language: nextLang };
    onChangeSettings(next);
    onSaveSettingsNow(next);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t("WORKSPACE   /   CONFIGURAÇÕES", "WORKSPACE   /   SETTINGS")}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={
          tab === "tray"
            ? t("Bandeja do Windows", "Windows Tray")
            : t("Seu ambiente, do seu jeito.", "Your environment, your way.")
        }
        subtitle={
          tab === "tray"
            ? t(
                "Controle o app em segundo plano, sem interromper seu fluxo.",
                "Control the app in the background without interrupting your workflow."
              )
            : t(
                "Preferências globais deste computador que não alteram os perfis de build.",
                "Global preferences for this computer that do not modify build profiles."
              )
        }
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-[8px]">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative rounded-[5px] px-[9px] py-[4px] text-[10px] leading-[13px] cursor-pointer transition-colors ${
                  active
                    ? "text-[var(--profile-ink)] font-semibold"
                    : "bg-[var(--window-background)] border border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="settings-tab-pill"
                    transition={TAB_SPRING}
                    className="absolute inset-0 rounded-[5px] bg-[var(--profile-tint)]"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait" custom={tabDir}>
          <motion.div
            key={tab}
            custom={tabDir}
            variants={H_TAB_VARIANTS}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.17, ease: PREMIUM_EASE }}
          >

        {tab === "env" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
            <ForgeCard className="flex flex-col gap-[12px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t(
                  `Engines Unreal disponíveis (${engines.length})`,
                  `Available Unreal Engines (${engines.length})`
                )}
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
                    {t(
                      "Nenhuma Unreal Engine detectada automaticamente.",
                      "No Unreal Engine installation automatically detected."
                    )}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-[8px]">
                <ForgeButton disabled={rescanning} onClick={onRescanEnvironment}>
                  {rescanning
                    ? t("Detectando…", "Scanning…")
                    : t("Detectar instalações", "Detect installations")}
                </ForgeButton>
                <ForgeButton onClick={() => void handleAddManualEngine()}>
                  {t("Adicionar manualmente", "Add manually")}
                </ForgeButton>
              </div>
              <p className="text-[12px] text-[var(--label-secondary)]">
                {t(
                  "Lê Registro do Windows, Epic Launcher e pastas manuais (Build.version).",
                  "Reads Windows Registry, Epic Games Launcher, and manual folders (Build.version)."
                )}
              </p>
            </ForgeCard>

            <ForgeCard className="flex flex-col gap-[12px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t(`IDEs e atalhos (${ides.length})`, `IDEs & shortcuts (${ides.length})`)}
              </h3>
              <div className="flex flex-col gap-[8px]">
                {ides.map((ide) => (
                  <ForgeKeyValue
                    key={ide.id}
                    label={ide.name}
                    value={ide.detected ? t("Detectada", "Detected") : t("Personalizada", "Custom")}
                  />
                ))}
              </div>

              <div className="border-t border-[var(--divider)] pt-[10px] flex flex-col gap-[8px]">
                <span className="text-[11px] font-semibold text-[var(--label-secondary)]">
                  {t("Cadastrar executável personalizado", "Register custom executable")}
                </span>
                <div className="grid grid-cols-2 gap-[8px]">
                  <ForgeTextField
                    value={customIdeName}
                    onChange={(e) => setCustomIdeName(e.target.value)}
                    placeholder={t("Nome (ex: Neovim / Custom IDE)", "Name (e.g. Neovim / Custom IDE)")}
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
                  placeholder={t("Caminho do executável .exe", "Executable path (.exe)")}
                  actionLabel={t("Procurar…", "Browse…")}
                  onAction={() => void handleBrowseCustomIdeExe()}
                />
                <div>
                  <ForgeButton
                    size="sm"
                    disabled={!customIdeName.trim() || !customIdeExe.trim()}
                    onClick={handleAddCustomIde}
                  >
                    {t("Adicionar IDE", "Add IDE")}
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
                {t("Caminhos padrão e Steam SDK", "Default paths & Steam SDK")}
              </h3>

              <ForgeFieldLabel label={t("Steamworks SDK padrão", "Default Steamworks SDK")}>
                <ForgeTextField
                  value={settings.defaultSteamSdkPath}
                  onChange={(e) =>
                    patchSettings({ defaultSteamSdkPath: e.target.value })
                  }
                  placeholder="C:\SDKs\Steam SDK"
                  actionLabel={t("Procurar…", "Browse…")}
                  onAction={() => void handleBrowseDefaultSdk()}
                />
              </ForgeFieldLabel>

              <ForgeFieldLabel label={t("Diretório raiz padrão de builds", "Default builds root directory")}>
                <ForgeTextField
                  value={settings.defaultBuildsRoot}
                  onChange={(e) =>
                    patchSettings({ defaultBuildsRoot: e.target.value })
                  }
                  actionLabel={t("Procurar…", "Browse…")}
                  onAction={() => void handleBrowseDefaultBuilds()}
                />
              </ForgeFieldLabel>

              <ForgeFieldLabel label={t("Diretório raiz de Git Worktrees", "Default Git Worktrees root")}>
                <ForgeTextField
                  value={settings.defaultWorktreeRoot}
                  onChange={(e) =>
                    patchSettings({ defaultWorktreeRoot: e.target.value })
                  }
                  actionLabel={t("Procurar…", "Browse…")}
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
                  {globalSecretsStatus.hasGithubPat
                    ? t("Configurado no DPAPI", "Stored in DPAPI")
                    : t("Opcional", "Optional")}
                </ForgeStatusBadge>
              </div>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                {t(
                  "Usado para repositórios privados no Git fetch / GitHub API. Armazenado criptografado no cofre DPAPI do usuário Windows.",
                  "Used for private repositories in Git fetch / GitHub API. Stored encrypted in the Windows user DPAPI vault."
                )}
              </p>
              <ForgeFieldLabel label={t("Inserir ou atualizar Token PAT", "Enter or update PAT token")}>
                <ForgeTextField
                  type="password"
                  value={patInput}
                  onChange={(e) => setPatInput(e.target.value)}
                  placeholder="ghp_... / github_pat_..."
                  actionLabel={t("Salvar token", "Save token")}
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
                    {t("Remover token salvo", "Remove saved token")}
                  </ForgeButton>
                </div>
              )}
            </ForgeCard>
          </div>
        )}

        {tab === "security" && (
          <ForgeCard className="flex flex-col gap-[12px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Segurança e persistência local", "Security & local persistence")}
            </h3>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "Tokens GitHub, senhas Steamworks e chaves Pak ficam isolados no cofre criptografado pelo DPAPI do Windows (`CryptProtectData`) atrelado exclusivamente ao usuário atual do computador.",
                "GitHub tokens, Steamworks passwords, and Pak keys stay isolated in the Windows DPAPI encrypted vault (`CryptProtectData`), bound exclusively to the current Windows user."
              )}
            </p>
            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeStatusBadge tone="green">
                {t("✓ DPAPI Windows ativo", "✓ Windows DPAPI active")}
              </ForgeStatusBadge>
              <ForgeStatusBadge tone="green">
                {t("✓ Exportação JSON livre de segredos", "✓ Secret-free JSON export")}
              </ForgeStatusBadge>
              <ForgeStatusBadge tone="green">
                {t("✓ Logs sanitizados antes de gravar", "✓ Logs sanitized before saving")}
              </ForgeStatusBadge>
            </div>
            <div>
              <ForgeButton onClick={() => onNavigate("steam")}>
                {t(
                  "Gerenciar credenciais do perfil ativo",
                  "Manage active profile credentials"
                )}
              </ForgeButton>
            </div>
          </ForgeCard>
        )}

        {tab === "prefs" && (
          <div className="flex flex-col gap-[12px]">
            <ForgeCard className="flex flex-wrap items-center justify-between gap-[16px]">
              <div className="flex flex-col gap-[4px]">
                <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                  {t("Idioma do aplicativo", "Application language")}
                </h3>
                <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                  {t(
                    "Altera toda a interface, diálogos e menu da bandeja do Windows imediatamente.",
                    "Switches the entire interface, dialogs, and Windows tray menu immediately."
                  )}
                </p>
              </div>

              <div className="h-[36px] w-[260px] rounded-[18px] bg-[var(--segmented-bg)] p-[4px] flex items-center gap-[4px]">
                <button
                  type="button"
                  onClick={() => handleSelectLanguage("pt-BR")}
                  className={`relative flex-1 h-full rounded-[14px] text-[12px] cursor-pointer transition-colors ${
                    lang === "pt-BR"
                      ? "text-[var(--label-primary)] font-semibold"
                      : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                  }`}
                >
                  {lang === "pt-BR" && (
                    <motion.span
                      layoutId="settings-lang-pill"
                      transition={TAB_SPRING}
                      className="absolute inset-0 rounded-[14px] bg-[var(--segmented-active-bg)] shadow-sm"
                    />
                  )}
                  <span className="relative z-10">Português</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectLanguage("en")}
                  className={`relative flex-1 h-full rounded-[14px] text-[12px] cursor-pointer transition-colors ${
                    lang === "en"
                      ? "text-[var(--label-primary)] font-semibold"
                      : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                  }`}
                >
                  {lang === "en" && (
                    <motion.span
                      layoutId="settings-lang-pill"
                      transition={TAB_SPRING}
                      className="absolute inset-0 rounded-[14px] bg-[var(--segmented-active-bg)] shadow-sm"
                    />
                  )}
                  <span className="relative z-10">English</span>
                </button>
              </div>
            </ForgeCard>

            <ForgeCard className="flex flex-col gap-[14px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Preferências de logs e execução", "Log & execution preferences")}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-[12px]">
                <ForgeFieldLabel label={t("Nome do responsável padrão (Histórico)", "Default author name (History)")}>
                  <ForgeTextField
                    value={settings.authorDisplayName}
                    onChange={(e) =>
                      patchSettings({ authorDisplayName: e.target.value })
                    }
                  />
                </ForgeFieldLabel>

                <ForgeFieldLabel label={t("Limite máximo de entradas no histórico", "Max history entries")}>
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
                  label={t(
                    "Rolagem automática no console de logs ao vivo",
                    "Auto-scroll live log console"
                  )}
                />
                <ForgeCheckbox
                  checked={settings.compactLogs}
                  onChange={(v) => patchSettings({ compactLogs: v })}
                  label={t("Modo compacto de logs", "Compact log mode")}
                />
                <ForgeCheckbox
                  checked={settings.confirmBeforeExitWhileRunning !== false}
                  onChange={(v) =>
                    patchSettings({ confirmBeforeExitWhileRunning: v })
                  }
                  label={t(
                    "Confirmar antes de fechar a janela durante execução ativa",
                    "Confirm before closing window while a task is running"
                  )}
                />
                <ForgeCheckbox
                  checked={settings.notifyOnComplete !== false}
                  onChange={(v) => patchSettings({ notifyOnComplete: v })}
                  label={t(
                    "Notificar quando uma pipeline concluir",
                    "Notify when a pipeline finishes"
                  )}
                />
              </div>
            </ForgeCard>
          </div>
        )}

        {tab === "tray" && (
          <div className="flex flex-col gap-[16px]">
            <div className="bg-[var(--profile-tint)] rounded-[12px] px-[24px] py-[16px] flex flex-wrap items-center justify-between gap-[12px]">
              <span className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)]">
                {t("Segundo plano, sob seu controle", "Background execution, under your control")}
              </span>
              <span className="text-[12px] leading-[15px] font-medium text-[var(--profile-ink)]">
                {t("Preferência global · este computador", "Global preference · this computer")}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
              {/* Left Column */}
              <div className="flex flex-col gap-[16px]">
                <ForgeCard className="flex flex-col gap-[16px] !p-[24px]">
                  <h3 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                    {t("Ao fechar a janela", "When closing the window")}
                  </h3>
                  <p className="text-[13px] leading-[16px] text-[var(--label-secondary)] m-0">
                    {t("Escolha o que acontece ao clicar no ×.", "Choose what happens when clicking ×.")}
                  </p>

                  <div className="flex flex-col gap-[14px]">
                    <TrayRadioOption
                      selected={(settings.closeBehavior || "ask") === "ask"}
                      label={t("Perguntar sempre", "Always ask")}
                      description={t(
                        "Mostra as opções de fechamento a cada vez.",
                        "Shows the close options dialog every time."
                      )}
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
                      label={t("Minimizar para a bandeja", "Minimize to tray")}
                      description={t(
                        "Mantém o app e as tarefas em segundo plano.",
                        "Keeps the app and active tasks running in the background."
                      )}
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
                      label={t("Encerrar o aplicativo", "Quit application")}
                      description={t(
                        "Fecha completamente quando não há tarefas ativas.",
                        "Closes completely when no active tasks are running."
                      )}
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
                    {t("Nenhuma tarefa interrompida sem aviso", "No task interrupted without warning")}
                  </p>
                  <p className="text-[13px] leading-[16px] text-[var(--label-secondary)] m-0">
                    {t(
                      "Se houver sincronização, build ou envio em execução, o app sempre pede confirmação antes de encerrar. Minimizar mantém a execução ativa.",
                      "If a sync, build, or upload is running, the app always asks for confirmation before exiting. Minimizing keeps execution active."
                    )}
                  </p>
                </ForgeCard>
              </div>

              {/* Right Column */}
              <div className="flex flex-col gap-[16px]">
                <ForgeCard className="flex flex-col gap-[16px] !p-[24px]">
                  <h3 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                    {t("Inicialização e notificações", "Startup & notifications")}
                  </h3>

                  <div className="flex items-center justify-between gap-[12px]">
                    <div className="flex flex-col gap-[4px] flex-1 min-w-0">
                      <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
                        {t("Iniciar com o Windows", "Launch with Windows")}
                      </span>
                      <span className="text-[13px] leading-[16px] text-[var(--label-secondary)]">
                        {t("Abre após entrar na sua conta.", "Starts automatically after Windows sign-in.")}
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
                        {t("Iniciar na bandeja", "Start minimized to tray")}
                      </span>
                      <span className="text-[13px] leading-[16px] text-[var(--label-secondary)]">
                        {t("Não abre a janela principal ao iniciar.", "Does not open the main window on startup.")}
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
                        {t("Notificar conclusão e falhas", "Notify completion & failures")}
                      </span>
                      <span className="text-[13px] leading-[16px] text-[var(--label-secondary)]">
                        {t("Mostra alertas mesmo com o app na bandeja.", "Shows alerts even when minimized to tray.")}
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
                    {t("Atalhos usam o perfil ativo", "Shortcuts use the active profile")}
                  </p>
                  <p className="text-[13px] leading-[16px] text-[var(--label-secondary)] m-0">
                    {t(
                      "Git, build, Steam e pipeline completa ficam disponíveis pelo ícone na bandeja. O menu sempre mostra o perfil e o destino antes de executar.",
                      "Git, build, Steam, and full pipeline actions are available from the tray icon. The menu always shows profile and target before running."
                    )}
                  </p>
                </ForgeCard>
              </div>
            </div>

            <p className="text-[10px] leading-[13px] text-[var(--label-secondary)] m-0">
              {t(
                'A ação "Sair do aplicativo" na bandeja sempre encerra o app. Ela não altera a preferência do botão ×.',
                'The "Quit application" tray action always exits the app without changing your × button preference.'
              )}
            </p>
          </div>
        )}

        {tab === "updates" && (() => {
          const snap = updaterSnapshot;
          const configured = snap?.updaterConfigured ?? Boolean(updateStatus?.updaterConfigured);
          const phase = snap?.phase ?? (configured ? "idle" : "unconfigured");
          const isChecking = phase === "checking" || manualBusy;
          const isDownloading = phase === "downloading";
          const isInstalling = phase === "installing";
          const isReady = phase === "ready";
          const isAvailable = phase === "available";
          const autoCheckAndDownload =
            settings.autoCheckUpdates !== false && settings.autoDownloadUpdates !== false;
          const autoInstallOnExit = settings.autoInstallOnExit !== false;
          const statusMessage = manualActionError || snap?.message || null;
          const calloutTone: "accent" | "yellow" | "red" | "green" =
            manualActionError || phase === "error"
              ? "red"
              : isReady || phase === "upToDate"
              ? "green"
              : phase === "unconfigured"
              ? snap?.availableVersion
                ? "accent"
                : "yellow"
              : "accent";

          return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
            <ForgeCard className="flex flex-col gap-[12px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                  {t(
                    "Atualizações automáticas & Instalador NSIS",
                    "Auto-updates & NSIS Installer"
                  )}
                </h3>
                <ForgeStatusBadge tone={configured ? "green" : "accent"}>
                  v{snap?.currentVersion || updateStatus?.currentVersion || "1.0.2"}
                </ForgeStatusBadge>
              </div>

              <ForgeKeyValue
                label={t("Repositório de releases", "Releases repository")}
                value={
                  snap?.repoUrl ||
                  updateStatus?.repoUrl ||
                  "https://github.com/spikeleez/unreal-build-studio"
                }
              />
              <ForgeKeyValue
                label={t("Assinatura digital Tauri", "Tauri digital signing")}
                value={
                  configured
                    ? t("Chave pública configurada ✓", "Public key configured ✓")
                    : t("Aguardando pubkey de assinatura", "Awaiting signing pubkey")
                }
              />

              <ForgeFieldLabel label={t("Canal de releases", "Release channel")}>
                <ForgeSelect
                  value={settings.updateChannel || "stable"}
                  onChange={(e) => {
                    const next: GlobalSettings = {
                      ...settings,
                      updateChannel: e.target.value as UpdateChannel,
                    };
                    onChangeSettings(next);
                    onSaveSettingsNow(next);
                  }}
                >
                  <option value="stable">
                    {t("Estável (Releases oficiais)", "Stable (Official releases)")}
                  </option>
                  <option value="beta">
                    {t("Beta & Hotfixes rápidos", "Beta & rapid hotfixes")}
                  </option>
                </ForgeSelect>
              </ForgeFieldLabel>

              <div className="flex flex-col gap-[10px] pt-[4px] border-t border-[var(--divider)]">
                <div className="flex items-center justify-between gap-[12px]">
                  <div className="flex flex-col gap-[2px] flex-1 min-w-0">
                    <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-primary)]">
                      {t("Verificar e baixar automaticamente", "Check and download automatically")}
                    </span>
                    <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
                      {t(
                        "Verifica ao abrir, ao reabrir da bandeja e baixa em segundo plano quando ocioso.",
                        "Checks on startup, on tray reopen, and downloads in the background when idle."
                      )}
                    </span>
                  </div>
                  <ForgeSwitch
                    checked={autoCheckAndDownload}
                    onChange={(v) => {
                      const next: GlobalSettings = {
                        ...settings,
                        autoCheckUpdates: v,
                        autoDownloadUpdates: v,
                      };
                      onChangeSettings(next);
                      onSaveSettingsNow(next);
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-[12px]">
                  <div className="flex flex-col gap-[2px] flex-1 min-w-0">
                    <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-primary)]">
                      {t("Aplicar atualização ao fechar o app", "Apply update when closing app")}
                    </span>
                    <span className="text-[11px] leading-[14px] text-[var(--label-secondary)]">
                      {t(
                        "Instala pacotes já baixados ao encerrar para abrir atualizado na próxima vez.",
                        "Installs pre-downloaded updates on exit so the next launch runs the new version."
                      )}
                    </span>
                  </div>
                  <ForgeSwitch
                    checked={autoInstallOnExit}
                    onChange={(v) => {
                      const next: GlobalSettings = {
                        ...settings,
                        autoInstallOnExit: v,
                      };
                      onChangeSettings(next);
                      onSaveSettingsNow(next);
                    }}
                  />
                </div>
              </div>

              {isDownloading && (
                <div className="flex flex-col gap-[6px]">
                  <div className="flex items-center justify-between text-[11px] leading-[14px] text-[var(--label-secondary)]">
                    <span>
                      {t(
                        `Baixando ${snap?.availableVersion || ""}…`,
                        `Downloading ${snap?.availableVersion || ""}…`
                      )}
                    </span>
                    <span className="tabular-nums">{snap?.progressPercent ?? 0}%</span>
                  </div>
                  <div className="h-[5px] w-full rounded-full bg-[var(--fill-tertiary)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--profile-accent)] transition-all duration-200"
                      style={{ width: `${Math.max(4, snap?.progressPercent ?? 0)}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-[8px]">
                <ForgeButton
                  variant="primary"
                  disabled={
                    isChecking ||
                    isDownloading ||
                    isInstalling ||
                    (isReady && isRunning)
                  }
                  onClick={() => void handleCheckUpdates()}
                >
                  {isChecking
                    ? t("Verificando…", "Checking…")
                    : isDownloading
                    ? t(
                        `Baixando (${snap?.progressPercent ?? 0}%)…`,
                        `Downloading (${snap?.progressPercent ?? 0}%)…`
                      )
                    : isInstalling
                    ? t("Instalando e reiniciando…", "Installing and restarting…")
                    : isReady
                    ? isRunning
                      ? t(
                          "Atualização pronta (aguardando build)",
                          "Update ready (waiting for build)"
                        )
                      : t(
                          `Reiniciar e atualizar (${snap?.availableVersion || ""})`,
                          `Restart & update (${snap?.availableVersion || ""})`
                        )
                    : isAvailable
                    ? t(
                        `Baixar e atualizar (${snap?.availableVersion || ""})`,
                        `Download & update (${snap?.availableVersion || ""})`
                      )
                    : t("Verificar atualizações agora", "Check for updates now")}
                </ForgeButton>

                <ForgeButton
                  onClick={() =>
                    void openUrl(
                      "https://github.com/spikeleez/unreal-build-studio/releases"
                    )
                  }
                >
                  {t("Abrir GitHub Releases ↗", "Open GitHub Releases ↗")}
                </ForgeButton>
              </div>

              {statusMessage && (
                <ForgeCallout tone={calloutTone}>{statusMessage}</ForgeCallout>
              )}

              {snap?.releaseNotes && (isReady || isAvailable) && (
                <div className="rounded-[8px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[12px] py-[10px] flex flex-col gap-[4px]">
                  <span className="text-[10px] leading-[13px] uppercase tracking-[0.04em] text-[var(--label-secondary)]">
                    {t(
                      `Notas da versão ${snap.availableVersion || ""}`,
                      `Release notes ${snap.availableVersion || ""}`
                    )}
                  </span>
                  <p className="text-[11px] leading-[15px] text-[var(--label-secondary)] whitespace-pre-wrap max-h-[120px] overflow-y-auto m-0">
                    {snap.releaseNotes}
                  </p>
                </div>
              )}
            </ForgeCard>

            <ForgeCard className="flex flex-col gap-[12px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Parâmetros avançados e diagnóstico", "Advanced flags & diagnostics")}
              </h3>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                {t(
                  "Acesse as flags detalhadas de UAT/UBT ou abra as configurações avançadas do perfil atual.",
                  "Access detailed UAT/UBT flags or open advanced settings for the active profile."
                )}
              </p>
              <ForgeKeyValue
                label={t("Workflow GitHub Actions", "GitHub Actions workflow")}
                value=".github/workflows/release.yml"
              />
              <ForgeKeyValue
                label={t("Empacotamento Windows", "Windows packaging")}
                value="NSIS (setup .exe)"
              />
              {snap?.lastCheckedAt && (
                <ForgeKeyValue
                  label={t("Última verificação", "Last checked")}
                  value={new Date(snap.lastCheckedAt).toLocaleString(
                    lang === "en" ? "en-US" : "pt-BR"
                  )}
                />
              )}
              <div className="flex items-center gap-[8px]">
                <ForgeButton onClick={() => onNavigate("advanced")}>
                  {t("Abrir parâmetros avançados →", "Open advanced parameters →")}
                </ForgeButton>
              </div>
            </ForgeCard>
          </div>
          );
        })()}
          </motion.div>
        </AnimatePresence>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t(
          "CONFIGURAÇÕES GLOBAIS",
          "GLOBAL SETTINGS"
        )}`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>
          {t("Voltar ao painel", "Back to dashboard")}
        </ForgeButton>
        <ForgeButton
          variant="primary"
          onClick={() => onSaveSettingsNow(settings)}
        >
          {t("Salvar configurações", "Save settings")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  AppWindow,
  Bell,
  BellOff,
  Bot,
  Cpu,
  Download,
  KeyRound,
  LayoutGrid,
  MessageSquare,
  Palette,
  Play,
  SearchX,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from "lucide-react";
import {
  ActiveIndicator,
  ElasticScrollArea,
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
  NotificationMode,
  NotificationSoundPreset,
  SidebarMode,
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
  ForgeSearchField,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeSwitch,
  ForgeTextField,
  type ScreenId,
} from "../components/ForgeUI";
import { TrayRadioOption } from "../components/TrayUI";
import { useI18n } from "../i18n";
import { AppearanceSettingsSection, type AppearanceControls } from "./settings/AppearanceSettingsSection";
import { McpSettingsSection } from "./settings/McpSettingsSection";
import { OutputChannelsField } from "./settings/OutputChannelsField";
import { StorageTargetsSection } from "./settings/StorageTargetsSection";
import { api, type AppUpdateStatus } from "../api/tauri";
import { playNotificationSound } from "../utils/sound";

export type SettingsTab =
  | "prefs"
  | "appearance"
  | "notifications"
  | "tray"
  | "env"
  | "integrations"
  | "security"
  | "mcp"
  | "updates";

type CategoryId =
  | "prefs"
  | "appearance"
  | "notifications"
  | "tray"
  | "env"
  | "integrations"
  | "mcp"
  | "updates";

type RailCategoryId = "all" | CategoryId;

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export const SettingsView: React.FC<{
  settings: GlobalSettings;
  profile: BuildProfile;
  profiles: BuildProfile[];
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
  onOpenPatchNotes?: () => void;
  onReopenWelcome?: () => void;
  appearanceControls?: AppearanceControls;
}> = ({
  settings,
  profile,
  profiles,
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
  onOpenPatchNotes,
  onReopenWelcome,
  appearanceControls,
}) => {
  const { lang, t } = useI18n();
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<RailCategoryId>(() => {
    if (!requestedTab) return "appearance";
    return requestedTab === "security" ? "integrations" : requestedTab;
  });
  const [patInput, setPatInput] = useState("");
  const [customIdeName, setCustomIdeName] = useState("");
  const [customIdeExe, setCustomIdeExe] = useState("");
  const [customIdeArgs, setCustomIdeArgs] = useState('"{uproject}"');
  const [manualActionError, setManualActionError] = useState<string | null>(
    null
  );
  const [manualBusy, setManualBusy] = useState(false);

  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Record<CategoryId, HTMLElement | null>>({
    prefs: null,
    appearance: null,
    notifications: null,
    tray: null,
    env: null,
    integrations: null,
    mcp: null,
    updates: null,
  });

  useEffect(() => {
    if (!requestedTab) return;
    const mapped: CategoryId =
      requestedTab === "security" ? "integrations" : requestedTab;
    setSearchQuery("");
    setActiveCategory(mapped);
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [requestedTab]);

  const patchSettings = (partial: Partial<GlobalSettings>) => {
    onChangeSettings({ ...settings, ...partial });
  };

  const patchAndPersist = (partial: Partial<GlobalSettings>) => {
    const next: GlobalSettings = { ...settings, ...partial };
    onChangeSettings(next);
    onSaveSettingsNow(next);
  };

  const handleAddManualEngine = async () => {
    const dir = await api.pickFolder(
      t(
        "Selecionar pasta raiz da Unreal Engine (contendo Engine/)",
        "Select Unreal Engine root folder (containing Engine/)"
      )
    );
    if (!dir) return;
    if (!settings.customEngines.includes(dir)) {
      patchAndPersist({
        customEngines: [...settings.customEngines, dir],
      });
    }
  };

  const handleBrowseDefaultSdk = async () => {
    const dir = await api.pickFolder(
      t(
        "Selecionar pasta raiz do Steamworks SDK",
        "Select Steamworks SDK root folder"
      )
    );
    if (dir) patchSettings({ defaultSteamSdkPath: dir });
  };

  const handleBrowseDefaultBuilds = async () => {
    const dir = await api.pickFolder(
      t(
        "Selecionar pasta padrão para saída de builds",
        "Select default build output folder"
      )
    );
    if (dir) patchSettings({ defaultBuildsRoot: dir });
  };

  const handleBrowseDefaultWorktrees = async () => {
    const dir = await api.pickFolder(
      t(
        "Selecionar pasta padrão para Git Worktrees",
        "Select default Git Worktrees folder"
      )
    );
    if (dir) patchSettings({ defaultWorktreeRoot: dir });
  };

  const handleBrowseCustomIdeExe = async () => {
    const file = await api.pickFile(
      t("Selecionar executável da IDE", "Select IDE executable"),
      [
        {
          name: t("Executável Windows", "Windows Executable"),
          extensions: ["exe"],
        },
      ]
    );
    if (file) setCustomIdeExe(file);
  };

  const handleAddCustomIde = () => {
    if (!customIdeName.trim() || !customIdeExe.trim()) return;
    const item: IdeInstallation = {
      id: `custom-${Date.now()}`,
      name: customIdeName.trim(),
      kind: "custom",
      executablePath: customIdeExe.trim(),
      argsTemplate: customIdeArgs.trim() || '"{uproject}"',
      detected: false,
    };
    patchAndPersist({
      customIdes: [...settings.customIdes, item],
    });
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
        t(
          `Erro verificando atualizações: ${String(e)}`,
          `Error checking for updates: ${String(e)}`
        )
      );
    } finally {
      setManualBusy(false);
    }
  };

  const handleSelectLanguage = (nextLang: AppLanguage) => {
    if ((settings.language || "pt-BR") === nextLang) return;
    patchAndPersist({ language: nextLang });
  };

  const resolvedNotificationMode: NotificationMode =
    settings.notificationMode ??
    (settings.notifyOnComplete === false ? "off" : "banner_and_sound");
  const soundPreset: NotificationSoundPreset =
    settings.notificationSoundPreset ?? "chime";
  const soundVolume = settings.notificationVolume ?? 75;
  const sidebarMode: SidebarMode = settings.sidebarMode ?? "expanded";

  const handleChangeNotificationMode = (mode: NotificationMode) => {
    patchAndPersist({
      notificationMode: mode,
      notifyOnComplete: mode !== "off",
    });
  };

  const handleTestBannerAndSound = async () => {
    if (
      resolvedNotificationMode === "banner_and_sound" ||
      resolvedNotificationMode === "sound_only"
    ) {
      void playNotificationSound("success", soundPreset, soundVolume);
    }
    if (
      resolvedNotificationMode === "banner_and_sound" ||
      resolvedNotificationMode === "banner_only"
    ) {
      try {
        await api.showTrayNotification({
          kind: "success",
          title: t("Teste de notificação", "Notification test"),
          subtitle: profile.name,
          body: t(
            "As notificações e sons do Unreal Build Studio estão prontos.",
            "Unreal Build Studio notifications and sounds are ready."
          ),
          screenTarget: "settings",
          theme: settings.theme ?? "dark",
          language: settings.language ?? "pt-BR",
          accentColor: settings.appAccent ?? "mint",
        });
      } catch {
        // ignore outside Tauri
      }
    }
  };

  // Search indexing across cards
  const normalizedQuery = useMemo(
    () => normalizeText(searchQuery.trim()),
    [searchQuery]
  );

  const cardMatches = useMemo(() => {
    const q = normalizedQuery;
    const check = (keywords: string) => {
      if (!q) return true;
      const hay = normalizeText(keywords);
      return q.split(/\s+/).every((term) => hay.includes(term));
    };

    return {
      prefsSidebar: check(
        "barra lateral esquerda icones titulos textos compacta recolher expandir navegacao sidebar icons labels compact"
      ),
      prefsLangLogs: check(
        "idioma portugues english linguagem logs console rolagem automatica compacto limite historico language scroll history"
      ),
      appearanceDensity: check(
        "aparencia cores paleta tema light dark black espacamento densidade compacto elegante espacoso particulas fundo fonte font inter tipografia brilho topo appearance colors palette theme spacing density compact elegant spacious particles font typography glow"
      ),
      appearanceScale: check(
        "aparencia escala zoom interface tamanho fonte texto letra aumentar diminuir ctrl acessibilidade appearance scale font text size accessibility"
      ),
      appearanceMotion: check(
        "aparencia movimento animacao animacoes motion transicao reduzir desligar expressivo sutil windows appearance animation transition reduce"
      ),
      notifMode: check(
        "notificacoes sons modo alerta mensagem silencioso desligar ativar aviso popup notification sound banner mute"
      ),
      notifSoundTriggers: check(
        "som timbre cristal pulso sino sintetizador volume etapa etapas concluida sucesso falha erro foco testar audio chime bell synth stage"
      ),
      trayClose: check(
        "bandeja fechar janela minimizar encerrar perguntar botao x confirmacao execucao ativa tray close minimize quit"
      ),
      trayStartup: check(
        "inicializacao iniciar windows segundo plano bandeja atalhos startup launch background"
      ),
      envCppAuto: check(
        "compilar c++ cpp automatico unreal editor build.bat ubt modulos binarios compile auto"
      ),
      envEngines: check(
        "ambiente unreal engine instalacoes detectar manual versao launcher registro engines scan"
      ),
      envIdes: check(
        "ide editor codigo rider visual studio vscode executavel personalizado atalhos custom"
      ),
      integPaths: check(
        "integracoes caminhos padrao steamworks sdk diretorio builds worktrees git pastas paths canais channels saida output destinos storage dropbox google drive onedrive nuvem cloud ssd hdd"
      ),
      integSecurity: check(
        "seguranca github personal access token pat dpapi criptografia cofre senhas credenciais security vault"
      ),
      mcpServer: check(
        "mcp model context protocol ia ai claude codex cursor gemini servidor agente assistente auditoria server agent audit"
      ),
      mcpClients: check(
        "mcp conectar cliente configuracao copiar claude desktop code codex cursor gemini vscode connect client config copy"
      ),
      updatesAuto: check(
        "atualizacoes automaticas nsis instalador versao canal beta estavel baixar reiniciar github releases updates installer"
      ),
      updatesDiagnostics: check(
        "patch notes novidades markdown boas vindas diagnostico parametros avancados uat ubt workflow welcome"
      ),
    };
  }, [normalizedQuery]);

  const rawCategoryVisibility: Record<CategoryId, boolean> = {
    prefs: cardMatches.prefsSidebar || cardMatches.prefsLangLogs,
    appearance:
      Boolean(appearanceControls) &&
      (cardMatches.appearanceDensity ||
        cardMatches.appearanceScale ||
        cardMatches.appearanceMotion),
    notifications: cardMatches.notifMode || cardMatches.notifSoundTriggers,
    tray: cardMatches.trayClose || cardMatches.trayStartup,
    env: cardMatches.envCppAuto || cardMatches.envEngines || cardMatches.envIdes,
    integrations: cardMatches.integPaths || cardMatches.integSecurity,
    mcp: cardMatches.mcpServer || cardMatches.mcpClients,
    updates: cardMatches.updatesAuto || cardMatches.updatesDiagnostics,
  };

  const showCategory = (id: CategoryId): boolean => {
    if (!rawCategoryVisibility[id]) return false;
    if (normalizedQuery) return true;
    return activeCategory === "all" || activeCategory === id;
  };

  const categoryVisibility = {
    prefs: showCategory("prefs"),
    appearance: showCategory("appearance"),
    notifications: showCategory("notifications"),
    tray: showCategory("tray"),
    env: showCategory("env"),
    integrations: showCategory("integrations"),
    mcp: showCategory("mcp"),
    updates: showCategory("updates"),
  };

  const matchedCategoriesCount =
    Object.values(rawCategoryVisibility).filter(Boolean).length;

  const railItems: {
    id: RailCategoryId;
    title: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    {
      id: "all",
      title: t("Visão Geral", "Overview"),
      subtitle: t("Todas as opções", "All settings"),
      icon: LayoutGrid,
    },
    {
      id: "appearance",
      title: t("Aparência & Cores", "Appearance & Colors"),
      subtitle: t("Tema, paleta e densidade", "Theme, palette & density"),
      icon: Palette,
    },
    {
      id: "prefs",
      title: t("Geral & Interface", "General & Interface"),
      subtitle: t("Idioma, barra lateral e logs", "Language, sidebar & logs"),
      icon: SlidersHorizontal,
    },
    {
      id: "env",
      title: t("Ambiente & C++", "Environment & C++"),
      subtitle: t("Unreal, C++ auto e IDEs", "Unreal, auto C++ & IDEs"),
      icon: Cpu,
    },
    {
      id: "integrations",
      title: t("Integrações & Cofre", "Integrations & Vault"),
      subtitle: t("Steam SDK, GitHub e pastas", "Steam SDK, GitHub & paths"),
      icon: KeyRound,
    },
    {
      id: "notifications",
      title: t("Notificações & Som", "Notifications & Sound"),
      subtitle: t("Alertas, volume e timbre", "Alerts, volume & sound"),
      icon: Bell,
    },
    {
      id: "tray",
      title: t("Bandeja & Janela", "Tray & Window"),
      subtitle: t("Fechar e inicialização", "Close & startup"),
      icon: AppWindow,
    },
    {
      id: "mcp",
      title: t("MCP & IA", "MCP & AI"),
      subtitle: t("Servidor e assistentes", "Local server & agents"),
      icon: Bot,
    },
    {
      id: "updates",
      title: t("Atualizações", "Updates"),
      subtitle: t("Versão e novidades", "Version & release notes"),
      icon: Download,
    },
  ];

  const handleSelectRailCategory = (id: RailCategoryId) => {
    setActiveCategory(id);
    if (searchQuery.trim()) setSearchQuery("");
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const currentRepoUrl =
    updaterSnapshot?.repoUrl ||
    updateStatus?.repoUrl ||
    "https://github.com/spikeleez/unreal-build-studio";

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   CONFIGURAÇÕES",
          "WORKSPACE   /   SETTINGS"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Preferências salvas neste PC",
          "Preferences saved on this PC"
        )}`}
      />

      {/* Split Settings Layout: Left Sticky Vertical Rail + Right Category Content */}
      <div className="flex-1 min-h-0 flex gap-[20px] px-[var(--density-page-px)] pb-[20px] overflow-hidden">
        {/* Left Navigation Rail */}
        <aside className="w-[248px] shrink-0 hidden md:flex flex-col rounded-[16px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[12px] gap-[10px] self-stretch overflow-hidden">
          <ForgeSearchField
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={t("Filtrar opções…", "Filter options…")}
            className="h-[36px] px-[11px]"
          />

          <nav className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-[3px] pr-[2px]">
            {railItems.map((item) => {
              if (item.id === "appearance" && !appearanceControls) return null;
              const IconComp = item.icon;
              const active = !normalizedQuery && activeCategory === item.id;
              const matchesSearch =
                item.id === "all" ? true : rawCategoryVisibility[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectRailCategory(item.id)}
                  className={`relative w-full rounded-[11px] px-[10px] py-[9px] flex items-center gap-[10px] text-left cursor-pointer transition-colors ${
                    active
                      ? ""
                      : matchesSearch
                      ? "hover:bg-[var(--fill-hover)]/70"
                      : "opacity-45 hover:opacity-75"
                  }`}
                >
                  {active && (
                    <ActiveIndicator
                      layoutId="settings-rail-pill"
                      className="absolute inset-0 rounded-[11px] forge-tab-active"
                    />
                  )}
                  <span
                    className={`relative z-10 h-[30px] w-[30px] rounded-[8px] flex items-center justify-center shrink-0 transition-colors ${
                      active
                        ? "bg-[var(--profile-tint)] text-[var(--profile-ink)]"
                        : "bg-[var(--fill-primary)] text-[var(--label-secondary)]"
                    }`}
                  >
                    <IconComp className="w-[15px] h-[15px]" />
                  </span>
                  <div className="relative z-10 flex flex-col min-w-0">
                    <span
                      className={`text-[12.5px] leading-[16px] truncate ${
                        active
                          ? "font-semibold text-[var(--profile-ink)]"
                          : "font-medium text-[var(--label-primary)]"
                      }`}
                    >
                      {item.title}
                    </span>
                    <span className="text-[10.5px] leading-[14px] text-[var(--label-secondary)] truncate">
                      {item.subtitle}
                    </span>
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Scrollable Category Content */}
        <ElasticScrollArea
          ref={scrollAreaRef}
          wrapperClassName="flex-1 min-h-0 min-w-0"
          className="pr-[4px] pb-[16px]"
          contentClassName="flex flex-col gap-[var(--density-section-gap)]"
        >
        {/* Empty Search State */}
        {matchedCategoriesCount === 0 && (
          <ForgeCard className="py-[48px] flex flex-col items-center justify-center text-center gap-[14px]">
            <div className="h-[48px] w-[48px] rounded-[14px] bg-[var(--fill-tertiary)] border border-[var(--divider)] flex items-center justify-center text-[var(--label-secondary)]">
              <SearchX className="w-[22px] h-[22px]" />
            </div>
            <div className="flex flex-col gap-[4px] max-w-[420px]">
              <h3 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {t(
                  `Nenhuma configuração encontrada para "${searchQuery.trim()}"`,
                  `No settings found for "${searchQuery.trim()}"`
                )}
              </h3>
              <p className="text-[13px] leading-[18px] text-[var(--label-secondary)] m-0">
                {t(
                  "Tente termos como notificações, som, apelido, barra lateral, bandeja, Unreal Engine, GitHub ou atualizações.",
                  "Try keywords like notifications, sound, nickname, sidebar, tray, Unreal Engine, GitHub, or updates."
                )}
              </p>
            </div>
            <ForgeButton variant="primary" onClick={() => setSearchQuery("")}>
              {t("Limpar busca e mostrar tudo", "Clear search and show all")}
            </ForgeButton>
          </ForgeCard>
        )}

        {/* 1. INTERFACE, BARRA LATERAL E LOGS */}
        {categoryVisibility.prefs && (
          <section
            ref={(el) => {
              sectionRefs.current.prefs = el;
            }}
            className="flex flex-col gap-[16px]"
          >
            <div className="border-b border-[var(--divider)] pb-[10px]">
              <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {t("Navegação, idioma e logs", "Navigation, language & logs")}
              </h2>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                {t(
                  "Personalize o modo de exibição da barra lateral esquerda, o idioma e o comportamento do console.",
                  "Customize left sidebar display mode, application language, and console behavior."
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
              {cardMatches.prefsSidebar && (
                <ForgeCard className="flex flex-col gap-[16px]">
                  <div>
                    <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                      {t("Modo da barra lateral esquerda", "Left sidebar mode")}
                    </h3>
                    <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[3px]">
                      {t(
                        "Escolha se prefere visualizar os ícones acompanhados dos títulos das abas ou apenas os ícones.",
                        "Choose whether to display icons with tab titles or icons only."
                      )}
                    </p>
                  </div>

                  <div className="flex flex-col gap-[12px]">
                    <TrayRadioOption
                      selected={sidebarMode === "expanded"}
                      label={t("Ícones e títulos das abas", "Icons and tab titles")}
                      description={t(
                        "Exibe os ícones à esquerda do texto, seletor rápido de perfil e controle de aparência.",
                        "Displays icons to the left of labels, quick profile selector, and appearance switcher."
                      )}
                      onSelect={() => patchAndPersist({ sidebarMode: "expanded" })}
                    />

                    <TrayRadioOption
                      selected={sidebarMode === "compact"}
                      label={t("Somente ícones (compacta)", "Icons only (compact)")}
                      description={t(
                        "Recolhe a barra lateral mostrando apenas os ícones com dicas flutuantes ao passar o mouse.",
                        "Collapses the sidebar to show icons only with floating tooltips on hover."
                      )}
                      onSelect={() => patchAndPersist({ sidebarMode: "compact" })}
                    />
                  </div>
                </ForgeCard>
              )}

              {cardMatches.prefsLangLogs && (
                <ForgeCard className="flex flex-col gap-[16px]">
                  <div className="flex flex-wrap items-center justify-between gap-[12px]">
                    <div>
                      <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                        {t("Idioma e console", "Language & console")}
                      </h3>
                      <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                        {t(
                          "Aplica o idioma imediatamente em toda a janela e na bandeja.",
                          "Applies language immediately across the main window and tray."
                        )}
                      </p>
                    </div>

                    <div className="h-[36px] w-[220px] rounded-[18px] bg-[var(--segmented-bg)] p-[4px] flex items-center gap-[4px]">
                      {(["pt-BR", "en"] as const).map((code) => {
                        const active = lang === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => handleSelectLanguage(code)}
                            className={`relative flex-1 h-full rounded-[14px] text-[12px] cursor-pointer transition-colors ${
                              active
                                ? "text-[var(--label-primary)] font-semibold"
                                : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                            }`}
                          >
                            {active && (
                              <ActiveIndicator
                                layoutId="settings-lang-pill"
                                className="absolute inset-0 rounded-[14px] bg-[var(--segmented-active-bg)] shadow-sm"
                              />
                            )}
                            <span className="relative z-10">
                              {code === "pt-BR" ? "Português" : "English"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <ForgeFieldLabel
                    label={t(
                      "Limite máximo de entradas no histórico",
                      "Maximum history entries"
                    )}
                  >
                    <ForgeTextField
                      type="number"
                      min={20}
                      max={2000}
                      value={settings.maxHistoryEntries}
                      onChange={(e) =>
                        patchSettings({
                          maxHistoryEntries: Math.max(
                            20,
                            Number(e.target.value) || 200
                          ),
                        })
                      }
                    />
                  </ForgeFieldLabel>

                  <div className="flex flex-col gap-[10px]">
                    <ForgeCheckbox
                      checked={settings.autoScrollLogs}
                      onChange={(v) => patchSettings({ autoScrollLogs: v })}
                      label={t(
                        "Rolagem automática no console de logs em tempo real",
                        "Auto-scroll live log console"
                      )}
                    />
                    <ForgeCheckbox
                      checked={settings.compactLogs}
                      onChange={(v) => patchSettings({ compactLogs: v })}
                      label={t(
                        "Espaçamento compacto entre linhas do console",
                        "Compact line spacing in log console"
                      )}
                    />
                  </div>
                </ForgeCard>
              )}
            </div>
          </section>
        )}

        {appearanceControls && categoryVisibility.appearance && (
          <section
            ref={(el) => {
              sectionRefs.current.appearance = el;
            }}
            className="flex flex-col gap-[16px]"
          >
            <div className="border-b border-[var(--divider)] pb-[10px]">
              <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {t("Aparência e acessibilidade", "Appearance & accessibility")}
              </h2>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                {t(
                  "Escala da interface, tamanho do texto e intensidade das animações. Salvo neste PC.",
                  "Interface scale, text size and animation intensity. Saved on this PC."
                )}
              </p>
            </div>
            <AppearanceSettingsSection
              controls={appearanceControls}
              showDensityCard={cardMatches.appearanceDensity}
              showScaleCard={cardMatches.appearanceScale}
              showMotionCard={cardMatches.appearanceMotion}
            />
          </section>
        )}

        {/* 3. NOTIFICAÇÕES E SONS */}
        {categoryVisibility.notifications && (
          <section
            ref={(el) => {
              sectionRefs.current.notifications = el;
            }}
            className="flex flex-col gap-[16px]"
          >
            <div className="border-b border-[var(--divider)] pb-[10px]">
              <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {t("Notificações e sons", "Notifications & sounds")}
              </h2>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                {t(
                  "Personalize como o aplicativo avisa quando etapas e builds terminam: mensagem com som, só mensagem, só som ou tudo desligado.",
                  "Customize how the app alerts you when stages and builds complete: banner with sound, banner only, sound only, or off."
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
              {cardMatches.notifMode && (
                <ForgeCard className="flex flex-col gap-[16px]">
                  <div>
                    <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                      {t(
                        "Comportamento das notificações",
                        "Notification behavior"
                      )}
                    </h3>
                    <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[3px]">
                      {t(
                        "Escolha exatamente o tipo de alerta que deseja receber ao concluir etapas ou pipelines.",
                        "Choose the exact type of alert you want when stages or pipelines finish."
                      )}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-[12px]">
                    {(
                      [
                        {
                          id: "banner_and_sound" as NotificationMode,
                          icon: Bell,
                          title: t("Mensagem e som", "Banner & sound"),
                          desc: t(
                            "Mostra o alerta visual e toca o aviso sonoro.",
                            "Shows the visual toast and plays the chime."
                          ),
                        },
                        {
                          id: "banner_only" as NotificationMode,
                          icon: MessageSquare,
                          title: t("Somente mensagem", "Banner only"),
                          desc: t(
                            "Exibe apenas o card visual de forma silenciosa.",
                            "Displays only the visual card silently."
                          ),
                        },
                        {
                          id: "sound_only" as NotificationMode,
                          icon: Volume2,
                          title: t("Somente som", "Sound only"),
                          desc: t(
                            "Toca apenas o som ao finalizar, sem popup.",
                            "Plays only the completion sound, no popup."
                          ),
                        },
                        {
                          id: "off" as NotificationMode,
                          icon: BellOff,
                          title: t("Desativadas", "Disabled"),
                          desc: t(
                            "Nenhum som ou mensagem será disparado.",
                            "No sounds or banners will be triggered."
                          ),
                        },
                      ] as const
                    ).map((opt) => {
                      const active = resolvedNotificationMode === opt.id;
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleChangeNotificationMode(opt.id)}
                          className={`rounded-[12px] border p-[14px] flex flex-col gap-[8px] text-left cursor-pointer transition-all ${
                            active
                              ? "forge-card-highlighted"
                              : "bg-[var(--fill-secondary)] border-[var(--divider)] hover:border-[var(--label-secondary)]/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-[8px]">
                            <span
                              className={`h-[30px] w-[30px] rounded-[9px] flex items-center justify-center ${
                                active
                                  ? "forge-tab-active text-[var(--profile-ink)]"
                                  : "bg-[var(--fill-tertiary)] text-[var(--label-secondary)]"
                              }`}
                            >
                              <Icon className="w-[15px] h-[15px]" />
                            </span>
                            {active && (
                              <ForgeStatusBadge tone="accent">
                                {t("Ativo", "Active")}
                              </ForgeStatusBadge>
                            )}
                          </div>
                          <div>
                            <p className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] m-0">
                              {opt.title}
                            </p>
                            <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[3px]">
                              {opt.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </ForgeCard>
              )}

              {cardMatches.notifSoundTriggers && (
                <ForgeCard className="flex flex-col gap-[16px]">
                  <div className="flex items-center justify-between gap-[12px] flex-wrap">
                    <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                      {t("Timbre sonoro, volume e etapas", "Sound preset, volume & stages")}
                    </h3>
                    <ForgeStatusBadge tone="neutral">
                      {soundVolume}%
                    </ForgeStatusBadge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-[14px] items-end">
                    <ForgeFieldLabel label={t("Estilo do som", "Sound style")}>
                      <ForgeSelect
                        value={soundPreset}
                        disabled={resolvedNotificationMode === "off"}
                        onChange={(e) => {
                          const nextPreset = e.target
                            .value as NotificationSoundPreset;
                          patchAndPersist({
                            notificationSoundPreset: nextPreset,
                          });
                          void playNotificationSound(
                            "success",
                            nextPreset,
                            soundVolume
                          );
                        }}
                      >
                        <option value="chime">
                          {t("Cristal Studio (Chime)", "Studio Crystal (Chime)")}
                        </option>
                        <option value="pulse">
                          {t("Pulso Moderno", "Modern Pulse")}
                        </option>
                        <option value="bell">
                          {t("Sino Harmônico", "Harmonic Bell")}
                        </option>
                        <option value="synth">
                          {t("Sintetizador Suave", "Warm Synth")}
                        </option>
                      </ForgeSelect>
                    </ForgeFieldLabel>

                    <ForgeFieldLabel
                      label={t("Volume do som", "Notification volume")}
                    >
                      <div className="h-[40px] rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-input)] px-[14px] flex items-center gap-[10px]">
                        <Volume2 className="w-[15px] h-[15px] text-[var(--label-secondary)] shrink-0" />
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          disabled={resolvedNotificationMode === "off"}
                          value={soundVolume}
                          onChange={(e) =>
                            patchSettings({
                              notificationVolume: Number(e.target.value),
                            })
                          }
                          onMouseUp={() => onSaveSettingsNow(settings)}
                          className="w-full accent-[var(--profile-accent)] cursor-pointer disabled:opacity-40"
                        />
                      </div>
                    </ForgeFieldLabel>
                  </div>

                  <div className="flex flex-col gap-[10px] border-t border-[var(--divider)] pt-[14px]">
                    <ForgeCheckbox
                      checked={settings.notifyOnStageComplete ?? true}
                      disabled={resolvedNotificationMode === "off"}
                      onChange={(v) =>
                        patchAndPersist({ notifyOnStageComplete: v })
                      }
                      label={t(
                        "Tocar som discreto ao finalizar cada etapa intermediária (Git Sync, Build, ZIP)",
                        "Play subtle cue when each intermediate stage completes (Git Sync, Build, ZIP)"
                      )}
                    />
                    <ForgeCheckbox
                      checked={settings.notifyOnSuccess ?? true}
                      disabled={resolvedNotificationMode === "off"}
                      onChange={(v) => patchAndPersist({ notifyOnSuccess: v })}
                      label={t(
                        "Notificar ao concluir a execução completa com sucesso",
                        "Notify when the pipeline finishes successfully"
                      )}
                    />
                    <ForgeCheckbox
                      checked={settings.notifyOnFailure ?? true}
                      disabled={resolvedNotificationMode === "off"}
                      onChange={(v) => patchAndPersist({ notifyOnFailure: v })}
                      label={t(
                        "Notificar quando ocorrer falha na compilação ou envio",
                        "Notify when a build or upload fails"
                      )}
                    />
                    <ForgeCheckbox
                      checked={settings.notifySoundWhenFocused ?? true}
                      disabled={
                        resolvedNotificationMode === "off" ||
                        resolvedNotificationMode === "banner_only"
                      }
                      onChange={(v) =>
                        patchAndPersist({ notifySoundWhenFocused: v })
                      }
                      label={t(
                        "Tocar som mesmo quando a janela principal estiver aberta em primeiro plano",
                        "Play sound even when the main window is focused"
                      )}
                    />
                    <ForgeCheckbox
                      checked={settings.notifyBannerWhenFocused ?? false}
                      disabled={
                        resolvedNotificationMode === "off" ||
                        resolvedNotificationMode === "sound_only"
                      }
                      onChange={(v) =>
                        patchAndPersist({ notifyBannerWhenFocused: v })
                      }
                      label={t(
                        "Exibir popup na bandeja mesmo com a janela principal em foco",
                        "Show tray popup banner even when the main window is focused"
                      )}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-[10px] pt-[4px]">
                    <ForgeButton
                      size="sm"
                      onClick={() =>
                        void playNotificationSound(
                          "stage",
                          soundPreset,
                          soundVolume
                        )
                      }
                    >
                      <Play className="w-[13px] h-[13px]" />
                      {t("Ouvir som de etapa", "Preview stage sound")}
                    </ForgeButton>
                    <ForgeButton
                      size="sm"
                      onClick={() =>
                        void playNotificationSound(
                          "success",
                          soundPreset,
                          soundVolume
                        )
                      }
                    >
                      <Play className="w-[13px] h-[13px]" />
                      {t("Ouvir som de conclusão", "Preview completion sound")}
                    </ForgeButton>
                    <ForgeButton
                      size="sm"
                      variant="primary"
                      disabled={resolvedNotificationMode === "off"}
                      onClick={() => void handleTestBannerAndSound()}
                    >
                      {t("Testar comportamento atual", "Test current behavior")}
                    </ForgeButton>
                  </div>
                </ForgeCard>
              )}
            </div>
          </section>
        )}

        {/* 4. BANDEJA DO WINDOWS E INICIALIZAÇÃO */}
        {categoryVisibility.tray && (
          <section
            ref={(el) => {
              sectionRefs.current.tray = el;
            }}
            className="flex flex-col gap-[16px]"
          >
            <div className="border-b border-[var(--divider)] pb-[10px]">
              <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {t(
                  "Bandeja do Windows e inicialização",
                  "Windows tray & startup"
                )}
              </h2>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                {t(
                  "Controle como o aplicativo opera em segundo plano e o que acontece ao fechar a janela.",
                  "Control how the app runs in the background and what happens when closing the window."
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
              {cardMatches.trayClose && (
                <ForgeCard className="flex flex-col gap-[16px]">
                  <div>
                    <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                      {t("Ao clicar em fechar (×)", "When clicking close (×)")}
                    </h3>
                    <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[3px]">
                      {t(
                        "Se houver build ativa, o aplicativo sempre confirma antes de interromper.",
                        "If a build is active, the app always confirms before interrupting."
                      )}
                    </p>
                  </div>

                  <div className="flex flex-col gap-[12px]">
                    <TrayRadioOption
                      selected={(settings.closeBehavior || "ask") === "ask"}
                      label={t("Perguntar sempre", "Always ask")}
                      description={t(
                        "Exibe o diálogo com as opções de minimizar ou encerrar.",
                        "Shows the dialog with options to minimize or quit."
                      )}
                      onSelect={() =>
                        patchAndPersist({ closeBehavior: "ask" as CloseBehavior })
                      }
                    />
                    <TrayRadioOption
                      selected={settings.closeBehavior === "tray"}
                      label={t("Minimizar para a bandeja", "Minimize to tray")}
                      description={t(
                        "Mantém o aplicativo disponível perto do relógio do Windows.",
                        "Keeps the app available near the Windows system clock."
                      )}
                      onSelect={() =>
                        patchAndPersist({
                          closeBehavior: "tray" as CloseBehavior,
                        })
                      }
                    />
                    <TrayRadioOption
                      selected={settings.closeBehavior === "exit"}
                      label={t("Encerrar o aplicativo", "Quit application")}
                      description={t(
                        "Fecha completamente quando não há tarefas em execução.",
                        "Exits completely when no tasks are running."
                      )}
                      onSelect={() =>
                        patchAndPersist({
                          closeBehavior: "exit" as CloseBehavior,
                        })
                      }
                    />
                  </div>

                  <div className="border-t border-[var(--divider)] pt-[12px]">
                    <ForgeCheckbox
                      checked={settings.confirmBeforeExitWhileRunning !== false}
                      onChange={(v) =>
                        patchAndPersist({ confirmBeforeExitWhileRunning: v })
                      }
                      label={t(
                        "Exigir confirmação antes de encerrar durante tarefa em andamento",
                        "Require confirmation before exiting while a task is running"
                      )}
                    />
                  </div>
                </ForgeCard>
              )}

              {cardMatches.trayStartup && (
                <ForgeCard className="flex flex-col gap-[18px]">
                  <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                    {t(
                      "Inicialização com o sistema",
                      "System startup"
                    )}
                  </h3>

                  <div className="flex items-center justify-between gap-[14px]">
                    <div className="flex flex-col gap-[3px] flex-1 min-w-0">
                      <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
                        {t("Iniciar com o Windows", "Launch with Windows")}
                      </span>
                      <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
                        {t(
                          "Inicia automaticamente após entrar na sua conta do Windows.",
                          "Starts automatically after signing in to Windows."
                        )}
                      </span>
                    </div>
                    <ForgeSwitch
                      checked={Boolean(settings.launchOnStartup)}
                      onChange={(v) => patchAndPersist({ launchOnStartup: v })}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-[14px]">
                    <div className="flex flex-col gap-[3px] flex-1 min-w-0">
                      <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
                        {t("Iniciar recolhido na bandeja", "Start minimized in tray")}
                      </span>
                      <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
                        {t(
                          "Abre silenciosamente em segundo plano sem exibir a janela principal.",
                          "Starts quietly in the background without opening the main window."
                        )}
                      </span>
                    </div>
                    <ForgeSwitch
                      checked={Boolean(settings.startInTray)}
                      onChange={(v) => patchAndPersist({ startInTray: v })}
                    />
                  </div>

                  <ForgeCallout tone="accent">
                    {t(
                      "Pelo menu da bandeja você pode alternar de perfil rapidamente e disparar Git Sync, Build Unreal, envio Steam ou a pipeline completa.",
                      "From the tray menu you can switch profiles quickly and trigger Git Sync, Unreal Build, Steam upload, or the full pipeline."
                    )}
                  </ForgeCallout>
                </ForgeCard>
              )}
            </div>
          </section>
        )}

        {/* 5. AMBIENTE UNREAL E IDES */}
        {categoryVisibility.env && (
          <section
            ref={(el) => {
              sectionRefs.current.env = el;
            }}
            className="flex flex-col gap-[16px]"
          >
            <div className="border-b border-[var(--divider)] pb-[10px]">
              <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {t("Ambiente Unreal, C++ e IDEs", "Unreal environment, C++ & IDEs")}
              </h2>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                {t(
                  "Compilação automática de módulos C++, instalações da Unreal Engine e editores de código nesta estação.",
                  "Automatic C++ module compilation, Unreal Engine installations, and code editors on this workstation."
                )}
              </p>
            </div>

            {cardMatches.envCppAuto && (
              <ForgeCard className="flex items-center justify-between gap-[16px]">
                <div className="flex flex-col gap-[4px] min-w-0">
                  <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                    {t(
                      "Compilar C++ automaticamente ao abrir no Unreal Editor",
                      "Auto-compile C++ when launching Unreal Editor"
                    )}
                  </h3>
                  <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
                    {t(
                      "Ideal para quem não usa Visual Studio ou Rider: ao clicar no ícone da Unreal no Hub, verifica se há alterações em Source/ mais recentes que os binários do Editor e compila via Build.bat automaticamente mostrando o progresso no card.",
                      "Ideal for teammates without Visual Studio or Rider: clicking the Unreal icon on the Hub checks for Source/ changes newer than Editor binaries and compiles via Build.bat automatically with inline card progress."
                    )}
                  </p>
                </div>
                <ForgeSwitch
                  checked={settings.autoCompileCppOnEditorLaunch !== false}
                  onChange={(v) =>
                    patchAndPersist({ autoCompileCppOnEditorLaunch: v })
                  }
                />
              </ForgeCard>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
              {cardMatches.envEngines && (
                <ForgeCard className="flex flex-col gap-[14px]">
                  <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                    {t(
                      `Engines Unreal disponíveis (${engines.length})`,
                      `Available Unreal Engines (${engines.length})`
                    )}
                  </h3>
                  <div className="flex flex-col gap-[8px] max-h-[190px] overflow-y-auto pr-[4px]">
                    {engines.map((e) => (
                      <ForgeKeyValue
                        key={e.installDir}
                        label={`UE ${e.version}${
                          e.source === "custom" ? " (Manual)" : ""
                        }`}
                        value={e.installDir}
                      />
                    ))}
                    {engines.length === 0 && (
                      <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0">
                        {t(
                          "Nenhuma Unreal Engine detectada automaticamente.",
                          "No Unreal Engine installation detected automatically."
                        )}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-[10px] pt-[4px]">
                    <ForgeButton
                      disabled={rescanning}
                      onClick={onRescanEnvironment}
                    >
                      {rescanning
                        ? t("Detectando…", "Scanning…")
                        : t("Detectar instalações", "Detect installations")}
                    </ForgeButton>
                    <ForgeButton onClick={() => void handleAddManualEngine()}>
                      {t("Adicionar manualmente", "Add manually")}
                    </ForgeButton>
                  </div>
                </ForgeCard>
              )}

              {cardMatches.envIdes && (
                <ForgeCard className="flex flex-col gap-[14px]">
                  <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                    {t(
                      `IDEs e atalhos (${ides.length})`,
                      `IDEs & shortcuts (${ides.length})`
                    )}
                  </h3>
                  <div className="flex flex-col gap-[8px]">
                    {ides.map((ide) => (
                      <ForgeKeyValue
                        key={ide.id}
                        label={ide.name}
                        value={
                          ide.detected
                            ? t("Detectada", "Detected")
                            : t("Personalizada", "Custom")
                        }
                      />
                    ))}
                  </div>

                  <div className="border-t border-[var(--divider)] pt-[12px] flex flex-col gap-[10px]">
                    <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-secondary)]">
                      {t(
                        "Cadastrar IDE personalizada",
                        "Register custom IDE"
                      )}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
                      <ForgeTextField
                        value={customIdeName}
                        onChange={(e) => setCustomIdeName(e.target.value)}
                        placeholder={t(
                          "Nome (ex: Rider / Neovim)",
                          "Name (e.g. Rider / Neovim)"
                        )}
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
                      placeholder={t(
                        "Caminho do executável .exe",
                        "Executable path (.exe)"
                      )}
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
              )}
            </div>
          </section>
        )}

        {/* 6. INTEGRAÇÕES E SEGURANÇA */}
        {categoryVisibility.integrations && (
          <section
            ref={(el) => {
              sectionRefs.current.integrations = el;
            }}
            className="flex flex-col gap-[16px]"
          >
            <div className="border-b border-[var(--divider)] pb-[10px]">
              <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {t("Integrações e segurança", "Integrations & security")}
              </h2>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                {t(
                  "Diretórios globais padrão e credenciais protegidas pelo cofre criptografado DPAPI do Windows.",
                  "Global default directories and credentials protected by the Windows DPAPI encrypted vault."
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
              {cardMatches.integPaths && (
                <ForgeCard className="flex flex-col gap-[14px]">
                  <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                    {t(
                      "Caminhos padrão e Steamworks SDK",
                      "Default paths & Steamworks SDK"
                    )}
                  </h3>

                  <ForgeFieldLabel
                    label={t("Steamworks SDK padrão", "Default Steamworks SDK")}
                  >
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

                  <ForgeFieldLabel
                    label={t(
                      "Diretório raiz padrão de builds",
                      "Default builds root directory"
                    )}
                  >
                    <ForgeTextField
                      value={settings.defaultBuildsRoot}
                      onChange={(e) =>
                        patchSettings({ defaultBuildsRoot: e.target.value })
                      }
                      actionLabel={t("Procurar…", "Browse…")}
                      onAction={() => void handleBrowseDefaultBuilds()}
                    />
                  </ForgeFieldLabel>

                  <OutputChannelsField
                    channels={settings.outputChannels}
                    onChange={(outputChannels) => patchSettings({ outputChannels })}
                  />

                  <ForgeFieldLabel
                    label={t(
                      "Diretório raiz de Git Worktrees",
                      "Default Git Worktrees root"
                    )}
                  >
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
              )}

              {cardMatches.integPaths && (
                <StorageTargetsSection
                  targets={settings.storageTargets ?? []}
                  onChange={(storageTargets) => patchSettings({ storageTargets })}
                />
              )}

              {cardMatches.integSecurity && (
                <ForgeCard className="flex flex-col gap-[14px]">
                  <div className="flex items-center justify-between gap-[10px] flex-wrap">
                    <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                      GitHub PAT & Windows DPAPI
                    </h3>
                    <ForgeStatusBadge
                      tone={
                        globalSecretsStatus.hasGithubPat ? "green" : "neutral"
                      }
                    >
                      {globalSecretsStatus.hasGithubPat
                        ? t("Salvo no DPAPI", "Stored in DPAPI")
                        : t("Opcional", "Optional")}
                    </ForgeStatusBadge>
                  </div>

                  <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
                    {t(
                      "Tokens GitHub, senhas Steamworks e chaves Pak ficam isolados com CryptProtectData no usuário Windows atual e nunca saem em arquivos exportados.",
                      "GitHub tokens, Steamworks passwords, and Pak keys stay isolated via CryptProtectData on the current Windows user and are never written to exported files."
                    )}
                  </p>

                  <ForgeFieldLabel
                    label={t(
                      "Personal Access Token (repositórios privados)",
                      "Personal Access Token (private repositories)"
                    )}
                  >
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
                    <div className="flex flex-wrap items-center gap-[10px] pt-[2px]">
                      <ForgeButton
                        size="sm"
                        onClick={() => onSaveGithubPat("")}
                      >
                        {t("Remover token GitHub", "Remove GitHub token")}
                      </ForgeButton>
                    </div>
                  )}
                </ForgeCard>
              )}
            </div>
          </section>
        )}

        {categoryVisibility.mcp && (
          <section
            ref={(el) => {
              sectionRefs.current.mcp = el;
            }}
            className="flex flex-col gap-[16px]"
          >
            <div className="border-b border-[var(--divider)] pb-[10px]">
              <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {t("MCP e assistentes de IA", "MCP & AI assistants")}
              </h2>
              <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                {t(
                  "Conecte Claude, Codex, Cursor, Gemini ou outro cliente MCP ao Unreal Build Studio.",
                  "Connect Claude, Codex, Cursor, Gemini or any other MCP client to Unreal Build Studio."
                )}
              </p>
            </div>
            <McpSettingsSection
              enabled={settings.mcp?.enabled ?? false}
              onToggle={(enabled) => patchAndPersist({ mcp: { ...settings.mcp, enabled } })}
              trustedRunProfiles={(settings.mcp?.trustedRunProfileIds ?? []).map((id) => ({
                id,
                name: profiles.find((p) => p.id === id)?.name ?? null,
              }))}
              onRevokeRunTrust={(id) =>
                patchAndPersist({
                  mcp: {
                    enabled: settings.mcp?.enabled ?? false,
                    trustedRunProfileIds: (settings.mcp?.trustedRunProfileIds ?? []).filter((x) => x !== id),
                  },
                })
              }
              showServerCard={cardMatches.mcpServer}
              showClientsCard={cardMatches.mcpClients}
            />
          </section>
        )}

        {/* 7. ATUALIZAÇÕES, PATCH NOTES E DIAGNÓSTICO */}
        {categoryVisibility.updates &&
          (() => {
            const snap = updaterSnapshot;
            const configured =
              snap?.updaterConfigured ??
              Boolean(updateStatus?.updaterConfigured);
            const phase = snap?.phase ?? (configured ? "idle" : "unconfigured");
            const isChecking = phase === "checking" || manualBusy;
            const isDownloading = phase === "downloading";
            const isInstalling = phase === "installing";
            const isReady = phase === "ready";
            const isAvailable = phase === "available";
            const autoCheckAndDownload =
              settings.autoCheckUpdates !== false &&
              settings.autoDownloadUpdates !== false;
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
              <section
                ref={(el) => {
                  sectionRefs.current.updates = el;
                }}
                className="flex flex-col gap-[16px]"
              >
                <div className="border-b border-[var(--divider)] pb-[10px]">
                  <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                    {t(
                      "Atualizações, Patch Notes e diagnóstico",
                      "Updates, Patch Notes & diagnostics"
                    )}
                  </h2>
                  <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                    {t(
                      "Mantenha o aplicativo atualizado via GitHub Releases e consulte as novidades formatadas em Markdown.",
                      "Keep the app updated via GitHub Releases and read formatted Markdown release notes."
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
                  {cardMatches.updatesAuto && (
                    <ForgeCard className="flex flex-col gap-[14px]">
                      <div className="flex items-center justify-between gap-[10px]">
                        <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                          {t(
                            "Atualizações automáticas",
                            "Automatic updates"
                          )}
                        </h3>
                        <ForgeStatusBadge tone={configured ? "green" : "accent"}>
                          v
                          {snap?.currentVersion ||
                            updateStatus?.currentVersion ||
                            "1.1.0"}
                        </ForgeStatusBadge>
                      </div>

                      <ForgeFieldLabel
                        label={t("Canal de releases", "Release channel")}
                      >
                        <ForgeSelect
                          value={settings.updateChannel || "stable"}
                          onChange={(e) =>
                            patchAndPersist({
                              updateChannel: e.target.value as UpdateChannel,
                            })
                          }
                        >
                          <option value="stable">
                            {t(
                              "Estável (Releases e hotfixes)",
                              "Stable (Releases and hotfixes)"
                            )}
                          </option>
                          <option value="beta">
                            {t(
                              "Beta (pré-lançamentos)",
                              "Beta (pre-releases)"
                            )}
                          </option>
                        </ForgeSelect>
                      </ForgeFieldLabel>

                      <div className="flex flex-col gap-[12px] pt-[6px] border-t border-[var(--divider)]">
                        <div className="flex items-center justify-between gap-[12px]">
                          <div className="flex flex-col gap-[2px] flex-1 min-w-0">
                            <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
                              {t(
                                "Verificar e baixar automaticamente",
                                "Check and download automatically"
                              )}
                            </span>
                            <span className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                              {t(
                                "Baixa em segundo plano quando o aplicativo está ocioso.",
                                "Downloads in the background when the app is idle."
                              )}
                            </span>
                          </div>
                          <ForgeSwitch
                            checked={autoCheckAndDownload}
                            onChange={(v) =>
                              patchAndPersist({
                                autoCheckUpdates: v,
                                autoDownloadUpdates: v,
                              })
                            }
                          />
                        </div>

                        <div className="flex items-center justify-between gap-[12px]">
                          <div className="flex flex-col gap-[2px] flex-1 min-w-0">
                            <span className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)]">
                              {t(
                                "Instalar atualização ao sair",
                                "Install update on exit"
                              )}
                            </span>
                            <span className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                              {t(
                                "Aplica o pacote ao fechar e exibe as Patch Notes na próxima abertura.",
                                "Applies the update on exit and shows Patch Notes on the next launch."
                              )}
                            </span>
                          </div>
                          <ForgeSwitch
                            checked={autoInstallOnExit}
                            onChange={(v) =>
                              patchAndPersist({ autoInstallOnExit: v })
                            }
                          />
                        </div>
                      </div>

                      {isDownloading && (
                        <div className="flex flex-col gap-[6px]">
                          <div className="flex items-center justify-between text-[12px] leading-[15px] text-[var(--label-secondary)]">
                            <span>
                              {t(
                                `Baixando ${snap?.availableVersion || ""}…`,
                                `Downloading ${snap?.availableVersion || ""}…`
                              )}
                            </span>
                            <span className="tabular-nums">
                              {snap?.progressPercent ?? 0}%
                            </span>
                          </div>
                          <div className="h-[6px] w-full rounded-full bg-[var(--fill-tertiary)] overflow-hidden">
                            <div
                              className="h-full rounded-full forge-progress-gradient transition-all duration-200"
                              style={{
                                width: `${Math.max(
                                  4,
                                  snap?.progressPercent ?? 0
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-[10px] pt-[2px]">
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
                            ? t(
                                "Instalando e reiniciando…",
                                "Installing and restarting…"
                              )
                            : isReady
                            ? isRunning
                              ? t(
                                  "Atualização pronta (aguardando build)",
                                  "Update ready (waiting for build)"
                                )
                              : t(
                                  `Reiniciar e atualizar (${
                                    snap?.availableVersion || ""
                                  })`,
                                  `Restart & update (${
                                    snap?.availableVersion || ""
                                  })`
                                )
                            : isAvailable
                            ? t(
                                `Baixar e atualizar (${
                                  snap?.availableVersion || ""
                                })`,
                                `Download & update (${
                                  snap?.availableVersion || ""
                                })`
                              )
                            : t(
                                "Verificar atualizações agora",
                                "Check for updates now"
                              )}
                        </ForgeButton>

                        <ForgeButton
                          onClick={() =>
                            void openUrl(`${currentRepoUrl.replace(/\/$/, "")}/releases`)
                          }
                        >
                          {t("GitHub Releases ↗", "GitHub Releases ↗")}
                        </ForgeButton>
                      </div>

                      {snap?.isHotfix && snap.availableVersion && (
                        <div className="flex items-center gap-[8px] flex-wrap">
                          <ForgeStatusBadge tone="cyan">
                            {t(
                              `HOTFIX · ${snap.availableVersion}`,
                              `HOTFIX · ${snap.availableVersion}`
                            )}
                          </ForgeStatusBadge>
                          <span className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                            {t(
                              "Correção rápida e pequena, aplicada sem mudar a versão principal.",
                              "Small, quick fix applied without changing the main version."
                            )}
                          </span>
                        </div>
                      )}

                      {statusMessage && (
                        <ForgeCallout tone={calloutTone}>
                          {statusMessage}
                        </ForgeCallout>
                      )}
                    </ForgeCard>
                  )}

                  {cardMatches.updatesDiagnostics && (
                    <ForgeCard className="flex flex-col gap-[14px]">
                      <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                        {t(
                          "Novidades da versão e diagnóstico",
                          "Release notes & diagnostics"
                        )}
                      </h3>
                      <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
                        {t(
                          "Toda vez que o aplicativo é atualizado, a janela de Patch Notes exibe automaticamente o Markdown oficial da Release na primeira abertura.",
                          "Whenever the app updates, the Patch Notes modal automatically renders the official Release Markdown on first launch."
                        )}
                      </p>

                      <div className="flex flex-col gap-[8px]">
                        <ForgeKeyValue
                          label={t("Fonte de Patch Notes", "Patch Notes source")}
                          value="GitHub Release (.md) + CHANGELOG.md"
                        />
                        <ForgeKeyValue
                          label={t(
                            "Workflow de publicação",
                            "Release workflow"
                          )}
                          value=".github/workflows/release.yml"
                        />
                        {snap?.lastCheckedAt && (
                          <ForgeKeyValue
                            label={t("Última verificação", "Last checked")}
                            value={new Date(snap.lastCheckedAt).toLocaleString(
                              lang === "en" ? "en-US" : "pt-BR"
                            )}
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-[10px] pt-[4px]">
                        {onOpenPatchNotes && (
                          <ForgeButton
                            variant="secondary"
                            onClick={onOpenPatchNotes}
                          >
                            <Sparkles className="w-[14px] h-[14px] text-[var(--profile-ink)]" />
                            {t("Ver Patch Notes (.md)", "View Patch Notes (.md)")}
                          </ForgeButton>
                        )}
                        {onReopenWelcome && (
                          <ForgeButton
                            variant="secondary"
                            onClick={onReopenWelcome}
                          >
                            {t("Rever boas-vindas", "Replay welcome")}
                          </ForgeButton>
                        )}
                        <ForgeButton onClick={() => onNavigate("advanced")}>
                          {t(
                            "Parâmetros avançados UAT →",
                            "Advanced UAT flags →"
                          )}
                        </ForgeButton>
                      </div>
                    </ForgeCard>
                  )}
                </div>
              </section>
            );
          })()}
      </ElasticScrollArea>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t(
          "CONFIGURAÇÕES GLOBAIS",
          "GLOBAL SETTINGS"
        )}`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>
          {t("Voltar à Visão geral", "Back to Overview")}
        </ForgeButton>
        <ForgeButton
          variant="primary"
          onClick={() => onSaveSettingsNow(settings)}
        >
          {t("Salvar alterações", "Save changes")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

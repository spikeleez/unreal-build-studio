import React, { useEffect, useMemo, useState } from "react";
import {
  getCachedRepoConfig,
  setCachedRepoConfig,
  warmBranchesInBackground,
} from "../app/services/fastCache";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FolderOpen,
  GitBranch,
  Loader2,
  Package,
  Play,
  Rocket,
  RotateCcw,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { api } from "../api/tauri";
import { BranchSwitcherPopover } from "../components/BranchSwitcherPopover";
import {
  BrandIconSteamMono,
  BrandIconUnreal,
  PlatformBrandIcon,
} from "../components/BrandIcons";
import {
  ForgeButton,
  ForgeCard,
  ForgeFooterBar,
  ForgeStatusBadge,
  ForgeSwitch,
  type ScreenId,
} from "../components/ForgeUI";
import { AnimatePresence, motion } from "motion/react";
import { ForgeOptionMenu, type ForgeOptionMenuItem } from "../components/ForgeOptionMenu";
import { useMotionTokens } from "../components/motion/MotionPreference";
import { useI18n } from "../i18n";
import type {
  BuildConfiguration,
  BuildProfile,
  EngineInstallation,
  GitBranchPullResult,
  GitRepoStatus,
  GlobalSettings,
  PipelineActionMode,
  ProjectInspection,
  ProjectRepoConfigStatus,
  SteamSdkInfo,
} from "../types/models";
import { OutputStructureConfigurator } from "../components/OutputStructureConfigurator";
import { ProjectCoverCard } from "../components/ProjectCoverCard";
import { formatReadablePath } from "../utils/outputPattern";
import { resolveSingleProjectCoverPalette } from "../utils/projectCover";
import {
  findLocalBranchInfo,
  resolveEngineForProfile,
  resolveTargetBranchDisplay,
} from "../utils/format";
import {
  ConfigVariantOptions,
  VARIANTS_FOLDER_NAME,
  getSelectedConfigVariant,
  resolveConfigVariantSelectValue,
  withConfigVariant,
} from "../components/ConfigVariants";

export type PlatformWorkflowMode = "full_pipeline" | "unreal_only" | "steam_only";

const PLATFORMS: {
  id: "Win64" | "Android" | "Linux";
  label: string;
  chip: string;
  subtitle: string;
}[] = [
  { id: "Win64", label: "Windows", chip: "Win64", subtitle: "Windows (Win64)" },
  { id: "Android", label: "Android", chip: "Android", subtitle: "Android (ASTC / APK / AAB)" },
  { id: "Linux", label: "Linux", chip: "Linux", subtitle: "Linux (x64)" },
];

const CONFIGURATIONS: BuildConfiguration[] = [
  "Shipping",
  "Development",
  "DebugGame",
  "Test",
];

function getParentDir(filePath: string): string {
  const clean = filePath.trim().replace(/\//g, "\\");
  const idx = clean.lastIndexOf("\\");
  return idx >= 0 ? clean.slice(0, idx) : clean;
}

export const PlatformBuildView: React.FC<{
  profile: BuildProfile;
  profiles?: BuildProfile[];
  settings: GlobalSettings;
  engines: EngineInstallation[];
  inspection: ProjectInspection | null;
  gitStatus: GitRepoStatus | null;
  sdkInfo: SteamSdkInfo | null;
  previewRootDir: string;
  previewGroupDir: string | null;
  previewOutDir: string;
  previewZipPath: string;
  existingUploadDir: string | null;
  isRunning: boolean;
  pullingBranch: string | null;
  onChangeProfile: (p: BuildProfile) => void;
  onChangeExistingUploadDir: (dir: string | null) => void;
  onSelectBranch: (branchName: string) => Promise<boolean>;
  onPullBranch: (branchName: string) => Promise<GitBranchPullResult | null>;
  onBackToHub: () => void;
  onNavigate: (s: ScreenId) => void;
  onStartPipeline: (mode: PipelineActionMode) => Promise<void>;
  onResetToRepo: (presetName: string | null) => Promise<BuildProfile | null>;
  onSaveToRepo: () => Promise<ProjectRepoConfigStatus | null>;
  onExportConfig: () => void;
  onShowToast: (msg: string) => void;
}> = ({
  profile,
  profiles,
  settings,
  engines,
  inspection,
  gitStatus,
  sdkInfo,
  previewRootDir,
  previewGroupDir,
  previewOutDir,
  previewZipPath,
  existingUploadDir,
  isRunning,
  pullingBranch,
  onChangeProfile,
  onChangeExistingUploadDir,
  onSelectBranch,
  onPullBranch,
  onBackToHub,
  onNavigate,
  onStartPipeline,
  onResetToRepo,
  onSaveToRepo,
  onExportConfig,
  onShowToast,
}) => {
  const { t } = useI18n();
  const [repoStatus, setRepoStatus] = useState<ProjectRepoConfigStatus | null>(() =>
    profile.uprojectPath.trim()
      ? getCachedRepoConfig(profile.id, profile.uprojectPath)
      : null
  );
  const [repoBusy, setRepoBusy] = useState(false);
  const [branchPopoverOpen, setBranchPopoverOpen] = useState(false);

  useEffect(() => {
    let active = true;
    if (!profile.uprojectPath.trim()) {
      setRepoStatus(null);
      return;
    }
    const cached = getCachedRepoConfig(profile.id, profile.uprojectPath);
    if (cached) setRepoStatus(cached);

    api
      .inspectProjectRepoConfig(profile)
      .then((res) => {
        if (active) {
          setCachedRepoConfig(profile.id, profile.uprojectPath, res);
          setRepoStatus(res);
        }
      })
      .catch(() => {
        if (active && !cached) setRepoStatus(null);
      });
    return () => {
      active = false;
    };
  }, [profile]);

  const initialWorkflow: PlatformWorkflowMode = profile.steamConfig.enabledInPipeline
    ? "full_pipeline"
    : "unreal_only";
  const [workflow, setWorkflow] = useState<PlatformWorkflowMode>(initialWorkflow);
  const showSteamPanel = workflow !== "unreal_only";
  const motionTokens = useMotionTokens();

  const uc = profile.unrealConfig;
  const oc = profile.outputConfig;
  const sc = profile.steamConfig;

  const activePlatform: "Win64" | "Android" | "Linux" =
    uc.platform === "Android" || uc.platform === "Linux" ? uc.platform : "Win64";

  const platformMeta =
    PLATFORMS.find((p) => p.id === activePlatform) ?? PLATFORMS[0];

  const resolvedEngine = useMemo(
    () =>
      resolveEngineForProfile(
        profile,
        engines,
        inspection?.engineAssociation || ""
      ),
    [profile, engines, inspection?.engineAssociation]
  );

  const projectDisplayName =
    inspection?.displayName || inspection?.projectName || profile.name;
  const projectDir =
    inspection?.projectDir || getParentDir(profile.uprojectPath) || "—";
  const configVariants = inspection?.configVariants ?? [];
  const selectedConfigVariant = getSelectedConfigVariant(profile);
  const branchDisplay = resolveTargetBranchDisplay(profile, gitStatus);
  const activeBranchInfo = findLocalBranchInfo(gitStatus, branchDisplay);
  const branchBehind = activeBranchInfo?.behind ?? 0;
  const gitRootDir = gitStatus?.repoRoot || (projectDir !== "—" ? projectDir : "");
  const canPullActiveBranch =
    Boolean(gitStatus?.isGitRepo) &&
    workflow !== "steam_only" &&
    profile.gitConfig.targetMode !== "commit" &&
    Boolean(branchDisplay) &&
    branchDisplay !== "HEAD" &&
    branchDisplay !== "default";
  const isPullingActiveBranch = Boolean(pullingBranch);

  const sdkReady = Boolean(sdkInfo?.valid);
  const hasUproject = profile.uprojectPath.trim().length > 0;
  const hasEngine = Boolean(resolvedEngine);
  const activeDepots = sc.depots.filter((d) => d.enabled);

  const effectiveUploadPath =
    existingUploadDir?.trim() || sc.contentRoot.trim() || previewOutDir || "";

  const canStart = useMemo(() => {
    if (isRunning) return false;
    if (workflow === "steam_only") {
      return sdkReady && Boolean(sc.appId.trim()) && Boolean(effectiveUploadPath);
    }
    if (workflow === "unreal_only") {
      return hasUproject && hasEngine;
    }
    return hasUproject && hasEngine && (!sc.enabledInPipeline || sdkReady);
  }, [
    isRunning,
    workflow,
    sdkReady,
    sc.appId,
    sc.enabledInPipeline,
    effectiveUploadPath,
    hasUproject,
    hasEngine,
  ]);

  const patchUc = (partial: Partial<BuildProfile["unrealConfig"]>) => {
    onChangeProfile({
      ...profile,
      unrealConfig: { ...uc, ...partial },
    });
  };

  const patchOc = (partial: Partial<BuildProfile["outputConfig"]>) => {
    onChangeProfile({
      ...profile,
      outputConfig: { ...oc, ...partial },
    });
  };

  const patchSc = (partial: Partial<BuildProfile["steamConfig"]>) => {
    onChangeProfile({
      ...profile,
      steamConfig: { ...sc, ...partial },
    });
  };

  const handleSelectWorkflow = (next: PlatformWorkflowMode) => {
    setWorkflow(next);
    if (next === "full_pipeline" && !sc.enabledInPipeline) {
      patchSc({ enabledInPipeline: true });
    } else if (next === "unreal_only" && sc.enabledInPipeline) {
      patchSc({ enabledInPipeline: false });
    }
  };

  const handlePickOutputRoot = async () => {
    const picked = await api.pickFolder(
      t("Selecionar pasta raiz de saída das builds", "Pick build output root folder"),
      oc.outputRootDir || settings.defaultBuildsRoot || undefined
    );
    if (picked) {
      patchOc({ outputRootDir: picked });
    }
  };

  const handlePickExistingBuild = async () => {
    const picked = await api.pickFolder(
      t(
        "Selecionar pasta da build pronta para envio à Steam",
        "Pick compiled build folder to upload to Steam"
      ),
      effectiveUploadPath || oc.outputRootDir || undefined
    );
    if (picked) {
      onChangeExistingUploadDir(picked);
    }
  };

  const handleTriggerStart = async () => {
    if (!canStart) {
      onShowToast(
        workflow === "steam_only"
          ? t(
              "Verifique Steam SDK, App ID e pasta da build existente antes de iniciar.",
              "Verify Steam SDK, App ID and build folder before starting."
            )
          : t(
              "Verifique o .uproject, Engine e Steam SDK antes de iniciar.",
              "Verify .uproject, Engine and Steam SDK before starting."
            )
      );
      return;
    }
    await onStartPipeline(workflow);
  };

  const targets = useMemo(() => {
    const discovered = (inspection?.targets || []).filter(
      (trg) => trg.targetType !== "Editor" && trg.targetType !== "Program"
    );
    if (discovered.length > 0) return discovered;
    const baseName = inspection?.projectName || "Game";
    return [{ name: baseName, targetType: "Game" }];
  }, [inspection?.targets, inspection?.projectName]);

  const preflightReady =
    hasUproject && hasEngine && (workflow === "unreal_only" || sdkReady);

  const workflowOptions: ForgeOptionMenuItem<PlatformWorkflowMode>[] = [
    {
      id: "full_pipeline",
      title: t("Build + Enviar para Steam", "Build + Upload to Steam"),
      description: t(
        `Git Sync → Compilar ${platformMeta.chip}${oc.createZip ? " → Compactar ZIP" : ""} → Upload Steam`,
        `Git Sync → Compile ${platformMeta.chip}${oc.createZip ? " → Compress ZIP" : ""} → Steam Upload`
      ),
      icon: <Rocket className="w-[17px] h-[17px]" />,
    },
    {
      id: "unreal_only",
      title: t("Somente Gerar Build", "Build Only"),
      description: t(
        "Compila e empacota localmente sem enviar para a Steam",
        "Compiles and packages locally without uploading to Steam"
      ),
      icon: <Package className="w-[17px] h-[17px]" />,
    },
    {
      id: "steam_only",
      title: t("Somente Enviar à Steam", "Upload to Steam Only"),
      description: t(
        "Envia uma build já compilada direto para os depots da Steam",
        "Uploads an already compiled build directly to Steam depots"
      ),
      icon: <BrandIconSteamMono className="w-[17px] h-[17px]" />,
    },
  ];

  const startBtnLabel =
    workflow === "full_pipeline"
      ? t("Iniciar Build + Enviar à Steam", "Start Build + Steam Upload")
      : workflow === "unreal_only"
      ? t(`Iniciar Build (${platformMeta.chip})`, `Start Build (${platformMeta.chip})`)
      : t("Iniciar Upload Steam", "Start Steam Upload");

  return (
    <div className="h-full flex flex-col min-w-0 overflow-hidden">
      {/* Top Back Row + Platform Switcher */}
      <div className="px-[40px] pt-[18px] pb-[20px] flex items-center justify-between gap-[16px] shrink-0">
        <div className="flex items-center gap-[12px] min-w-0">
          <button
            type="button"
            onClick={onBackToHub}
            className="h-[32px] px-[12px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] text-[12px] font-medium text-[var(--label-primary)] flex items-center gap-[6px] cursor-pointer transition-colors shrink-0"
          >
            <ArrowLeft className="w-[13px] h-[13px]" />
            {t("Voltar ao Hub", "Back to Hub")}
          </button>
          <span className="text-[11px] leading-[14px] uppercase tracking-[0.05em] text-[var(--label-secondary)] truncate">
            {t(
              `HUB  /  ${projectDisplayName}  /  PLATAFORMA ${platformMeta.label}`,
              `HUB  /  ${projectDisplayName}  /  PLATFORM ${platformMeta.label}`
            )}
          </span>
        </div>

        {/* Platform Segmented Switcher */}
        <div className="h-[36px] rounded-[11px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[3px] flex items-center gap-[3px] shrink-0">
          {PLATFORMS.map((plat) => {
            const active = activePlatform === plat.id;
            return (
              <button
                key={plat.id}
                type="button"
                onClick={() => patchUc({ platform: plat.id })}
                className={`h-full px-[11px] rounded-[8px] flex items-center gap-[6px] text-[12px] font-medium cursor-pointer transition-all ${
                  active
                    ? "bg-[var(--fill-primary)] text-[var(--label-primary)] font-semibold border border-[var(--profile-border)] shadow-sm"
                    : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                <PlatformBrandIcon platform={plat.id} className="w-[14px] h-[14px]" />
                <span>{plat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        {/* 01 · Workflow, Project Status & Actions */}
        <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--fill-secondary)] px-[14px] py-[10px] flex items-center justify-between gap-[12px] flex-wrap">
          <div className="flex items-center gap-[12px] min-w-0 flex-1 flex-wrap">
            <ProjectCoverCard
              thumbnailUrl={inspection?.thumbnailDataUrl}
              projectName={projectDisplayName}
              palette={resolveSingleProjectCoverPalette(profile, profiles)}
              size="sm"
            />
            <ForgeOptionMenu
              label={t("Workflow", "Workflow")}
              value={workflow}
              options={workflowOptions}
              onChange={handleSelectWorkflow}
              className="w-[260px] shrink-0"
            />

            <div className="flex items-center gap-[8px] flex-wrap min-w-0">
              <div className="relative flex items-center gap-[4px]">
                <button
                  type="button"
                  onMouseEnter={() => {
                    if (gitRootDir) warmBranchesInBackground(gitRootDir);
                  }}
                  onClick={() => {
                    if (gitStatus?.isGitRepo && gitRootDir) {
                      setBranchPopoverOpen((prev) => !prev);
                    } else {
                      onNavigate("source");
                    }
                  }}
                  title={
                    gitStatus?.isGitRepo
                      ? t(
                          "Trocar ou atualizar (pull) uma branch específica",
                          "Switch or pull a specific branch"
                        )
                      : projectDir
                  }
                  className="h-[26px] px-[9px] rounded-[7px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] flex items-center gap-[5px] text-[11.5px] font-mono text-[var(--label-primary)] cursor-pointer transition-colors"
                >
                  <GitBranch className="w-[12px] h-[12px] text-[var(--cyan)] shrink-0" />
                  <span className="max-w-[160px] truncate">{branchDisplay}</span>
                  {branchBehind > 0 && (
                    <span
                      className="inline-flex items-center gap-[1px] px-[4px] py-[0.5px] rounded bg-[rgba(255,214,10,0.16)] text-[10px] font-mono text-[var(--yellow)] shrink-0"
                      title={t(
                        `${branchBehind} commit(s) atrás do remoto`,
                        `${branchBehind} commit(s) behind remote`
                      )}
                    >
                      <ArrowDown className="w-[9px] h-[9px]" />
                      {branchBehind}
                    </span>
                  )}
                  {gitStatus?.isGitRepo && (
                    <ChevronDown className="w-[11px] h-[11px] text-[var(--label-secondary)] shrink-0" />
                  )}
                </button>

                {canPullActiveBranch && (
                  <button
                    type="button"
                    disabled={isRunning || isPullingActiveBranch}
                    onClick={() => void onPullBranch(branchDisplay)}
                    title={t(
                      `Fazer pull somente da branch "${branchDisplay}" (sem alterar outras branches)`,
                      `Pull only branch "${branchDisplay}" (without affecting other branches)`
                    )}
                    className={`h-[26px] px-[8px] rounded-[7px] border flex items-center gap-[4px] text-[11px] font-medium cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-default ${
                      branchBehind > 0
                        ? "border-[rgba(255,214,10,0.45)] bg-[rgba(255,214,10,0.14)] text-[var(--yellow)] hover:bg-[rgba(255,214,10,0.22)]"
                        : "border-[var(--divider)] bg-[var(--fill-primary)] text-[var(--label-secondary)] hover:bg-[var(--fill-hover)] hover:text-[var(--label-primary)]"
                    }`}
                  >
                    {isPullingActiveBranch ? (
                      <Loader2 className="w-[11px] h-[11px] animate-spin" />
                    ) : (
                      <ArrowDown className="w-[11px] h-[11px]" />
                    )}
                    <span>
                      {isPullingActiveBranch
                        ? t("Atualizando…", "Pulling…")
                        : branchBehind > 0
                        ? t(`Pull (${branchBehind})`, `Pull (${branchBehind})`)
                        : "Pull"}
                    </span>
                  </button>
                )}

                <AnimatePresence>
                  {branchPopoverOpen && gitRootDir && (
                    <BranchSwitcherPopover
                      projectDir={gitRootDir}
                      currentBranch={branchDisplay}
                      align="left"
                      onSelectBranch={onSelectBranch}
                      onPullBranch={onPullBranch}
                      onOpenSourceSettings={() => onNavigate("source")}
                      onClose={() => setBranchPopoverOpen(false)}
                      onShowToast={onShowToast}
                    />
                  )}
                </AnimatePresence>
              </div>
              <span className="h-[26px] px-[9px] rounded-[7px] border border-[var(--divider)] bg-[var(--fill-primary)] flex items-center gap-[5px] text-[11.5px] font-mono text-[var(--label-secondary)]">
                <BrandIconUnreal className="w-[12px] h-[12px]" />
                {resolvedEngine
                  ? resolvedEngine.version
                  : t("Engine não selecionada", "No engine selected")}
              </span>
              <ForgeStatusBadge tone={preflightReady ? "green" : "yellow"}>
                ●{" "}
                {preflightReady
                  ? t("Pronto", "Ready")
                  : t("Verificar config", "Check config")}
              </ForgeStatusBadge>
              {repoStatus?.found &&
                (repoStatus.hasLocalOverrides ? (
                  <ForgeStatusBadge tone="yellow">
                    ● {t("Modificado localmente", "Modified locally")}
                  </ForgeStatusBadge>
                ) : (
                  <ForgeStatusBadge tone="green">
                    <FileCode2 className="w-[11px] h-[11px]" />
                    {t("Sincronizado com o repo", "Synced with repo")}
                  </ForgeStatusBadge>
                ))}
            </div>
          </div>

          <div className="flex items-center gap-[6px] shrink-0">
            <ForgeButton
              size="sm"
              variant="ghost"
              onClick={() => onNavigate("unreal")}
              title={t(
                "Ajustes do projeto: Mapas, Flags UAT e Hooks",
                "Project settings: Maps, UAT Flags & Hooks"
              )}
            >
              <SlidersHorizontal className="w-[13px] h-[13px]" />
              {t("Avançado", "Advanced")}
            </ForgeButton>
            {repoStatus?.found && repoStatus.hasLocalOverrides && (
              <ForgeButton
                size="sm"
                variant="secondary"
                disabled={repoBusy}
                onClick={async () => {
                  setRepoBusy(true);
                  await onResetToRepo(uc.configuration);
                  setRepoBusy(false);
                }}
              >
                <RotateCcw className="w-[13px] h-[13px] text-[var(--cyan)]" />
                {t("Redefinir padrão", "Reset to repo")}
              </ForgeButton>
            )}
            <ForgeButton
              size="sm"
              variant="secondary"
              disabled={repoBusy}
              onClick={async () => {
                setRepoBusy(true);
                const next = await onSaveToRepo();
                if (next) setRepoStatus(next);
                setRepoBusy(false);
              }}
              title={t(
                "Grava esta configuração (incluindo mapas e preset Shipping/Development) no unreal-build.config.json do repositório.",
                "Saves this configuration (including maps and Shipping/Development preset) into the project repo's unreal-build.config.json."
              )}
            >
              <Save className="w-[13px] h-[13px]" />
              {t("Salvar no repo", "Save to repo")}
            </ForgeButton>
            <ForgeButton
              size="sm"
              variant="ghost"
              onClick={onExportConfig}
              title={t("Exportar arquivo JSON portátil", "Export portable JSON")}
            >
              <Download className="w-[13px] h-[13px]" />
              {t("Exportar .json", "Export .json")}
            </ForgeButton>
          </div>
        </div>

        {/* Contextual Upload-Only Folder Picker */}
        {workflow === "steam_only" && (
          <ForgeCard className="p-[14px]">
            <div className="flex items-center justify-between gap-[12px] flex-wrap">
              <div className="flex flex-col gap-[2px] min-w-0 flex-1">
                <span className="text-[12.5px] font-semibold text-[var(--label-primary)]">
                  {t(
                    "Pasta da Build já compilada para enviar à Steam",
                    "Compiled Build Folder to upload to Steam"
                  )}
                </span>
                <span
                  className="text-[11.5px] font-mono text-[var(--label-secondary)] truncate"
                  title={effectiveUploadPath}
                >
                  {effectiveUploadPath
                    ? formatReadablePath(effectiveUploadPath).shortDisplay
                    : t("Nenhuma pasta selecionada ainda", "No folder selected yet")}
                </span>
              </div>
              <ForgeButton
                variant="secondary"
                onClick={() => void handlePickExistingBuild()}
              >
                <FolderOpen className="w-[14px] h-[14px] text-[#F59E0B]" />
                {t("Selecionar pasta…", "Browse folder…")}
              </ForgeButton>
            </div>
          </ForgeCard>
        )}

        {/* 02 & 03 · Two-Column Configuration Cards */}
        {/* --steam-share scales the Steam column and gap so Build Options grows into the freed space. */}
        <motion.div
          initial={false}
          animate={{ "--steam-share": showSteamPanel ? 1 : 0 }}
          transition={motionTokens.screen.transition}
          style={{ "--steam-share": showSteamPanel ? 1 : 0 } as React.CSSProperties}
          className="@container grid grid-cols-1 gap-[14px] lg:grid-cols-[minmax(0,1fr)_calc(var(--steam-share)*(50%_-_7px))] lg:gap-x-[calc(var(--steam-share)*14px)]"
        >
          {/* 02 · Opções da Build */}
          <ForgeCard className="p-[18px] flex flex-col gap-[14px]">
            <div className="flex items-center justify-between gap-[8px]">
              <h3 className="text-[14.5px] leading-[18px] font-bold text-[var(--label-primary)] m-0">
                02 ·{" "}
                {t(
                  `Opções da Build (${platformMeta.label})`,
                  `Build Options (${platformMeta.label})`
                )}
              </h3>
              <span className="px-[8px] py-[2px] rounded-[6px] bg-[var(--fill-primary)] border border-[var(--divider)] text-[11px] font-mono text-[var(--label-secondary)]">
                {platformMeta.chip}
              </span>
            </div>

            {workflow === "steam_only" && (
              <div className="rounded-[9px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[11px] py-[8px] text-[11.5px] text-[var(--label-secondary)]">
                {t(
                  "No modo Somente Enviar à Steam, a etapa da Unreal Engine é ignorada e apenas os depots são enviados.",
                  "In Upload-only mode, Unreal compilation is skipped and only Steam depots are uploaded."
                )}
              </div>
            )}

            {/* Output Folder, Subfolders, Tokens, Forbidden Char Alerts & Live Tree Preview */}
            <OutputStructureConfigurator
              profile={profile}
              settings={settings}
              previewRootDir={previewRootDir}
              previewGroupDir={previewGroupDir}
              previewOutDir={previewOutDir}
              previewZipPath={previewZipPath}
              onChangeOutputConfig={patchOc}
              onPickOutputRoot={() => void handlePickOutputRoot()}
              defaultExpanded={false}
              showZipCheckbox={true}
              onShowToast={onShowToast}
            />

            {/* Configuration + Target */}
            <div className="grid grid-cols-2 gap-[10px]">
              <div className="flex flex-col gap-[5px]">
                <label className="text-[12px] font-medium text-[var(--label-secondary)]">
                  {t("Configuração", "Configuration")}
                </label>
                <select
                  value={uc.configuration}
                  onChange={async (e) => {
                    const nextCfg = e.target.value as BuildConfiguration;
                    if (
                      repoStatus?.found &&
                      !repoStatus.hasLocalOverrides &&
                      repoStatus.config?.presets?.[nextCfg]
                    ) {
                      setRepoBusy(true);
                      await onResetToRepo(nextCfg);
                      setRepoBusy(false);
                      return;
                    }
                    patchUc({ configuration: nextCfg });
                  }}
                  className="h-[36px] px-[10px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[12.5px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
                >
                  {CONFIGURATIONS.map((cfg) => (
                    <option key={cfg} value={cfg}>
                      {cfg}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-[5px]">
                <label className="text-[12px] font-medium text-[var(--label-secondary)]">
                  Target
                </label>
                <select
                  value={uc.targetName || targets[0]?.name || ""}
                  onChange={(e) => patchUc({ targetName: e.target.value })}
                  className="h-[36px] px-[10px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[12.5px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
                >
                  {targets.map((trg) => (
                    <option key={trg.name} value={trg.name}>
                      {trg.targetType} ({trg.name})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-[5px]">
              <label className="text-[12px] font-medium text-[var(--label-secondary)]">
                {t("Variant de config", "Config variant")}
              </label>
              <select
                value={resolveConfigVariantSelectValue(configVariants, selectedConfigVariant)}
                onChange={(e) => onChangeProfile(withConfigVariant(profile, e.target.value))}
                disabled={configVariants.length === 0 && !selectedConfigVariant}
                title={
                  configVariants.length === 0
                    ? t(
                        `Nenhuma Variant em ${VARIANTS_FOLDER_NAME}/ deste projeto`,
                        `No variants in this project's ${VARIANTS_FOLDER_NAME}/`
                      )
                    : undefined
                }
                className="h-[36px] px-[10px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[12.5px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)] disabled:opacity-60"
              >
                <ConfigVariantOptions variants={configVariants} value={selectedConfigVariant} />
              </select>
            </div>

            {/* Repo Default Sync */}
            <div className="flex flex-col gap-[5px]">
              <label className="text-[12px] font-medium text-[var(--label-secondary)]">
                {t("Padrão do Repositório", "Repository Default")}
              </label>
              <div className="h-[36px] px-[10px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] flex items-center justify-between gap-[6px]">
                <span className="text-[12px] text-[var(--label-secondary)] truncate">
                  {repoStatus?.found
                    ? repoStatus.hasLocalOverrides
                      ? t("Editado localmente", "Local override")
                      : t(`Preset ${uc.configuration} ativo`, `${uc.configuration} synced`)
                    : t("Apenas local", "Local only")}
                </span>
                {repoStatus?.found ? (
                  <button
                    type="button"
                    disabled={repoBusy}
                    onClick={async () => {
                      setRepoBusy(true);
                      await onResetToRepo(uc.configuration);
                      setRepoBusy(false);
                    }}
                    className="text-[11.5px] font-semibold text-[var(--cyan)] hover:underline cursor-pointer shrink-0 disabled:opacity-40"
                  >
                    {t("Redefinir", "Reset")}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={repoBusy}
                    onClick={async () => {
                      setRepoBusy(true);
                      const next = await onSaveToRepo();
                      if (next) setRepoStatus(next);
                      setRepoBusy(false);
                    }}
                    className="text-[11.5px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer shrink-0 disabled:opacity-40"
                  >
                    {t("Criar no repo", "Save to repo")}
                  </button>
                )}
              </div>
            </div>
          </ForgeCard>

          {/* 03 · Distribuição Steam */}
          <motion.div
            initial={false}
            animate={{ opacity: showSteamPanel ? 1 : 0 }}
            transition={motionTokens.screen.transition}
            inert={!showSteamPanel}
            aria-hidden={!showSteamPanel}
            className={`min-w-0 overflow-hidden ${
              showSteamPanel ? "" : "max-lg:hidden lg:h-0 lg:min-h-full"
            }`}
          >
          <ForgeCard className="h-full lg:w-[calc(50cqw-7px)] p-[18px] flex flex-col gap-[14px]">
            <div className="flex items-center justify-between gap-[8px]">
              <div className="flex items-center gap-[8px]">
                <BrandIconSteamMono className="w-[17px] h-[17px] text-[var(--label-primary)] shrink-0" />
                <h3 className="text-[14.5px] leading-[18px] font-bold text-[var(--label-primary)] m-0">
                  03 · {t("Distribuição Steam", "Steam Distribution")}
                </h3>
              </div>

              {sdkReady ? (
                <ForgeStatusBadge tone="green">
                  ● {t("SDK Conectado", "SDK Connected")}
                </ForgeStatusBadge>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate("steam")}
                  className="cursor-pointer"
                >
                  <ForgeStatusBadge tone="yellow">
                    <AlertTriangle className="w-[11px] h-[11px]" />{" "}
                    {t("Configurar SDK", "Setup SDK")}
                  </ForgeStatusBadge>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-[10px]">
              <div className="flex flex-col gap-[5px]">
                <label className="text-[12px] font-medium text-[var(--label-secondary)]">
                  Steam App ID
                </label>
                <input
                  type="text"
                  value={sc.appId}
                  onChange={(e) => patchSc({ appId: e.target.value })}
                  placeholder="2941200"
                  className="h-[36px] px-[10px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[12.5px] font-mono text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
                />
              </div>

              <div className="flex flex-col gap-[5px]">
                <label className="text-[12px] font-medium text-[var(--label-secondary)]">
                  {t("Branch Steam (Set Live)", "Steam Branch (Set Live)")}
                </label>
                <input
                  type="text"
                  value={sc.setLiveBranch}
                  onChange={(e) => patchSc({ setLiveBranch: e.target.value })}
                  placeholder="qa-internal"
                  className="h-[36px] px-[10px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[12.5px] font-mono text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
                />
              </div>
            </div>

            {/* Active Depots Summary */}
            <div className="flex flex-col gap-[5px]">
              <div className="flex items-center justify-between">
                <label className="text-[12px] font-medium text-[var(--label-secondary)]">
                  {t("Depots Ativos", "Active Depots")}
                </label>
                <button
                  type="button"
                  onClick={() => onNavigate("depots")}
                  className="text-[11.5px] font-medium text-[var(--profile-ink)] hover:underline cursor-pointer"
                >
                  {t("Editar depots →", "Edit depots →")}
                </button>
              </div>
              <div className="h-[36px] px-[11px] rounded-[9px] border border-[var(--divider)] bg-[var(--fill-primary)] flex items-center text-[12px] font-mono text-[var(--label-primary)] truncate">
                {activeDepots.length > 0
                  ? activeDepots
                      .map((d) => `${d.depotId || "—"} · ${d.label}`)
                      .join("   |   ")
                  : t("Nenhum depot ativo configurado", "No active depots configured")}
              </div>
            </div>

            {/* Steam Preview Only Toggle */}
            <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-primary)] px-[12px] py-[9px] flex items-center justify-between gap-[10px]">
              <span className="text-[12.5px] text-[var(--label-primary)]">
                {t(
                  "Somente Preview Steam (não publicar build ao vivo)",
                  "Steam Preview only (do not push live)"
                )}
              </span>
              <ForgeSwitch
                checked={sc.previewOnly}
                onChange={(v) => patchSc({ previewOnly: v })}
              />
            </div>
          </ForgeCard>
          </motion.div>
        </motion.div>

        {/* 04 · Resumo da Execução */}
        <ForgeCard className="p-[16px] flex flex-col gap-[10px]">
          <span className="text-[11px] leading-[14px] font-bold uppercase tracking-[0.06em] text-[var(--label-secondary)]">
            04 ·{" "}
            {t(
              "O que vai acontecer ao clicar em Iniciar (Resumo da Execução)",
              "What will run when you click Start (Execution Summary)"
            )}
          </span>

          <div className="flex items-center gap-[8px] flex-wrap">
            <ExecutionStepChip
              step={1}
              active={workflow !== "steam_only"}
              icon={<GitBranch className="w-[13px] h-[13px]" />}
              label={
                workflow === "steam_only"
                  ? t("Git ignorado", "Git skipped")
                  : `${t("Git Pull", "Git Pull")} (${branchDisplay})`
              }
            />
            <ChevronRight className="w-[14px] h-[14px] text-[var(--label-tertiary)] shrink-0" />

            <ExecutionStepChip
              step={2}
              active={workflow !== "steam_only"}
              icon={<BrandIconUnreal className="w-[13px] h-[13px]" />}
              label={
                workflow === "steam_only"
                  ? t("UAT ignorado", "UAT skipped")
                  : `UAT · ${platformMeta.chip} ${uc.configuration}`
              }
            />
            <ChevronRight className="w-[14px] h-[14px] text-[var(--label-tertiary)] shrink-0" />

            <ExecutionStepChip
              step={3}
              active={workflow !== "steam_only" && oc.createZip}
              icon={<Package className="w-[13px] h-[13px]" />}
              label={
                workflow === "steam_only"
                  ? t("Build pronta", "Existing build")
                  : oc.createZip
                  ? t("Compactar (.zip)", "Compress (.zip)")
                  : t("Sem .zip", "No .zip")
              }
            />
            <ChevronRight className="w-[14px] h-[14px] text-[var(--label-tertiary)] shrink-0" />

            <ExecutionStepChip
              step={4}
              active={workflow !== "unreal_only"}
              icon={<BrandIconSteamMono className="w-[13px] h-[13px]" />}
              label={
                workflow === "unreal_only"
                  ? t("Steam ignorado", "Steam skipped")
                  : sc.previewOnly
                  ? `Steam Preview (${sc.appId || "—"})`
                  : `Steam (${sc.setLiveBranch.trim() || "default"})`
              }
            />
          </div>
        </ForgeCard>
      </div>

      {/* Bottom Sticky Footer Action Bar */}
      <ForgeFooterBar
        leftMeta={`${projectDisplayName.toUpperCase()}  ·  ${platformMeta.label.toUpperCase()} (${platformMeta.chip}) ${uc.configuration.toUpperCase()}  ·  ${
          workflow === "full_pipeline"
            ? `WORKFLOW: BUILD + STEAM (${(sc.setLiveBranch || "default").toUpperCase()})`
            : workflow === "unreal_only"
            ? "WORKFLOW: BUILD ONLY"
            : "WORKFLOW: STEAM UPLOAD ONLY"
        }`}
      >
        <ForgeButton variant="secondary" onClick={onBackToHub}>
          {t("Cancelar", "Cancel")}
        </ForgeButton>
        <ForgeButton
          variant="primary"
          disabled={!canStart}
          onClick={() => void handleTriggerStart()}
        >
          <Play className="w-[14px] h-[14px]" />
          {startBtnLabel}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

const ExecutionStepChip: React.FC<{
  step: number;
  active: boolean;
  icon: React.ReactNode;
  label: string;
}> = ({ step, active, icon, label }) => (
  <div
    className={`h-[34px] px-[11px] rounded-[9px] border flex items-center gap-[8px] text-[12px] font-medium ${
      active
        ? "border-[var(--divider-strong)] bg-[var(--fill-primary)] text-[var(--label-primary)]"
        : "border-[var(--divider)] bg-[var(--fill-tertiary)] text-[var(--label-tertiary)] opacity-55"
    }`}
  >
    <span
      className={`h-[18px] w-[18px] rounded-[5px] flex items-center justify-center text-[10.5px] font-bold shrink-0 ${
        active
          ? "bg-[var(--profile-ink)] text-white"
          : "bg-[var(--fill-hover)] text-[var(--label-secondary)]"
      }`}
    >
      {step}
    </span>
    <span className="shrink-0">{icon}</span>
    <span className="whitespace-nowrap">{label}</span>
  </div>
);

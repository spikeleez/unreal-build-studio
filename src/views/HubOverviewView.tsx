import React, { useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Download,
  FileCode2,
  FolderOpen,
  GitBranch,
  Loader2,
  Lock,
  MoreHorizontal,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Terminal,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { api } from "../api/tauri";
import {
  getCachedBranches,
  getCachedHubQuick,
  invalidateBranchesCache,
  setCachedBranches,
  setCachedHubQuick,
  warmBranchesInBackground,
} from "../app/services/fastCache";
import {
  BrandIconGitBash,
  BrandIconGitHub,
  BrandIconRider,
  BrandIconSteamMono,
  BrandIconUnreal,
  BrandIconVisualStudio,
  BrandIconVsCode,
  PlatformBrandIcon,
} from "../components/BrandIcons";
import { ProjectCoverCard } from "../components/ProjectCoverCard";
import {
  ForgeButton,
  ForgeModal,
  ForgePageHeader,
  ForgeStatusBadge,
  type ScreenId,
} from "../components/ForgeUI";
import { POPOVER_SPRING } from "../components/MotionPrimitives";
import { useI18n } from "../i18n";
import type {
  BuildHistoryEntry,
  BuildProfile,
  DiskVolumeInfo,
  EngineInstallation,
  GitBranchesSnapshot,
  GitRepoStatus,
  GlobalSettings,
  HubProjectQuickInfo,
  IdeInstallation,
  ProjectInspection,
  ProjectRepoConfigStatus,
} from "../types/models";
import {
  formatBytes,
  formatRelativePtBr,
  formatVersionString,
  resolveEngineForProfile,
} from "../utils/format";
import { resolveSingleProjectCoverPalette, resolveUniqueProjectCoverMap } from "../utils/projectCover";

function normalizePathKey(p: string): string {
  return p.trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

function getParentDir(filePath: string): string {
  const clean = filePath.trim().replace(/\//g, "\\");
  const idx = clean.lastIndexOf("\\");
  return idx >= 0 ? clean.slice(0, idx) : clean;
}

function getEngineFolderLabel(engine: EngineInstallation): string {
  const parts = engine.installDir.replace(/\//g, "\\").split("\\").filter(Boolean);
  const tail = parts[parts.length - 1];
  if (tail && /^ue_/i.test(tail)) return tail;
  if (engine.majorVersion > 0) {
    return `UE_${engine.majorVersion}.${engine.minorVersion}`;
  }
  return engine.id ? `UE_${engine.id}` : engine.name;
}

export function computeVisibleEngines(
  engines: EngineInstallation[],
  settings: GlobalSettings
): EngineInstallation[] {
  const hiddenSet = new Set(
    (settings.hiddenEngines || []).map((p) => normalizePathKey(p)).filter(Boolean)
  );
  const visible = engines.filter(
    (e) => !hiddenSet.has(normalizePathKey(e.installDir))
  );
  const orderList = (settings.engineOrder || [])
    .map((p) => normalizePathKey(p))
    .filter(Boolean);
  if (orderList.length === 0) return visible;

  const orderIndex = new Map<string, number>();
  orderList.forEach((key, idx) => orderIndex.set(key, idx));

  return [...visible].sort((a, b) => {
    const ka = normalizePathKey(a.installDir);
    const kb = normalizePathKey(b.installDir);
    const ia = orderIndex.has(ka) ? orderIndex.get(ka)! : Number.MAX_SAFE_INTEGER;
    const ib = orderIndex.has(kb) ? orderIndex.get(kb)! : Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    return (
      b.majorVersion - a.majorVersion ||
      b.minorVersion - a.minorVersion ||
      b.patchVersion - a.patchVersion
    );
  });
}

export interface HubOverviewViewProps {
  profiles: BuildProfile[];
  activeProfile: BuildProfile;
  settings: GlobalSettings;
  engines: EngineInstallation[];
  ides: IdeInstallation[];
  diskInfo: DiskVolumeInfo | null;
  inspection: ProjectInspection | null;
  gitStatus: GitRepoStatus | null;
  history: BuildHistoryEntry[];
  rescanning: boolean;
  isRunning: boolean;
  onPersistSettings: (next: GlobalSettings) => Promise<void>;
  onRescanEnvironment: () => Promise<void>;
  onSelectProfile: (id: string) => void;
  onChangeProfile: (updated: BuildProfile) => void;
  onSaveSpecificProfile: (updated: BuildProfile) => Promise<void>;
  onCreateGameProfile: (params: {
    uprojectPath: string;
    engineId: string;
    steamAppId: string;
    quickInfo: HubProjectQuickInfo | null;
    importedRawJson?: string | null;
  }) => Promise<void>;
  onResetToRepo: (p: BuildProfile) => Promise<void>;
  onSaveToRepo: (p: BuildProfile) => Promise<void>;
  onExportConfig: (p: BuildProfile) => void;
  onImportConfig: () => Promise<void>;
  onDeleteProfile: (p: BuildProfile) => Promise<void>;
  onRefreshActiveGit: () => Promise<void>;
  onNavigate: (s: ScreenId) => void;
  onOpenPlatformBuild: (profile: BuildProfile, platform: "Win64" | "Android" | "Linux") => Promise<void>;
  onOpenBuildDetails: (entry: BuildHistoryEntry) => void;
  onCancelPipeline: () => void;
  onShowToast: (msg: string) => void;
}

const PLATFORM_PILLS: { id: "Win64" | "Android" | "Linux"; label: string }[] = [
  { id: "Win64", label: "Windows" },
  { id: "Android", label: "Android" },
  { id: "Linux", label: "Linux" },
];

export const HubOverviewView: React.FC<HubOverviewViewProps> = ({
  profiles,
  activeProfile,
  settings,
  engines,
  ides,
  diskInfo,
  inspection,
  gitStatus,
  history,
  rescanning,
  isRunning,
  onPersistSettings,
  onRescanEnvironment,
  onSelectProfile,
  onSaveSpecificProfile,
  onCreateGameProfile,
  onResetToRepo,
  onSaveToRepo,
  onExportConfig,
  onImportConfig,
  onDeleteProfile,
  onRefreshActiveGit,
  onNavigate,
  onOpenPlatformBuild,
  onOpenBuildDetails,
  onCancelPipeline,
  onShowToast,
}) => {
  const { t, lang } = useI18n();

  const [quickMap, setQuickMap] = useState<Record<string, HubProjectQuickInfo>>(() => {
    const initial: Record<string, HubProjectQuickInfo> = {};
    for (const p of profiles) {
      const up = p.uprojectPath.trim();
      if (!up) continue;
      const cached = getCachedHubQuick(up);
      if (cached) initial[normalizePathKey(up)] = cached;
    }
    return initial;
  });
  const [reloadNonce, setReloadNonce] = useState(0);

  const [openEngineMenuId, setOpenEngineMenuId] = useState<string | null>(null);
  const [openProjectMenuId, setOpenProjectMenuId] = useState<string | null>(null);
  const [branchPopoverProfileId, setBranchPopoverProfileId] = useState<string | null>(null);
  const [switchingBranchByProfile, setSwitchingBranchByProfile] = useState<
    Record<string, string>
  >({});
  const [justSwitchedBranchByProfile, setJustSwitchedBranchByProfile] = useState<
    Record<string, string>
  >({});

  const coverPaletteMap = useMemo(
    () => resolveUniqueProjectCoverMap(profiles),
    [profiles]
  );

  const [addEngineOpen, setAddEngineOpen] = useState(false);
  const [addingEnginePath, setAddingEnginePath] = useState(false);
  const [addEngineError, setAddEngineError] = useState<string | null>(null);

  const [addGameEngineId, setAddGameEngineId] = useState<string | null>(null);
  const [addGameOpen, setAddGameOpen] = useState(false);

  const visibleEngines = useMemo(
    () => computeVisibleEngines(engines, settings),
    [engines, settings]
  );

  const configuredProfiles = useMemo(
    () => profiles.filter((p) => p.uprojectPath.trim().length > 0),
    [profiles]
  );

  // Batch inspect all configured .uproject paths quickly (thumbnails, branch, INI version)
  const uprojectSignature = useMemo(
    () =>
      Array.from(
        new Set(configuredProfiles.map((p) => p.uprojectPath.trim()).filter(Boolean))
      )
        .sort()
        .join("|"),
    [configuredProfiles]
  );

  useEffect(() => {
    let cancelled = false;
    const paths = uprojectSignature ? uprojectSignature.split("|") : [];
    if (paths.length === 0) {
      setQuickMap({});
      return;
    }

    Promise.all(
      paths.map(async (uproj) => {
        try {
          const info = await api.inspectHubProjectQuick(uproj);
          setCachedHubQuick(uproj, info);
          warmBranchesInBackground(info.gitRepoRoot || info.projectDir);
          return [normalizePathKey(uproj), info] as const;
        } catch {
          return null;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, HubProjectQuickInfo> = {};
      for (const pair of entries) {
        if (pair) next[pair[0]] = pair[1];
      }
      setQuickMap(next);
    });

    return () => {
      cancelled = true;
    };
  }, [uprojectSignature, reloadNonce]);

  // Close menus on outside click / Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenEngineMenuId(null);
        setOpenProjectMenuId(null);
        setBranchPopoverProfileId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const riderIde = useMemo(
    () => ides.find((i) => i.kind === "rider") ?? null,
    [ides]
  );
  const vsIde = useMemo(
    () => ides.find((i) => i.kind === "visualstudio") ?? null,
    [ides]
  );
  const vscodeIde = useMemo(
    () => ides.find((i) => i.kind === "vscode") ?? null,
    [ides]
  );

  const activeQuick = activeProfile.uprojectPath.trim()
    ? quickMap[normalizePathKey(activeProfile.uprojectPath)] ?? null
    : null;

  const activeEngine = useMemo(
    () =>
      resolveEngineForProfile(
        activeProfile,
        visibleEngines,
        inspection?.engineAssociation || activeQuick?.engineAssociation || ""
      ),
    [activeProfile, visibleEngines, inspection?.engineAssociation, activeQuick?.engineAssociation]
  );

  const groupedByEngine = useMemo(() => {
    const groups = new Map<string, BuildProfile[]>();
    for (const eng of visibleEngines) {
      groups.set(normalizePathKey(eng.installDir), []);
    }
    for (const p of configuredProfiles) {
      const q = quickMap[normalizePathKey(p.uprojectPath)];
      const assoc =
        p.id === activeProfile.id
          ? inspection?.engineAssociation || q?.engineAssociation || ""
          : q?.engineAssociation || "";
      const matched = resolveEngineForProfile(p, visibleEngines, assoc);
      if (matched) {
        const key = normalizePathKey(matched.installDir);
        const list = groups.get(key) || [];
        list.push(p);
        groups.set(key, list);
      }
    }
    return groups;
  }, [visibleEngines, configuredProfiles, quickMap, activeProfile.id, inspection?.engineAssociation]);

  // Helper actions
  const handleMoveEngine = async (engine: EngineInstallation, delta: -1 | 1) => {
    const currentOrder = visibleEngines.map((e) => normalizePathKey(e.installDir));
    const idx = currentOrder.indexOf(normalizePathKey(engine.installDir));
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= currentOrder.length) return;
    const swapped = [...currentOrder];
    const tmp = swapped[idx];
    swapped[idx] = swapped[targetIdx];
    swapped[targetIdx] = tmp;
    await onPersistSettings({ ...settings, engineOrder: swapped });
    setOpenEngineMenuId(null);
  };

  const handleRemoveEngine = async (engine: EngineInstallation) => {
    const key = normalizePathKey(engine.installDir);
    const nextHidden = Array.from(
      new Set([...(settings.hiddenEngines || []).map(normalizePathKey), key])
    );
    const nextCustom = settings.customEngines.filter(
      (c) => normalizePathKey(c) !== key
    );
    await onPersistSettings({
      ...settings,
      customEngines: nextCustom,
      hiddenEngines: nextHidden,
    });
    setOpenEngineMenuId(null);
    onShowToast(
      t(
        `Engine ${getEngineFolderLabel(engine)} removida do Hub.`,
        `Engine ${getEngineFolderLabel(engine)} removed from Hub.`
      )
    );
  };

  const handleRestoreEngineToHub = async (engine: EngineInstallation) => {
    const key = normalizePathKey(engine.installDir);
    const nextHidden = (settings.hiddenEngines || []).filter(
      (h) => normalizePathKey(h) !== key
    );
    await onPersistSettings({ ...settings, hiddenEngines: nextHidden });
    onShowToast(
      t(
        `Engine ${getEngineFolderLabel(engine)} adicionada ao Hub.`,
        `Engine ${getEngineFolderLabel(engine)} added to Hub.`
      )
    );
  };

  const handleBrowseAndAddEngine = async () => {
    setAddEngineError(null);
    const picked = await api.pickFolder(
      t(
        "Selecionar pasta da Unreal Engine (ex.: UE_5.8)",
        "Select Unreal Engine folder (e.g. UE_5.8)"
      )
    );
    if (!picked) return;
    setAddingEnginePath(true);
    try {
      const pickedKey = normalizePathKey(picked);
      const alreadyCustom = settings.customEngines.some(
        (c) => normalizePathKey(c) === pickedKey
      );
      const nextHidden = (settings.hiddenEngines || []).filter(
        (h) => normalizePathKey(h) !== pickedKey
      );
      const nextCustom = alreadyCustom
        ? settings.customEngines
        : [...settings.customEngines, picked];
      await onPersistSettings({
        ...settings,
        customEngines: nextCustom,
        hiddenEngines: nextHidden,
      });
      await onRescanEnvironment();
      const updatedEngines = await api.discoverEngines().catch(() => []);
      const found = updatedEngines.some(
        (e) => normalizePathKey(e.installDir) === pickedKey
      );
      if (!found) {
        setAddEngineError(
          t(
            "RunUAT.bat não foi encontrado nesta pasta. Escolha a pasta raiz da Engine (que contém a subpasta Engine/).",
            "RunUAT.bat was not found in this folder. Pick the Engine root directory (containing Engine/)."
          )
        );
      } else {
        setAddEngineOpen(false);
        onShowToast(t("Unreal Engine adicionada ao Hub!", "Unreal Engine added to Hub!"));
      }
    } finally {
      setAddingEnginePath(false);
    }
  };

  const handleDetectOnPc = async () => {
    await onRescanEnvironment();
    onShowToast(
      t(
        `Detecção concluída: ${engines.length} engine(s) no PC.`,
        `Scan complete: ${engines.length} engine(s) found on PC.`
      )
    );
  };

  const handleOpenUnrealEditor = async (p: BuildProfile, eng: EngineInstallation) => {
    try {
      await api.openInUnrealEditor(p.uprojectPath, p.engineIdOverride || eng.id);
      onShowToast(t(`Abrindo ${p.name} no Unreal Editor…`, `Opening ${p.name} in Unreal Editor…`));
    } catch (e) {
      onShowToast(String(e));
    }
  };

  const handleOpenIde = async (
    p: BuildProfile,
    ide: IdeInstallation | null,
    fallbackLabel: string
  ) => {
    if (!ide) {
      onShowToast(
        t(
          `${fallbackLabel} não detectado no PC. Configure em Configurações → Ambiente.`,
          `${fallbackLabel} not found on PC. Configure in Settings → Environment.`
        )
      );
      return;
    }
    try {
      await api.openInIde(p.uprojectPath, ide.id);
      onShowToast(t(`Abrindo ${p.name} no ${ide.name}…`, `Opening ${p.name} in ${ide.name}…`));
    } catch (e) {
      onShowToast(String(e));
    }
  };

  const handleOpenGitBash = async (dirPath: string) => {
    try {
      await api.openGitBash(dirPath);
    } catch (e) {
      onShowToast(String(e));
    }
  };

  const handleOpenExplorer = async (dirPath: string) => {
    try {
      await api.openFolderInExplorer(dirPath);
    } catch (e) {
      onShowToast(String(e));
    }
  };

  const handleCheckoutBranch = async (
    targetProfile: BuildProfile,
    projectDir: string,
    branchName: string
  ): Promise<boolean> => {
    if (switchingBranchByProfile[targetProfile.id]) return false;
    setSwitchingBranchByProfile((prev) => ({
      ...prev,
      [targetProfile.id]: branchName,
    }));

    try {
      const nextStatus = await api.gitCheckoutBranch(projectDir, branchName);
      const confirmedBranch = nextStatus.currentBranch || branchName;

      invalidateBranchesCache(projectDir);
      const upKey = normalizePathKey(targetProfile.uprojectPath);
      setQuickMap((prev) => {
        const cur = prev[upKey];
        if (!cur) return prev;
        const updatedQuick: HubProjectQuickInfo = {
          ...cur,
          gitBranch: confirmedBranch,
          gitDirty: nextStatus.isDirty,
        };
        setCachedHubQuick(targetProfile.uprojectPath, updatedQuick);
        return { ...prev, [upKey]: updatedQuick };
      });
      warmBranchesInBackground(projectDir);

      const updatedProfile: BuildProfile = {
        ...targetProfile,
        gitConfig: {
          ...targetProfile.gitConfig,
          targetMode: "branch",
          targetBranch: confirmedBranch,
        },
      };
      await onSaveSpecificProfile(updatedProfile);
      setReloadNonce((n) => n + 1);
      if (targetProfile.id === activeProfile.id) {
        await onRefreshActiveGit();
      }

      setJustSwitchedBranchByProfile((prev) => ({
        ...prev,
        [targetProfile.id]: confirmedBranch,
      }));
      window.setTimeout(() => {
        setJustSwitchedBranchByProfile((prev) => {
          if (prev[targetProfile.id] !== confirmedBranch) return prev;
          const next = { ...prev };
          delete next[targetProfile.id];
          return next;
        });
      }, 1800);

      onShowToast(
        t(
          `Branch alterada para "${confirmedBranch}".`,
          `Switched branch to "${confirmedBranch}".`
        )
      );
      return true;
    } catch (e) {
      onShowToast(String(e));
      return false;
    } finally {
      setSwitchingBranchByProfile((prev) => {
        if (!(targetProfile.id in prev)) return prev;
        const next = { ...prev };
        delete next[targetProfile.id];
        return next;
      });
    }
  };

  const openAddGameForEngine = (engineId?: string) => {
    if (visibleEngines.length === 0) {
      onShowToast(
        t(
          "Adicione uma Unreal Engine primeiro antes de cadastrar um jogo.",
          "Add an Unreal Engine first before adding a game."
        )
      );
      return;
    }
    setAddGameEngineId(engineId || visibleEngines[0].id);
    setAddGameOpen(true);
  };

  return (
    <div className="h-full flex flex-col min-w-0 overflow-hidden">
      {/* Header row with top-right + Adicionar Engine & Detectar no PC */}
      <div className="flex items-end justify-between gap-[16px] pr-[40px]">
        <div className="flex-1 min-w-0">
          <ForgePageHeader
            breadcrumb={t("HUB  /  VISÃO GERAL", "HUB  /  OVERVIEW")}
            rightMeta=""
            title={t("Hub de Builds Unreal", "Unreal Build Hub")}
            subtitle={t(
              "Adicione suas Unreal Engines, vincule projetos (.uproject) e dispare builds ou personalize cada projeto pelo menu (···).",
              "Add your Unreal Engines, bind .uproject games, launch builds, or customize any project via its (···) menu."
            )}
          />
        </div>
        <div className="flex items-center gap-[8px] pb-[22px] shrink-0">
          <span className="hidden lg:inline-flex items-center px-[10px] py-[6px] rounded-full bg-[var(--fill-tertiary)] border border-[var(--divider)] text-[11px] font-medium text-[var(--label-secondary)] mr-[4px]">
            {t(
              `${visibleEngines.length} engines · ${configuredProfiles.length} jogos`,
              `${visibleEngines.length} engines · ${configuredProfiles.length} games`
            )}
          </span>
          <ForgeButton
            variant="secondary"
            onClick={() => void handleDetectOnPc()}
            disabled={rescanning}
          >
            <RefreshCw
              className={`w-[14px] h-[14px] ${rescanning ? "animate-spin" : ""}`}
            />
            {rescanning
              ? t("Detectando…", "Scanning…")
              : t("Detectar no PC", "Detect on PC")}
          </ForgeButton>
          <ForgeButton variant="primary" onClick={() => setAddEngineOpen(true)}>
            <Plus className="w-[15px] h-[15px]" />
            {t("Adicionar Engine", "Add Engine")}
          </ForgeButton>
        </div>
      </div>

      {/* Scrollable Hub Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        {/* EMPTY STATE WHEN 0 ENGINES ARE PRESENT */}
        {visibleEngines.length === 0 ? (
          <div className="rounded-[16px] border border-dashed border-[var(--divider-strong)] bg-[var(--fill-secondary)] p-[28px] flex flex-col items-center text-center gap-[14px]">
            <div className="h-[52px] w-[52px] rounded-[14px] bg-[var(--fill-primary)] border border-[var(--divider)] flex items-center justify-center text-[var(--label-primary)]">
              <BrandIconUnreal className="w-[26px] h-[26px]" />
            </div>
            <div className="max-w-[520px] flex flex-col gap-[6px]">
              <h3 className="text-[16px] leading-[22px] font-bold text-[var(--label-primary)] m-0">
                {t(
                  "Adicione uma Unreal Engine para começar",
                  "Add an Unreal Engine to get started"
                )}
              </h3>
              <p className="text-[13px] leading-[19px] text-[var(--label-secondary)] m-0">
                {t(
                  "No novo fluxo do Hub, você primeiro cadastra suas instalações da Unreal (5.6, 5.7, 5.8…) e depois vincula os jogos dentro de cada Engine.",
                  "In the Hub workflow, first add your Unreal Engine installs (5.6, 5.7, 5.8…) and then attach your game projects inside each Engine."
                )}
              </p>
            </div>

            <div className="flex items-center gap-[10px] flex-wrap justify-center pt-[4px]">
              <ForgeButton variant="primary" onClick={() => setAddEngineOpen(true)}>
                <Plus className="w-[15px] h-[15px]" />
                {t("Adicionar Engine", "Add Engine")}
              </ForgeButton>
              <ForgeButton variant="secondary" onClick={() => void handleDetectOnPc()}>
                <RefreshCw className="w-[14px] h-[14px]" />
                {t("Detectar no PC", "Detect on PC")}
              </ForgeButton>
              <button
                type="button"
                disabled
                title={t(
                  "Cadastre pelo menos uma Unreal Engine antes de adicionar um jogo.",
                  "Add at least one Unreal Engine before adding a game."
                )}
                className="h-[38px] px-[14px] rounded-[11px] border border-[var(--divider)] bg-[var(--fill-tertiary)] text-[12.5px] font-medium text-[var(--label-tertiary)] flex items-center gap-[7px] opacity-60 cursor-not-allowed"
              >
                <Lock className="w-[13px] h-[13px]" />
                {t("Adicionar Jogo (requer Engine)", "Add Game (requires Engine)")}
              </button>
            </div>
          </div>
        ) : (
          /* ENGINE GROUPS LIST */
          <div className="flex flex-col gap-[16px]">
            {visibleEngines.map((engine, engIndex) => {
              const engineKey = normalizePathKey(engine.installDir);
              const engineFolderLabel = getEngineFolderLabel(engine);
              const engineProjects = groupedByEngine.get(engineKey) || [];
              const menuOpen = openEngineMenuId === engineKey;

              return (
                <section
                  key={engine.installDir}
                  className="rounded-[16px] border border-[var(--divider)] bg-[var(--fill-secondary)] shadow-[var(--shadow-card)] flex flex-col"
                >
                  {/* Engine Header */}
                  <div className="px-[18px] py-[13px] border-b border-[var(--divider)] flex items-center justify-between gap-[12px] flex-wrap">
                    <div className="flex items-center gap-[10px] min-w-0 flex-1">
                      <span className="h-[30px] w-[30px] rounded-[9px] bg-[var(--fill-primary)] border border-[var(--divider)] flex items-center justify-center text-[var(--label-primary)] shrink-0">
                        <BrandIconUnreal className="w-[16px] h-[16px]" />
                      </span>
                      <div className="flex items-center gap-[8px] min-w-0 flex-wrap">
                        <span className="text-[14px] leading-[18px] font-bold text-[var(--label-primary)]">
                          {engineFolderLabel}
                        </span>
                        <span className="text-[12px] leading-[16px] font-mono text-[var(--label-secondary)] truncate max-w-[380px]">
                          {engine.installDir}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleOpenExplorer(engine.installDir)}
                          title={t("Abrir pasta da Engine no Explorer", "Open Engine folder in Explorer")}
                          className="h-[28px] w-[28px] rounded-[8px] hover:bg-[var(--fill-hover)] flex items-center justify-center text-[var(--label-primary)] cursor-pointer transition-colors"
                        >
                          <FolderOpen className="w-[16px] h-[16px]" />
                        </button>
                        <span className="px-[8px] py-[2px] rounded-full bg-[var(--fill-primary)] border border-[var(--divider)] text-[11px] font-medium text-[var(--label-secondary)]">
                          {engineProjects.length === 1
                            ? t("1 projeto", "1 project")
                            : t(`${engineProjects.length} projetos`, `${engineProjects.length} projects`)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-[8px] relative">
                      <ForgeButton
                        variant="secondary"
                        onClick={() => openAddGameForEngine(engine.id)}
                      >
                        <Plus className="w-[14px] h-[14px]" />
                        {t("Adicionar Jogo", "Add Game")}
                      </ForgeButton>

                      <button
                        type="button"
                        onClick={() =>
                          setOpenEngineMenuId(menuOpen ? null : engineKey)
                        }
                        title={t("Opções da Engine", "Engine options")}
                        className="h-[34px] w-[34px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer transition-colors"
                      >
                        <MoreHorizontal className="w-[16px] h-[16px]" />
                      </button>

                      {/* Engine Context Menu Popover */}
                      <AnimatePresence>
                        {menuOpen && (
                          <EngineContextMenu
                            canMoveUp={engIndex > 0}
                            canMoveDown={engIndex < visibleEngines.length - 1}
                            isRunning={isRunning}
                            onClose={() => setOpenEngineMenuId(null)}
                            onReload={() => {
                              setOpenEngineMenuId(null);
                              setReloadNonce((n) => n + 1);
                              void onRescanEnvironment();
                            }}
                            onCancelOperations={() => {
                              setOpenEngineMenuId(null);
                              onCancelPipeline();
                            }}
                            onAddGame={() => {
                              setOpenEngineMenuId(null);
                              openAddGameForEngine(engine.id);
                            }}
                            onMoveUp={() => void handleMoveEngine(engine, -1)}
                            onMoveDown={() => void handleMoveEngine(engine, 1)}
                            onOpenFolder={() => {
                              setOpenEngineMenuId(null);
                              void handleOpenExplorer(engine.installDir);
                            }}
                            onRemoveEngine={() => void handleRemoveEngine(engine)}
                          />
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  {/* Engine Projects Body */}
                  <div className="p-[14px] flex flex-col gap-[10px]">
                    {engineProjects.length === 0 ? (
                      <div className="rounded-[12px] border border-dashed border-[var(--divider)] bg-[var(--fill-tertiary)] px-[18px] py-[16px] flex items-center justify-between gap-[12px] flex-wrap">
                        <div className="flex flex-col gap-[2px] text-left">
                          <span className="text-[13px] font-semibold text-[var(--label-primary)]">
                            {t(
                              `Nenhum jogo vinculado à ${engineFolderLabel}`,
                              `No games linked to ${engineFolderLabel}`
                            )}
                          </span>
                          <span className="text-[12px] text-[var(--label-secondary)]">
                            {t(
                              "Adicione um projeto .uproject para habilitar os atalhos e builds desta Engine.",
                              "Add a .uproject project to enable shortcuts and builds under this Engine."
                            )}
                          </span>
                        </div>
                        <ForgeButton
                          variant="primary"
                          onClick={() => openAddGameForEngine(engine.id)}
                        >
                          <Plus className="w-[14px] h-[14px]" />
                          {t("Adicionar Jogo aqui", "Add Game here")}
                        </ForgeButton>
                      </div>
                    ) : (
                      engineProjects.map((proj) => {
                        const isActive = proj.id === activeProfile.id;
                        const q = quickMap[normalizePathKey(proj.uprojectPath)] ?? null;
                        const projDir =
                          (isActive ? inspection?.projectDir : q?.projectDir) ||
                          getParentDir(proj.uprojectPath);
                        const gitRoot =
                          (isActive ? gitStatus?.repoRoot : q?.gitRepoRoot) || projDir;
                        const dispName =
                          (isActive ? inspection?.displayName : q?.displayName) ||
                          proj.name;
                        const verStr =
                          (isActive
                            ? inspection?.iniProjectVersion
                            : q?.iniProjectVersion) || formatVersionString(proj);
                        const thumbUrl =
                          (isActive
                            ? inspection?.thumbnailDataUrl
                            : null) || q?.thumbnailDataUrl || null;
                        const branchText =
                          (isActive ? gitStatus?.currentBranch : q?.gitBranch) ||
                          proj.gitConfig.targetBranch ||
                          "main";
                        const dirty = isActive
                          ? Boolean(gitStatus?.isDirty)
                          : Boolean(q?.gitDirty);
                        const ghRepo =
                          (isActive ? gitStatus?.githubOwnerRepo : q?.githubOwnerRepo) ||
                          null;
                        const activePlat =
                          proj.unrealConfig.platform === "Android" ||
                          proj.unrealConfig.platform === "Linux"
                            ? proj.unrealConfig.platform
                            : "Win64";
                        const lastProjBuild =
                          history.find((h) => h.profileId === proj.id) ?? null;

                        const switchingTargetBranch = switchingBranchByProfile[proj.id] ?? null;
                        const justSwitchedBranch = justSwitchedBranchByProfile[proj.id] ?? null;

                        return (
                          <div
                            key={proj.id}
                            className="rounded-[13px] border border-[var(--divider)] bg-[var(--fill-primary)]/45 hover:bg-[var(--fill-hover)]/55 transition-all duration-200 ease-out px-[16px] py-[13px] flex items-center justify-between gap-[14px] flex-wrap xl:flex-nowrap"
                          >
                            {/* Left: Cover + Info + Direct Monochrome Tool Icons */}
                            <div className="flex items-center gap-[14px] min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectProfile(proj.id);
                                  onNavigate("unreal");
                                }}
                                title={t("Configurar este projeto", "Configure this project")}
                                className="cursor-pointer shrink-0 group focus:outline-none"
                              >
                                <ProjectCoverCard
                                  thumbnailUrl={thumbUrl}
                                  projectName={dispName}
                                  palette={coverPaletteMap[proj.id]}
                                  size="md"
                                  className="transition-all duration-200 ease-out group-hover:scale-[1.04] group-active:scale-[0.96] group-hover:brightness-105"
                                />
                              </button>

                              <div className="min-w-0 flex-1 flex flex-col gap-[7px]">
                                {/* Top line: Name + Version + Last Build Status + Monochrome Action Buttons */}
                                <div className="flex items-center gap-[8px] flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectProfile(proj.id);
                                      onNavigate("unreal");
                                    }}
                                    title={t("Abrir configurações do projeto", "Open project settings")}
                                    className="text-[14.5px] leading-[19px] font-bold text-[var(--label-primary)] hover:text-[var(--profile-ink)] transition-colors cursor-pointer truncate max-w-[230px] text-left"
                                  >
                                    {dispName}
                                  </button>

                                  <span className="text-[12px] font-mono text-[var(--label-secondary)]">
                                    {verStr}
                                  </span>

                                  {lastProjBuild && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onSelectProfile(proj.id);
                                        onOpenBuildDetails(lastProjBuild);
                                      }}
                                      className="cursor-pointer hover:brightness-110 transition-all"
                                      title={t(
                                        "Ver detalhes da última build",
                                        "View last build details"
                                      )}
                                    >
                                      <ForgeStatusBadge
                                        tone={
                                          lastProjBuild.status === "success"
                                            ? "green"
                                            : lastProjBuild.status === "failed"
                                            ? "red"
                                            : "yellow"
                                        }
                                      >
                                        ● #{lastProjBuild.buildNumber}
                                      </ForgeStatusBadge>
                                    </button>
                                  )}

                                  {/* Monochrome Tool Icon Buttons (Explorer → Unreal → Rider → Visual Studio → Git Bash → GitHub) */}
                                  <div className="flex items-center gap-[6px] pl-[4px] flex-wrap">
                                    <HubToolIconButton
                                      title={t("Abrir pasta do projeto no Explorer", "Open project folder in Explorer")}
                                      onClick={() => void handleOpenExplorer(projDir)}
                                    >
                                      <FolderOpen className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                    </HubToolIconButton>

                                    <HubToolIconButton
                                      title={t("Abrir no Unreal Editor", "Open in Unreal Editor")}
                                      onClick={() => void handleOpenUnrealEditor(proj, engine)}
                                    >
                                      <BrandIconUnreal className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                    </HubToolIconButton>

                                    <HubToolIconButton
                                      title={
                                        riderIde
                                          ? t("Abrir no JetBrains Rider", "Open in JetBrains Rider")
                                          : t(
                                              "JetBrains Rider (não detectado)",
                                              "JetBrains Rider (not detected)"
                                            )
                                      }
                                      dimmed={!riderIde}
                                      onClick={() =>
                                        void handleOpenIde(proj, riderIde, "JetBrains Rider")
                                      }
                                    >
                                      <BrandIconRider className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                    </HubToolIconButton>

                                    <HubToolIconButton
                                      title={
                                        vsIde
                                          ? t("Abrir no Visual Studio", "Open in Visual Studio")
                                          : t(
                                              "Visual Studio (não detectado)",
                                              "Visual Studio (not detected)"
                                            )
                                      }
                                      dimmed={!vsIde}
                                      onClick={() =>
                                        void handleOpenIde(proj, vsIde, "Visual Studio")
                                      }
                                    >
                                      <BrandIconVisualStudio className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                    </HubToolIconButton>

                                    {vscodeIde && !vsIde && !riderIde && (
                                      <HubToolIconButton
                                        title={t("Abrir no VS Code", "Open in VS Code")}
                                        onClick={() =>
                                          void handleOpenIde(proj, vscodeIde, "VS Code")
                                        }
                                      >
                                        <BrandIconVsCode className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                      </HubToolIconButton>
                                    )}

                                    <HubToolIconButton
                                      title={t("Abrir Git Bash na pasta do projeto", "Open Git Bash in project folder")}
                                      onClick={() => void handleOpenGitBash(gitRoot)}
                                    >
                                      <BrandIconGitBash className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                    </HubToolIconButton>

                                    {ghRepo && (
                                      <HubToolIconButton
                                        title={`GitHub (${ghRepo})`}
                                        onClick={() =>
                                          void openUrl(`https://github.com/${ghRepo}`)
                                        }
                                      >
                                        <BrandIconGitHub className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                      </HubToolIconButton>
                                    )}

                                    {/* Project Configuration & More Menu (···) */}
                                    <div className="relative">
                                      <HubToolIconButton
                                        title={t(
                                          "Configurar projeto (Steam, Branch, Depots, Build, Exportar)",
                                          "Configure project (Steam, Branch, Depots, Build, Export)"
                                        )}
                                        onClick={() =>
                                          setOpenProjectMenuId(
                                            openProjectMenuId === proj.id ? null : proj.id
                                          )
                                        }
                                      >
                                        <MoreHorizontal className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                      </HubToolIconButton>
                                      <AnimatePresence>
                                        {openProjectMenuId === proj.id && (
                                          <ProjectMoreMenu
                                            hasRepoConfig={Boolean(q?.hasRepoConfig)}
                                            onClose={() => setOpenProjectMenuId(null)}
                                            onOpenBuildOptions={() => {
                                              setOpenProjectMenuId(null);
                                              void onOpenPlatformBuild(proj, activePlat);
                                            }}
                                            onOpenSection={(sec) => {
                                              setOpenProjectMenuId(null);
                                              onSelectProfile(proj.id);
                                              onNavigate(sec);
                                            }}
                                            onResetToRepo={() => {
                                              setOpenProjectMenuId(null);
                                              void onResetToRepo(proj);
                                            }}
                                            onSaveToRepo={() => {
                                              setOpenProjectMenuId(null);
                                              void onSaveToRepo(proj);
                                            }}
                                            onExportConfig={() => {
                                              setOpenProjectMenuId(null);
                                              onSelectProfile(proj.id);
                                              onExportConfig(proj);
                                            }}
                                            onImportConfig={() => {
                                              setOpenProjectMenuId(null);
                                              onSelectProfile(proj.id);
                                              void onImportConfig();
                                            }}
                                            onDelete={() => {
                                              setOpenProjectMenuId(null);
                                              void onDeleteProfile(proj);
                                            }}
                                          />
                                        )}
                                      </AnimatePresence>
                                    </div>
                                  </div>
                                </div>

                                {/* Bottom line: Path + Repo Config + Steam Mono tag */}
                                <div className="flex items-center gap-[10px] flex-wrap text-[12px] leading-[16px] text-[var(--label-secondary)]">
                                  <span className="font-mono truncate max-w-[300px]">
                                    {projDir}
                                  </span>
                                  {q?.hasRepoConfig && (
                                    <span
                                      className="inline-flex items-center gap-[4px] px-[6px] py-[1px] rounded-[5px] bg-[var(--tint-green)] border border-[var(--green)]/25 text-[10.5px] font-medium text-[var(--green)]"
                                      title={
                                        q.repoConfigPath ||
                                        "unreal-build.config.json"
                                      }
                                    >
                                      <FileCode2 className="w-[11px] h-[11px]" />
                                      {t("Config do Repo", "Repo Config")}
                                    </span>
                                  )}
                                  {proj.steamConfig.appId.trim() && (
                                    <span className="inline-flex items-center gap-[5px] text-[var(--label-secondary)]">
                                      <BrandIconSteamMono className="w-[13px] h-[13px] text-[var(--label-secondary)] shrink-0" />
                                      <span>
                                        App {proj.steamConfig.appId.trim()}
                                        {proj.steamConfig.setLiveBranch
                                          ? ` · ${proj.steamConfig.setLiveBranch}`
                                          : ""}
                                      </span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Right: Branch Switcher Pill + Platform Quick-Build Capsule */}
                            <div className="flex flex-col items-end gap-[8px] shrink-0">
                              {/* Branch Pill + Popover */}
                              <div className="relative">
                                <button
                                  type="button"
                                  onMouseEnter={() => warmBranchesInBackground(gitRoot)}
                                  onClick={() =>
                                    setBranchPopoverProfileId(
                                      branchPopoverProfileId === proj.id
                                        ? null
                                        : proj.id
                                    )
                                  }
                                  title={
                                    switchingTargetBranch
                                      ? t(
                                          `Trocando para "${switchingTargetBranch}"…`,
                                          `Switching to "${switchingTargetBranch}"…`
                                        )
                                      : t(
                                          "Clique para trocar de branch Git",
                                          "Click to switch Git branch"
                                        )
                                  }
                                  className={`h-[30px] max-w-[235px] px-[10px] rounded-[9px] border flex items-center gap-[6px] text-[12px] font-mono cursor-pointer transition-all duration-200 active:scale-[0.98] ${
                                    switchingTargetBranch
                                      ? "border-[var(--profile-border)] bg-[var(--profile-soft)] text-[var(--label-primary)]"
                                      : justSwitchedBranch
                                      ? "border-[rgba(48,209,88,0.45)] bg-[rgba(48,209,88,0.12)] text-[var(--label-primary)]"
                                      : "border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)] text-[var(--label-primary)]"
                                  }`}
                                >
                                  {switchingTargetBranch ? (
                                    <Loader2 className="w-[13px] h-[13px] text-[var(--profile-ink)] animate-spin shrink-0" />
                                  ) : justSwitchedBranch ? (
                                    <Check className="w-[13px] h-[13px] text-[var(--green)] shrink-0" />
                                  ) : (
                                    <GitBranch className="w-[13px] h-[13px] text-[var(--cyan)] shrink-0" />
                                  )}
                                  <span className="truncate">
                                    {switchingTargetBranch
                                      ? `${switchingTargetBranch}…`
                                      : branchText}
                                  </span>
                                  {dirty && !switchingTargetBranch && (
                                    <span
                                      className="h-[6px] w-[6px] rounded-full bg-[var(--yellow)] shrink-0"
                                      title={t(
                                        "Alterações não commitadas",
                                        "Uncommitted changes"
                                      )}
                                    />
                                  )}
                                  <ChevronDown className="w-[12px] h-[12px] text-[var(--label-secondary)] shrink-0" />
                                </button>

                                <AnimatePresence>
                                  {branchPopoverProfileId === proj.id && (
                                    <BranchSwitcherPopover
                                      projectDir={gitRoot}
                                      currentBranch={branchText}
                                      onSelectBranch={(b) =>
                                        handleCheckoutBranch(proj, gitRoot, b)
                                      }
                                      onOpenGitBash={() => void handleOpenGitBash(gitRoot)}
                                      onClose={() => setBranchPopoverProfileId(null)}
                                      onShowToast={onShowToast}
                                    />
                                  )}
                                </AnimatePresence>
                              </div>

                              {/* Platform Quick-Build Icons (no pre-selected relief) */}
                              <div className="h-[36px] rounded-[11px] border border-[var(--divider)] bg-[var(--fill-secondary)] px-[8px] flex items-center gap-[4px]">
                                <span className="text-[11px] font-medium text-[var(--label-secondary)] pr-[4px]">
                                  Build:
                                </span>
                                {PLATFORM_PILLS.map((plat) => (
                                  <button
                                    key={plat.id}
                                    type="button"
                                    onClick={() =>
                                      void onOpenPlatformBuild(proj, plat.id)
                                    }
                                    title={t(
                                      `Abrir Opções de Build para ${plat.label}`,
                                      `Open Build Options for ${plat.label}`
                                    )}
                                    className="h-[28px] w-[30px] rounded-[7px] flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--fill-hover)] text-[var(--label-primary)]"
                                  >
                                    <PlatformBrandIcon
                                      platform={plat.id}
                                      className="w-[16px] h-[16px] text-[var(--label-primary)]"
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Persistent Action Bar */}
      <div className="h-[58px] px-[40px] border-t border-[var(--divider)] bg-[var(--fill-tertiary)] shrink-0 flex items-center justify-between gap-[16px]">
        <div className="flex items-center gap-[10px] min-w-0">
          <ForgeButton variant="secondary" onClick={() => setAddEngineOpen(true)}>
            <Plus className="w-[14px] h-[14px]" />
            {t("Adicionar Engine", "Add Engine")}
          </ForgeButton>

          <button
            type="button"
            disabled={visibleEngines.length === 0}
            onClick={() => openAddGameForEngine(activeEngine?.id)}
            title={
              visibleEngines.length === 0
                ? t(
                    "Adicione pelo menos uma Unreal Engine antes de cadastrar um jogo.",
                    "Add at least one Unreal Engine before adding a game."
                  )
                : t("Vincular novo projeto (.uproject)", "Add new project (.uproject)")
            }
            className={`h-[34px] px-[12px] rounded-[10px] border text-[12.5px] font-medium flex items-center gap-[6px] transition-colors ${
              visibleEngines.length === 0
                ? "border-[var(--divider)] bg-[var(--fill-tertiary)] text-[var(--label-tertiary)] opacity-55 cursor-not-allowed"
                : "border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] text-[var(--label-primary)] cursor-pointer"
            }`}
          >
            {visibleEngines.length === 0 ? (
              <Lock className="w-[12.5px] h-[12.5px]" />
            ) : (
              <Plus className="w-[13.5px] h-[13.5px]" />
            )}
            {t("Adicionar Jogo", "Add Game")}
          </button>

          <span className="hidden lg:inline text-[12px] text-[var(--label-secondary)] truncate pl-[4px]">
            {diskInfo && diskInfo.freeBytes > 0
              ? t(
                  `${formatBytes(diskInfo.freeBytes, lang)} livres · Clique nos ícones ou em (···) para editar o projeto.`,
                  `${formatBytes(diskInfo.freeBytes, lang)} free · Click icons or (···) to edit a project.`
                )
              : t(
                  "Clique em Windows, Android ou Linux para iniciar uma build, ou em (···) para editar o projeto.",
                  "Click Windows, Android or Linux to start building, or (···) to configure a project."
                )}
          </span>
        </div>

        <ForgeButton
          variant="secondary"
          onClick={() => onNavigate(isRunning ? "run" : "automation")}
        >
          <Terminal className="w-[14px] h-[14px]" />
          {isRunning
            ? t("Console (Em execução)", "Console (Running)")
            : t("Console & Fila", "Console & Queue")}
        </ForgeButton>
      </div>

      {/* Add Engine Modal */}
      <AddEngineModal
        open={addEngineOpen}
        onClose={() => {
          setAddEngineError(null);
          setAddEngineOpen(false);
        }}
        allEngines={engines}
        visibleEngines={visibleEngines}
        busy={addingEnginePath}
        errorMsg={addEngineError}
        onRestoreEngine={(eng) => void handleRestoreEngineToHub(eng)}
        onPickFolder={() => void handleBrowseAndAddEngine()}
      />

      {/* Add Game Modal */}
      <AddGameModal
        open={addGameOpen}
        onClose={() => setAddGameOpen(false)}
        templateProfile={activeProfile}
        allProfiles={profiles}
        visibleEngines={visibleEngines}
        initialEngineId={addGameEngineId}
        onSubmit={async (params) => {
          await onCreateGameProfile(params);
          setReloadNonce((n) => n + 1);
        }}
      />
    </div>
  );
};

/* ---------- Subcomponents ---------- */

const HubToolIconButton: React.FC<{
  title: string;
  dimmed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ title, dimmed = false, onClick, children }) => (
  <button
    type="button"
    title={title}
    onClick={onClick}
    className={`h-[32px] w-[32px] rounded-full border border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)] text-[var(--label-primary)] flex items-center justify-center cursor-pointer transition-all hover:scale-[1.06] active:scale-[0.95] ${
      dimmed ? "opacity-40" : ""
    }`}
  >
    {children}
  </button>
);

const EngineContextMenu: React.FC<{
  canMoveUp: boolean;
  canMoveDown: boolean;
  isRunning: boolean;
  onClose: () => void;
  onReload: () => void;
  onCancelOperations: () => void;
  onAddGame: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onOpenFolder: () => void;
  onRemoveEngine: () => void;
}> = ({
  canMoveUp,
  canMoveDown,
  isRunning,
  onClose,
  onReload,
  onCancelOperations,
  onAddGame,
  onMoveUp,
  onMoveDown,
  onOpenFolder,
  onRemoveEngine,
}) => {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);

  const itemCls =
    "w-full px-[10px] py-[7px] rounded-[8px] flex items-center gap-[8px] text-[12.5px] leading-[16px] text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors text-left disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: -4, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.96 }}
      transition={POPOVER_SPRING}
      className="absolute right-0 top-[calc(100%+6px)] z-50 w-[224px] rounded-[13px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] p-[6px] flex flex-col gap-[2px]"
      style={{ backdropFilter: "blur(8px)" }}
    >
      <button type="button" onClick={onReload} className={itemCls}>
        <RefreshCw className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Recarregar", "Reload")}
      </button>
      <button
        type="button"
        disabled={!isRunning}
        onClick={onCancelOperations}
        className={itemCls}
      >
        <XCircle className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Cancelar operações", "Cancel all operations")}
      </button>
      <div className="my-[3px] border-t border-[var(--divider)]" />
      <button type="button" onClick={onAddGame} className={itemCls}>
        <Plus className="w-[14px] h-[14px] text-[var(--profile-ink)]" />
        <span className="font-semibold">{t("Adicionar Jogo", "Add Game")}</span>
      </button>
      <button type="button" disabled={!canMoveUp} onClick={onMoveUp} className={itemCls}>
        <ArrowUp className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Mover Engine para cima", "Move Engine Up")}
      </button>
      <button
        type="button"
        disabled={!canMoveDown}
        onClick={onMoveDown}
        className={itemCls}
      >
        <ArrowDown className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Mover Engine para baixo", "Move Engine Down")}
      </button>
      <button type="button" onClick={onOpenFolder} className={itemCls}>
        <FolderOpen className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Abrir pasta", "Open folder")}
      </button>
      <div className="my-[3px] border-t border-[var(--divider)]" />
      <button
        type="button"
        onClick={onRemoveEngine}
        className="w-full px-[10px] py-[7px] rounded-[8px] flex items-center gap-[8px] text-[12.5px] leading-[16px] text-[var(--red)] hover:bg-[var(--tint-red)] cursor-pointer transition-colors text-left"
      >
        <Trash2 className="w-[14px] h-[14px]" />
        {t("Remover Engine", "Remove Engine")}
      </button>
    </motion.div>
  );
};

const ProjectMoreMenu: React.FC<{
  hasRepoConfig: boolean;
  onClose: () => void;
  onOpenBuildOptions: () => void;
  onOpenSection: (screen: ScreenId) => void;
  onResetToRepo: () => void;
  onSaveToRepo: () => void;
  onExportConfig: () => void;
  onImportConfig: () => void;
  onDelete: () => void;
}> = ({
  hasRepoConfig,
  onClose,
  onOpenBuildOptions,
  onOpenSection,
  onResetToRepo,
  onSaveToRepo,
  onExportConfig,
  onImportConfig,
  onDelete,
}) => {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);

  const itemCls =
    "w-full px-[10px] py-[7px] rounded-[8px] flex items-center gap-[8px] text-[12.5px] leading-[16px] text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors text-left disabled:opacity-40";

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: -4, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.96 }}
      transition={POPOVER_SPRING}
      className="absolute left-0 top-[calc(100%+6px)] z-50 w-[268px] rounded-[13px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] p-[6px] flex flex-col gap-[2px]"
      style={{ backdropFilter: "blur(8px)" }}
    >
      <button type="button" onClick={onOpenBuildOptions} className={itemCls}>
        <Play className="w-[14px] h-[14px] text-[var(--profile-ink)]" />
        {t("Opções de Build & Workflow", "Build Options & Workflow")}
      </button>

      <div className="my-[3px] border-t border-[var(--divider)]" />
      <span className="px-[10px] py-[2px] text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--label-secondary)]">
        {t("Configurar projeto", "Configure project")}
      </span>
      <button type="button" onClick={() => onOpenSection("unreal")} className={itemCls}>
        <BrandIconUnreal className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Unreal & Mapas", "Unreal & Maps")}
      </button>
      <button type="button" onClick={() => onOpenSection("steam")} className={itemCls}>
        <BrandIconSteamMono className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Steam & Depots", "Steam & Depots")}
      </button>
      <button type="button" onClick={() => onOpenSection("source")} className={itemCls}>
        <BrandIconGitHub className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Código-fonte & Git", "Source & Git")}
      </button>
      <button type="button" onClick={() => onOpenSection("version")} className={itemCls}>
        <GitBranch className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Versionamento", "Versioning")}
      </button>
      <button type="button" onClick={() => onOpenSection("output")} className={itemCls}>
        <Settings2 className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Saída & Disco", "Output & Disk")}
      </button>

      <div className="my-[3px] border-t border-[var(--divider)]" />
      {hasRepoConfig && (
        <button type="button" onClick={onResetToRepo} className={itemCls}>
          <RotateCcw className="w-[14px] h-[14px] text-[var(--cyan)]" />
          {t("Redefinir para padrão do repo", "Reset to repo default")}
        </button>
      )}
      <button type="button" onClick={onSaveToRepo} className={itemCls}>
        <Save className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Salvar padrão no repositório", "Save default to repo")}
      </button>
      <button type="button" onClick={onExportConfig} className={itemCls}>
        <Download className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Exportar config (.json)…", "Export config (.json)…")}
      </button>
      <button type="button" onClick={onImportConfig} className={itemCls}>
        <Upload className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Importar config (.json)…", "Import config (.json)…")}
      </button>
      <div className="my-[3px] border-t border-[var(--divider)]" />
      <button
        type="button"
        onClick={onDelete}
        className="w-full px-[10px] py-[7px] rounded-[8px] flex items-center gap-[8px] text-[12.5px] leading-[16px] text-[var(--red)] hover:bg-[var(--tint-red)] cursor-pointer transition-colors text-left"
      >
        <Trash2 className="w-[14px] h-[14px]" />
        {t("Remover do Hub", "Remove from Hub")}
      </button>
    </motion.div>
  );
};

const BranchSwitcherPopover: React.FC<{
  projectDir: string;
  currentBranch: string;
  onSelectBranch: (branchName: string) => Promise<boolean>;
  onOpenGitBash: () => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}> = ({
  projectDir,
  currentBranch,
  onSelectBranch,
  onOpenGitBash,
  onClose,
  onShowToast,
}) => {
  const { t, lang } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [snapshot, setSnapshot] = useState<GitBranchesSnapshot | null>(() =>
    getCachedBranches(projectDir)
  );
  const [loading, setLoading] = useState<boolean>(() => !getCachedBranches(projectDir));
  const [fetching, setFetching] = useState(false);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [switchedOk, setSwitchedOk] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const loadRepo = async (showSpinnerIfEmpty = true) => {
    if (showSpinnerIfEmpty && !getCachedBranches(projectDir)) {
      setLoading(true);
    }
    try {
      const res = await api.gitListBranchesFast(projectDir);
      setCachedBranches(projectDir, res);
      setSnapshot(res);
    } catch {
      if (!snapshot) setSnapshot(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const cached = getCachedBranches(projectDir);
    if (cached) {
      setSnapshot(cached);
      setLoading(false);
    }
    void loadRepo(!cached);
  }, [projectDir]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (switchingTo) return;
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose, switchingTo]);

  const handleFetch = async () => {
    setFetching(true);
    setSwitchError(null);
    try {
      await api.gitFetch(projectDir);
      invalidateBranchesCache(projectDir);
      await loadRepo(false);
      onShowToast(t("Branches atualizadas com git fetch.", "Branches synced via git fetch."));
    } catch (e) {
      onShowToast(String(e));
    } finally {
      setFetching(false);
    }
  };

  const handlePickBranch = async (branchName: string, isCurrent: boolean) => {
    if (switchingTo || switchedOk) return;
    if (isCurrent) {
      onClose();
      return;
    }
    setSwitchError(null);
    setSwitchingTo(branchName);
    try {
      const ok = await onSelectBranch(branchName);
      if (ok) {
        setSwitchingTo(null);
        setSwitchedOk(branchName);
        window.setTimeout(() => {
          onClose();
        }, 420);
      } else {
        setSwitchingTo(null);
        setSwitchError(
          t(
            "Não foi possível trocar para esta branch. Verifique alterações pendentes.",
            "Could not switch to this branch. Check pending changes."
          )
        );
      }
    } catch (e) {
      setSwitchingTo(null);
      setSwitchError(String(e));
    }
  };

  const branches = useMemo(() => {
    const all = snapshot?.branches || [];
    const q = query.trim().toLowerCase();
    return all
      .filter((b) => !b.name.endsWith("/HEAD"))
      .filter((b) => (!q ? true : b.name.toLowerCase().includes(q)));
  }, [snapshot, query]);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: -3, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -3, scale: 0.98 }}
      transition={{ duration: 0.1 }}
      className="absolute right-0 top-[calc(100%+6px)] z-50 w-[305px] rounded-[14px] border border-[var(--glass-border)] bg-[var(--glass-bg)] shadow-[var(--shadow-popover)] p-[10px] flex flex-col gap-[8px]"
      style={{ backdropFilter: "blur(8px)" }}
    >
      <div className="relative">
        <Search className="w-[13px] h-[13px] text-[var(--label-secondary)] absolute left-[10px] top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          disabled={Boolean(switchingTo)}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Buscar branch local ou remota…", "Search local or remote branch…")}
          className="w-full h-[32px] pl-[30px] pr-[10px] rounded-[9px] bg-[var(--fill-primary)] border border-[var(--divider)] text-[12px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)] disabled:opacity-60"
          autoFocus
        />
      </div>

      <div className="max-h-[210px] overflow-y-auto flex flex-col gap-[2px]">
        {loading ? (
          <p className="px-[8px] py-[14px] text-center text-[12px] text-[var(--label-secondary)] m-0">
            {t("Carregando branches Git…", "Loading Git branches…")}
          </p>
        ) : !snapshot?.isGitRepo ? (
          <p className="px-[8px] py-[14px] text-center text-[12px] text-[var(--label-secondary)] m-0">
            {t(
              "Nenhum repositório Git encontrado nesta pasta.",
              "No Git repository found in this folder."
            )}
          </p>
        ) : branches.length === 0 ? (
          <p className="px-[8px] py-[14px] text-center text-[12px] text-[var(--label-secondary)] m-0">
            {t("Nenhuma branch correspondente.", "No matching branch.")}
          </p>
        ) : (
          branches.map((b) => {
            const isCur = b.isCurrent || b.name === currentBranch;
            const isSwitchingThis = switchingTo === b.name;
            const isConfirmedThis = switchedOk === b.name;

            return (
              <button
                key={`${b.isRemote ? "r" : "l"}-${b.fullName}`}
                type="button"
                disabled={Boolean(switchingTo) || Boolean(switchedOk)}
                onClick={() => void handlePickBranch(b.name, isCur)}
                className={`w-full px-[9px] py-[7px] rounded-[8px] border flex items-center justify-between gap-[8px] text-left cursor-pointer transition-all duration-150 disabled:cursor-default ${
                  isSwitchingThis
                    ? "bg-[var(--profile-soft)] border-[var(--profile-border)]"
                    : isConfirmedThis
                    ? "bg-[rgba(48,209,88,0.14)] border-[rgba(48,209,88,0.45)]"
                    : isCur
                    ? "bg-[var(--fill-primary)] border-transparent"
                    : "border-transparent hover:bg-[var(--fill-hover)]"
                } ${
                  (switchingTo && !isSwitchingThis) || (switchedOk && !isConfirmedThis)
                    ? "opacity-45"
                    : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-[6px]">
                    <span className="text-[12px] font-mono font-medium text-[var(--label-primary)] truncate">
                      {b.name}
                    </span>
                    {b.isRemote && (
                      <span className="px-[5px] py-[0.5px] rounded bg-[var(--fill-tertiary)] text-[9.5px] text-[var(--label-secondary)]">
                        remote
                      </span>
                    )}
                  </div>
                  {isSwitchingThis ? (
                    <span className="block text-[10.5px] font-medium text-[var(--profile-ink)] truncate mt-[1px]">
                      {t("Trocando para esta branch…", "Switching to this branch…")}
                    </span>
                  ) : isConfirmedThis ? (
                    <span className="block text-[10.5px] font-medium text-[var(--green)] truncate mt-[1px]">
                      {t("Branch ativa!", "Branch active!")}
                    </span>
                  ) : (
                    b.lastCommitShort && (
                      <span className="block text-[10.5px] text-[var(--label-secondary)] truncate">
                        {b.lastCommitShort}
                        {b.lastCommitDate
                          ? ` · ${formatRelativePtBr(b.lastCommitDate, lang)}`
                          : ""}
                      </span>
                    )
                  )}
                </div>
                {isSwitchingThis ? (
                  <Loader2 className="w-[14px] h-[14px] text-[var(--profile-ink)] animate-spin shrink-0" />
                ) : isConfirmedThis ? (
                  <Check className="w-[14px] h-[14px] text-[var(--green)] shrink-0" />
                ) : (
                  isCur && (
                    <Check className="w-[14px] h-[14px] text-[var(--green)] shrink-0" />
                  )
                )}
              </button>
            );
          })
        )}
      </div>

      {switchError && (
        <div className="rounded-[8px] border border-[rgba(255,69,58,0.4)] bg-[rgba(255,69,58,0.1)] px-[9px] py-[6px] text-[11px] leading-[15px] text-[var(--red)]">
          {switchError}
        </div>
      )}

      <div className="pt-[6px] border-t border-[var(--divider)] flex items-center justify-between gap-[6px]">
        <button
          type="button"
          disabled={fetching || Boolean(switchingTo) || !snapshot?.isGitRepo}
          onClick={() => void handleFetch()}
          className="h-[28px] px-[9px] rounded-[7px] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] border border-[var(--divider)] text-[11.5px] font-medium text-[var(--label-primary)] flex items-center gap-[5px] cursor-pointer disabled:opacity-40"
        >
          <RefreshCw className={`w-[12px] h-[12px] ${fetching ? "animate-spin" : ""}`} />
          {t("Sincronizar", "Fetch")}
        </button>

        {switchingTo ? (
          <span className="text-[11px] font-mono text-[var(--profile-ink)] truncate max-w-[155px]">
            {t("Aplicando checkout…", "Checking out…")}
          </span>
        ) : (
          <button
            type="button"
            disabled={Boolean(switchingTo)}
            onClick={() => {
              onClose();
              onOpenGitBash();
            }}
            className="h-[28px] px-[9px] rounded-[7px] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] border border-[var(--divider)] text-[11.5px] font-medium text-[var(--label-primary)] flex items-center gap-[5px] cursor-pointer disabled:opacity-40"
          >
            <BrandIconGitBash className="w-[12px] h-[12px]" />
            Git Bash
          </button>
        )}
      </div>
    </motion.div>
  );
};

const AddEngineModal: React.FC<{
  open: boolean;
  onClose: () => void;
  allEngines: EngineInstallation[];
  visibleEngines: EngineInstallation[];
  busy: boolean;
  errorMsg: string | null;
  onRestoreEngine: (e: EngineInstallation) => void;
  onPickFolder: () => void;
}> = ({
  open,
  onClose,
  allEngines,
  visibleEngines,
  busy,
  errorMsg,
  onRestoreEngine,
  onPickFolder,
}) => {
  const { t } = useI18n();
  const visibleKeys = useMemo(
    () => new Set(visibleEngines.map((e) => normalizePathKey(e.installDir))),
    [visibleEngines]
  );

  return (
    <ForgeModal open={open} onClose={onClose} maxWidth="max-w-[540px]">
      <div className="p-[22px] flex flex-col gap-[16px]">
        <div className="flex items-start gap-[12px]">
          <span className="h-[38px] w-[38px] rounded-[11px] bg-[var(--fill-primary)] border border-[var(--divider)] flex items-center justify-center text-[var(--label-primary)] shrink-0">
            <BrandIconUnreal className="w-[20px] h-[20px]" />
          </span>
          <div>
            <h3 className="text-[16px] leading-[20px] font-bold text-[var(--label-primary)] m-0">
              {t("Adicionar Unreal Engine", "Add Unreal Engine")}
            </h3>
            <p className="text-[12.5px] leading-[18px] text-[var(--label-secondary)] m-0 pt-[2px]">
              {t(
                "Escolha uma versão detectada no PC ou informe manualmente a pasta raiz da Engine (UE_5.6, UE_5.7, UE_5.8…).",
                "Pick a detected Engine on your PC or browse to your Unreal Engine root folder (UE_5.6, UE_5.7, UE_5.8…)."
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-[8px]">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--label-secondary)]">
            {t("Engines encontradas no sistema", "Detected on system")}
          </span>
          <div className="max-h-[210px] overflow-y-auto flex flex-col gap-[6px]">
            {allEngines.length === 0 ? (
              <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[12px] py-[12px] text-[12.5px] text-[var(--label-secondary)]">
                {t(
                  "Nenhuma Engine detectada automaticamente no registro ou pastas padrão.",
                  "No Engine was auto-detected in the registry or default Epic folders."
                )}
              </div>
            ) : (
              allEngines.map((eng) => {
                const alreadyVisible = visibleKeys.has(normalizePathKey(eng.installDir));
                return (
                  <div
                    key={eng.installDir}
                    className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-primary)] px-[12px] py-[9px] flex items-center justify-between gap-[10px]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-[var(--label-primary)] m-0 truncate">
                        {getEngineFolderLabel(eng)} · Unreal {eng.version}
                      </p>
                      <p className="text-[11px] font-mono text-[var(--label-secondary)] m-0 truncate">
                        {eng.installDir}
                      </p>
                    </div>
                    {alreadyVisible ? (
                      <ForgeStatusBadge tone="green">
                        ✓ {t("No Hub", "In Hub")}
                      </ForgeStatusBadge>
                    ) : (
                      <ForgeButton
                        variant="primary"
                        onClick={() => onRestoreEngine(eng)}
                      >
                        <Plus className="w-[13px] h-[13px]" />
                        {t("Adicionar", "Add")}
                      </ForgeButton>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-[10px] border border-[var(--red)]/35 bg-[var(--tint-red)] px-[12px] py-[9px] text-[12px] text-[var(--red)] flex items-start gap-[8px]">
            <AlertTriangle className="w-[15px] h-[15px] shrink-0 mt-[1px]" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="pt-[8px] border-t border-[var(--divider)] flex items-center justify-between gap-[10px]">
          <ForgeButton variant="secondary" disabled={busy} onClick={onPickFolder}>
            <FolderOpen className="w-[14px] h-[14px] text-[#F59E0B]" />
            {busy
              ? t("Verificando Engine…", "Verifying Engine…")
              : t("Procurar pasta manualmente…", "Browse Engine folder…")}
          </ForgeButton>
          <ForgeButton variant="ghost" onClick={onClose}>
            {t("Fechar", "Close")}
          </ForgeButton>
        </div>
      </div>
    </ForgeModal>
  );
};

const AddGameModal: React.FC<{
  open: boolean;
  onClose: () => void;
  templateProfile: BuildProfile;
  allProfiles: BuildProfile[];
  visibleEngines: EngineInstallation[];
  initialEngineId: string | null;
  onSubmit: (params: {
    uprojectPath: string;
    engineId: string;
    steamAppId: string;
    quickInfo: HubProjectQuickInfo | null;
    importedRawJson?: string | null;
  }) => Promise<void>;
}> = ({ open, onClose, templateProfile, allProfiles, visibleEngines, initialEngineId, onSubmit }) => {
  const { t } = useI18n();
  const [engineId, setEngineId] = useState(
    initialEngineId || visibleEngines[0]?.id || ""
  );
  const [uprojectPath, setUprojectPath] = useState("");
  const [steamAppId, setSteamAppId] = useState("");
  const [quickInfo, setQuickInfo] = useState<HubProjectQuickInfo | null>(null);
  const [repoStatus, setRepoStatus] = useState<ProjectRepoConfigStatus | null>(null);
  const [importedJsonName, setImportedJsonName] = useState<string | null>(null);
  const [importedRawJson, setImportedRawJson] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEngineId(initialEngineId || visibleEngines[0]?.id || "");
      setUprojectPath("");
      setSteamAppId("");
      setQuickInfo(null);
      setRepoStatus(null);
      setImportedJsonName(null);
      setImportedRawJson(null);
      setErrorMsg(null);
    }
  }, [open, initialEngineId, visibleEngines]);

  const handlePickUproject = async () => {
    setErrorMsg(null);
    const picked = await api.pickFile(
      t("Selecionar arquivo .uproject", "Select .uproject file"),
      [{ name: "Unreal Project", extensions: ["uproject"] }]
    );
    if (!picked) return;
    setUprojectPath(picked);
    setInspecting(true);
    try {
      const [info, repoCfg] = await Promise.all([
        api.inspectHubProjectQuick(picked),
        api
          .inspectProjectRepoConfig({
            ...templateProfile,
            uprojectPath: picked,
          })
          .catch(() => null),
      ]);
      setQuickInfo(info);
      setRepoStatus(repoCfg);
      if (repoCfg?.found && repoCfg.config?.steamConfig?.appId) {
        setSteamAppId(repoCfg.config.steamConfig.appId);
      }
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setInspecting(false);
    }
  };

  const handlePickManualJson = async () => {
    setErrorMsg(null);
    const picked = await api.pickFile(
      t("Importar arquivo JSON de configuração (opcional)", "Import JSON build config (optional)"),
      [{ name: "JSON Config", extensions: ["json"] }]
    );
    if (!picked) return;
    try {
      const raw = await api.readTextFile(picked);
      setImportedRawJson(raw);
      setImportedJsonName(picked.split(/[/\\]/).pop() || picked);
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  const handleSave = async () => {
    if (!uprojectPath.trim()) {
      setErrorMsg(
        t("Selecione um arquivo .uproject primeiro.", "Select a .uproject file first.")
      );
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        uprojectPath: uprojectPath.trim(),
        engineId,
        steamAppId: steamAppId.trim(),
        quickInfo,
        importedRawJson,
      });
      onClose();
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ForgeModal open={open} onClose={onClose} maxWidth="max-w-[540px]">
      <div className="p-[22px] flex flex-col gap-[16px]">
        <div>
          <h3 className="text-[16px] leading-[20px] font-bold text-[var(--label-primary)] m-0">
            {t("Adicionar Projeto ao Hub", "Add Project to Hub")}
          </h3>
          <p className="text-[12.5px] leading-[18px] text-[var(--label-secondary)] m-0 pt-[2px]">
            {t(
              "Selecione o .uproject do jogo. O app detecta automaticamente a config de build do repositório (Shipping / Development, mapas e Steam).",
              "Select the game's .uproject. The app automatically loads repository build configs (Shipping / Development, maps, and Steam)."
            )}
          </p>
        </div>

        {/* Engine select */}
        <div className="flex flex-col gap-[6px]">
          <label className="text-[12px] font-medium text-[var(--label-secondary)]">
            {t("Engine associada", "Target Engine")}
          </label>
          <select
            value={engineId}
            onChange={(e) => setEngineId(e.target.value)}
            className="h-[38px] px-[12px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[13px] text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
          >
            {visibleEngines.map((eng) => (
              <option key={eng.installDir} value={eng.id}>
                {getEngineFolderLabel(eng)} · Unreal {eng.version} ({eng.installDir})
              </option>
            ))}
          </select>
        </div>

        {/* .uproject file picker */}
        <div className="flex flex-col gap-[6px]">
          <label className="text-[12px] font-medium text-[var(--label-secondary)]">
            {t("Projeto Unreal (.uproject)", "Unreal Project (.uproject)")}
          </label>
          <div className="flex items-center gap-[8px]">
            <input
              type="text"
              readOnly
              value={uprojectPath}
              placeholder={t(
                "Clique em Procurar para selecionar o .uproject…",
                "Click Browse to select your .uproject…"
              )}
              className="flex-1 h-[38px] px-[12px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] text-[12.5px] font-mono text-[var(--label-primary)] outline-none"
            />
            <ForgeButton variant="secondary" onClick={() => void handlePickUproject()}>
              <FolderOpen className="w-[14px] h-[14px] text-[#F59E0B]" />
              {inspecting ? t("Lendo…", "Reading…") : t("Procurar…", "Browse…")}
            </ForgeButton>
          </div>
        </div>

        {quickInfo && (
          <div className="rounded-[11px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[12px] flex flex-col gap-[10px]">
            <div className="flex items-center gap-[12px]">
              <ProjectCoverCard
                thumbnailUrl={quickInfo.thumbnailDataUrl || null}
                projectName={quickInfo.displayName || quickInfo.projectName}
                palette={resolveSingleProjectCoverPalette(
                  { id: "__add_game_preview__", uprojectPath },
                  [...allProfiles, { id: "__add_game_preview__", uprojectPath }]
                )}
                size="sm"
              />
              <div className="min-w-0 flex-1 text-[12px]">
                <p className="font-semibold text-[var(--label-primary)] m-0 truncate">
                  {quickInfo.displayName} · v{quickInfo.iniProjectVersion}
                </p>
                <p className="text-[var(--label-secondary)] m-0 truncate">
                  {quickInfo.hasCppSource ? "C++ + Blueprints" : "Blueprints"} ·{" "}
                  {quickInfo.gitBranch
                    ? `Git: ${quickInfo.gitBranch}`
                    : t("Sem repositório Git", "No Git repo")}
                  {quickInfo.githubOwnerRepo ? ` (${quickInfo.githubOwnerRepo})` : ""}
                </p>
              </div>
            </div>

            {repoStatus?.found && repoStatus.config ? (
              <div className="rounded-[8px] border border-[var(--green)]/30 bg-[var(--tint-green)] px-[10px] py-[8px] text-[11.5px] text-[var(--green)] flex flex-col gap-[3px]">
                <span className="font-semibold">
                  ✓{" "}
                  {t(
                    `Configuração carregada do repositório (${repoStatus.fileName})`,
                    `Repository config detected (${repoStatus.fileName})`
                  )}
                </span>
                <span className="opacity-90">
                  {repoStatus.availablePresets.length > 0
                    ? t(
                        `Presets prontos: ${repoStatus.availablePresets.join(", ")}`,
                        `Included presets: ${repoStatus.availablePresets.join(", ")}`
                      )
                    : t(
                        `Mapas, flags UAT e configurações Steam serão aplicados automaticamente.`,
                        `Maps, UAT flags, and Steam settings will be applied automatically.`
                      )}
                </span>
              </div>
            ) : (
              <div className="rounded-[8px] border border-[var(--divider)] bg-[var(--fill-primary)] px-[10px] py-[8px] text-[11.5px] text-[var(--label-secondary)]">
                {t(
                  "Nenhum unreal-build.config.json encontrado no repo ainda — usará os padrões do DefaultGame.ini / DefaultEngine.ini.",
                  "No unreal-build.config.json found in the repo yet — using DefaultGame.ini / DefaultEngine.ini defaults."
                )}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-[10px] items-end">
          <div className="flex flex-col gap-[6px]">
            <label className="text-[12px] font-medium text-[var(--label-secondary)]">
              {t("Steam App ID (opcional)", "Steam App ID (optional)")}
            </label>
            <input
              type="text"
              value={steamAppId}
              onChange={(e) => setSteamAppId(e.target.value)}
              placeholder="2941200"
              className="h-[38px] px-[12px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-primary)] text-[13px] font-mono text-[var(--label-primary)] outline-none focus:border-[var(--profile-border)]"
            />
          </div>

          <div className="flex flex-col gap-[6px]">
            <label className="text-[12px] font-medium text-[var(--label-secondary)]">
              {t("Config externa (.json opcional)", "External JSON (optional)")}
            </label>
            <ForgeButton variant="secondary" onClick={() => void handlePickManualJson()}>
              <Upload className="w-[14px] h-[14px]" />
              {importedJsonName
                ? importedJsonName
                : t("Importar .json…", "Import .json…")}
            </ForgeButton>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-[10px] border border-[var(--red)]/35 bg-[var(--tint-red)] px-[12px] py-[8px] text-[12px] text-[var(--red)]">
            {errorMsg}
          </div>
        )}

        <div className="pt-[8px] border-t border-[var(--divider)] flex items-center justify-end gap-[8px]">
          <ForgeButton variant="ghost" onClick={onClose}>
            {t("Cancelar", "Cancel")}
          </ForgeButton>
          <ForgeButton
            variant="primary"
            disabled={submitting}
            onClick={() => void handleSave()}
          >
            <Plus className="w-[14px] h-[14px]" />
            {submitting
              ? t("Salvando…", "Saving…")
              : t("Adicionar Projeto", "Add Project")}
          </ForgeButton>
        </div>
      </div>
    </ForgeModal>
  );
};

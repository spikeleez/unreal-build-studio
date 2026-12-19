import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FileCode2,
  FolderOpen,
  GitBranch,
  ListChecks,
  Loader2,
  Lock,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ScanSearch,
  SlidersHorizontal,
  Terminal,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../api/tauri";
import type { HubGameProfileRequest } from "../app/useAppController";
import {
  getCachedHubQuick,
  invalidateBranchesCache,
  setCachedHubQuick,
  warmBranchesInBackground,
} from "../app/services/fastCache";
import { BranchSwitcherPopover } from "../components/BranchSwitcherPopover";
import { ForgePopover } from "../components/ForgePopover";
import {
  BrandIconGitBash,
  BrandIconRider,
  BrandIconSteamMono,
  BrandIconUnreal,
  BrandIconVisualStudio,
  BrandIconVsCode,
  PlatformBrandIcon,
} from "../components/BrandIcons";
import { ProjectCoverCard } from "../components/ProjectCoverCard";
import {
  ProjectAuditModal,
  type ProjectFixRequest,
} from "../components/hub/ProjectAuditModal";
import {
  ForgeButton,
  ForgeCheckbox,
  ForgeConfirmDialog,
  ForgeFieldLabel,
  ForgeModal,
  ForgeSelect,
  ForgeTextField,
  ForgePageHeader,
  ForgeStatusBadge,
  type ScreenId,
} from "../components/ForgeUI";
import { useMotionTokens } from "../components/motion/MotionPreference";
import { useI18n } from "../i18n";
import {
  formatConfigurationsLabel,
  getSelectedConfigurations,
  getSteamUploadConfiguration,
} from "../utils/buildConfigurations";
import type {
  BuildHistoryEntry,
  BuildProfile,
  CppCompileProgressEvent,
  DiskVolumeInfo,
  EngineInstallation,
  GitBranchPullResult,
  GitRepoStatus,
  GlobalSettings,
  HubProjectQuickInfo,
  IdeInstallation,
  PipelineProgressEvent,
  ProjectInspection,
  ProjectRepoConfigStatus,
} from "../types/models";
import {
  findLocalBranchInfo,
  formatBytes,
  formatCheckoutBranchMessage,
  formatDurationSecs,
  formatPullBranchMessage,
  resolveEngineForProfile,
  getEngineFolderLabel,
} from "../utils/format";
import { resolveSingleProjectCoverPalette, resolveUniqueProjectCoverMap } from "../utils/projectCover";
import { getParentDir, normalizePathKey } from "../utils/paths";
import { computeSmartVersionSummary } from "../utils/smartVersioning";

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
  runningProfileId: string | null;
  runProgress: PipelineProgressEvent | null;
  elapsedSecs: number;
  cppCompileByProfile: Record<string, CppCompileProgressEvent>;
  onPersistSettings: (next: GlobalSettings) => Promise<void>;
  onRescanEnvironment: () => Promise<void>;
  onOpenAutoDetect: () => void;
  onCompileProjectCpp: (
    profile: BuildProfile,
    engineIdOverride: string | null,
    openAfterCompile?: boolean,
    onlyIfNeeded?: boolean
  ) => Promise<void>;
  onDismissCppCompile: (profileId: string) => void;
  onSelectProfile: (id: string) => void;
  onChangeProfile: (updated: BuildProfile) => void;
  onSaveSpecificProfile: (updated: BuildProfile) => Promise<void>;
  onCreateGameProfile: (params: HubGameProfileRequest) => Promise<unknown>;
  onResetToRepo: (p: BuildProfile) => Promise<void>;
  onSaveToRepo: (p: BuildProfile) => Promise<void>;
  onExportConfig: (p: BuildProfile) => void;
  onImportConfig: () => Promise<void>;
  onDeleteProfiles: (profiles: BuildProfile[]) => Promise<number>;
  onRefreshActiveGit: () => Promise<void>;
  onNavigate: (s: ScreenId) => void;
  onOpenProject: (profile: BuildProfile, screen?: ScreenId) => void;
  onQuickStartPlatformBuild: (profile: BuildProfile, platform: "Win64" | "Android" | "Linux") => Promise<void>;
  onOpenPlatformBuild: (profile: BuildProfile) => Promise<void>;
  onOpenBuildDetails: (entry: BuildHistoryEntry) => void;
  onCancelPipeline: () => void;
  onShowToast: (msg: string) => void;
}

const PLATFORM_PILLS: { id: "Win64" | "Android" | "Linux"; label: string }[] = [
  { id: "Win64", label: "Windows" },
  { id: "Android", label: "Android" },
  { id: "Linux", label: "Linux" },
];

function summarizeNames(profiles: readonly BuildProfile[], max = 4): string {
  const names = profiles.slice(0, max).map((p) => `"${p.name}"`);
  const rest = profiles.length - names.length;
  return rest > 0 ? `${names.join(", ")} +${rest}` : names.join(", ");
}

interface PendingRemoval {
  profiles: BuildProfile[];
  /** Set when the removal comes from removing the engine itself. */
  engine: EngineInstallation | null;
}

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
  runningProfileId,
  runProgress,
  elapsedSecs,
  cppCompileByProfile,
  onPersistSettings,
  onRescanEnvironment,
  onOpenAutoDetect,
  onCompileProjectCpp,
  onDismissCppCompile,
  onSelectProfile,
  onSaveSpecificProfile,
  onCreateGameProfile,
  onResetToRepo,
  onSaveToRepo,
  onExportConfig,
  onImportConfig,
  onDeleteProfiles,
  onRefreshActiveGit,
  onNavigate,
  onOpenProject,
  onQuickStartPlatformBuild,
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
  const engineMenuAnchorRef = useRef<HTMLElement | null>(null);
  const projectMenuAnchorRef = useRef<HTMLElement | null>(null);
  const branchAnchorRef = useRef<HTMLElement | null>(null);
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

  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [auditOpen, setAuditOpen] = useState(false);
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

  const { groupedByEngine, unassignedProfiles } = useMemo(() => {
    const groups = new Map<string, BuildProfile[]>();
    const unassigned: BuildProfile[] = [];
    for (const eng of visibleEngines) {
      groups.set(normalizePathKey(eng.installDir), []);
    }
    const ordered = [...configuredProfiles].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name)
    );
    for (const p of ordered) {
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
      } else {
        unassigned.push(p);
      }
    }
    return { groupedByEngine: groups, unassignedProfiles: unassigned };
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

  const hideEngine = async (engine: EngineInstallation, removedProjects: number) => {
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
    onShowToast(
      removedProjects > 0
        ? t(
            `Engine ${getEngineFolderLabel(engine)} e ${removedProjects} projeto(s) removidos do Hub.`,
            `Engine ${getEngineFolderLabel(engine)} and ${removedProjects} project(s) removed from Hub.`
          )
        : t(
            `Engine ${getEngineFolderLabel(engine)} removida do Hub.`,
            `Engine ${getEngineFolderLabel(engine)} removed from Hub.`
          )
    );
  };

  const projectsOfEngine = (engine: EngineInstallation): BuildProfile[] =>
    groupedByEngine.get(normalizePathKey(engine.installDir)) ?? [];

  const requestRemoveEngine = (engine: EngineInstallation) => {
    setOpenEngineMenuId(null);
    const projects = projectsOfEngine(engine);
    if (projects.length === 0) {
      void hideEngine(engine, 0);
      return;
    }
    setPendingRemoval({ profiles: projects, engine });
  };

  const requestRemoveProjects = (projects: BuildProfile[]) => {
    setOpenEngineMenuId(null);
    setOpenProjectMenuId(null);
    if (projects.length > 0) setPendingRemoval({ profiles: projects, engine: null });
  };

  const toggleSelected = (ids: readonly string[], selected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (selected) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const confirmRemoval = async () => {
    if (!pendingRemoval) return;
    const { profiles: targets, engine } = pendingRemoval;
    setDeleting(true);
    try {
      // Settings are written before the profiles go, so the active-profile switch that follows
      // a delete never persists over the hidden-engine list.
      if (engine) await hideEngine(engine, targets.length);
      const removed = await onDeleteProfiles(targets);
      if (!engine) {
        onShowToast(
          t(`${removed} projeto(s) removido(s) do Hub.`, `${removed} project(s) removed from Hub.`)
        );
      }
      if (selectionMode) exitSelectionMode();
    } finally {
      setDeleting(false);
      setPendingRemoval(null);
    }
  };

  const applyProjectFixes = async (requests: ProjectFixRequest[]) => {
    const toRemove = requests.filter((r) => r.fix.kind === "remove").map((r) => r.profile);
    let relinked = 0;
    for (const { profile, fix } of requests) {
      if (fix.kind === "link" || fix.kind === "unlink") {
        await onSaveSpecificProfile({
          ...profile,
          engineIdOverride: fix.kind === "link" ? fix.engineId : null,
        });
        relinked += 1;
      }
    }
    const removed = toRemove.length > 0 ? await onDeleteProfiles(toRemove) : 0;
    setReloadNonce((n) => n + 1);
    onShowToast(
      t(
        `Projetos verificados: ${relinked} movido(s), ${removed} removido(s) do Hub.`,
        `Projects checked: ${relinked} moved, ${removed} removed from Hub.`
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

  const handleDetectOnPc = () => {
    onOpenAutoDetect();
  };

  const handleOpenUnrealEditor = async (p: BuildProfile, eng: EngineInstallation) => {
    const engineId = p.engineIdOverride || eng.id;
    if (settings.autoCompileCppOnEditorLaunch !== false) {
      await onCompileProjectCpp(p, engineId, true, true);
      return;
    }
    try {
      await api.openInUnrealEditor(p.uprojectPath, engineId);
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

      onShowToast(formatCheckoutBranchMessage(confirmedBranch, nextStatus, t));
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

  const handlePullBranch = async (
    targetProfile: BuildProfile,
    projectDir: string,
    branchName: string
  ): Promise<GitBranchPullResult | null> => {
    const res = await api.gitPullBranch(projectDir, branchName, false);
    invalidateBranchesCache(projectDir);
    const upKey = normalizePathKey(targetProfile.uprojectPath);
    setQuickMap((prev) => {
      const cur = prev[upKey];
      if (!cur) return prev;
      const updatedQuick: HubProjectQuickInfo = {
        ...cur,
        gitBranch: res.status.currentBranch || cur.gitBranch,
        gitDirty: res.status.isDirty,
      };
      setCachedHubQuick(targetProfile.uprojectPath, updatedQuick);
      return { ...prev, [upKey]: updatedQuick };
    });
    warmBranchesInBackground(projectDir);
    if (targetProfile.id === activeProfile.id) {
      await onRefreshActiveGit();
    }
    onShowToast(formatPullBranchMessage(res, t));
    return res;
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
      <ForgePageHeader
        breadcrumb={t("HUB  /  VISÃO GERAL", "HUB  /  OVERVIEW")}
        rightMeta=""
        actions={
          <>
            <span className="hidden lg:inline-flex items-center px-[10px] py-[6px] rounded-full bg-[var(--fill-tertiary)] border border-[var(--divider)] text-[11px] font-medium text-[var(--label-secondary)] mr-[4px]">
              {t(
                `${visibleEngines.length} engines · ${configuredProfiles.length} jogos`,
                `${visibleEngines.length} engines · ${configuredProfiles.length} games`
              )}
            </span>
            <ForgeButton
              variant="secondary"
              onClick={() => (selectionMode ? exitSelectionMode() : setSelectionMode(true))}
              disabled={configuredProfiles.length === 0}
            >
              <ListChecks className="w-[14px] h-[14px]" />
              {selectionMode ? t("Concluir seleção", "Done selecting") : t("Selecionar", "Select")}
            </ForgeButton>
            <ForgeButton
              variant="secondary"
              onClick={() => setAuditOpen(true)}
              disabled={configuredProfiles.length === 0}
            >
              <ScanSearch className="w-[14px] h-[14px]" />
              {t("Verificar projetos", "Check projects")}
            </ForgeButton>
            <ForgeButton
              variant="secondary"
              onClick={() => void onImportConfig()}
            >
              <Upload className="w-[14px] h-[14px]" />
              {t("Importar Perfil", "Import Profile")}
            </ForgeButton>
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
          </>
        }
      />

      {/* Scrollable Hub Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-[var(--density-page-px)] pb-[24px] flex flex-col gap-[var(--density-gap)]">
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
                        {selectionMode && engineProjects.length > 0 && (
                          <ForgeCheckbox
                            checked={engineProjects.every((p) => selectedIds.has(p.id))}
                            onChange={(checked) =>
                              toggleSelected(
                                engineProjects.map((p) => p.id),
                                checked
                              )
                            }
                            label={t("Todos desta engine", "All in this engine")}
                          />
                        )}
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
                        onClick={(e) => {
                          engineMenuAnchorRef.current = e.currentTarget;
                          setOpenEngineMenuId(menuOpen ? null : engineKey);
                        }}
                        title={t("Opções da Engine", "Engine options")}
                        className="h-[34px] w-[34px] rounded-[10px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:bg-[var(--fill-hover)] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer transition-colors"
                      >
                        <MoreHorizontal className="w-[16px] h-[16px]" />
                      </button>

                      <EngineContextMenu
                            open={menuOpen}
                            anchorRef={engineMenuAnchorRef}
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
                            onRemoveEngine={() => requestRemoveEngine(engine)}
                            projectCount={engineProjects.length}
                            onRemoveProjects={() => requestRemoveProjects(engineProjects)}
                          />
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
                        const isLiveRunning =
                          isRunning &&
                          (runningProfileId ? runningProfileId === proj.id : isActive);
                        const steamReady =
                          proj.steamConfig.enabledInPipeline &&
                          Boolean(proj.steamConfig.appId.trim());
                        const q = quickMap[normalizePathKey(proj.uprojectPath)] ?? null;
                        const projDir =
                          (isActive ? inspection?.projectDir : q?.projectDir) ||
                          getParentDir(proj.uprojectPath);
                        const gitRoot =
                          (isActive ? gitStatus?.repoRoot : q?.gitRepoRoot) || projDir;
                        const dispName =
                          (isActive ? inspection?.displayName : q?.displayName) ||
                          proj.name;
                        const smartVer = computeSmartVersionSummary(proj, history);
                        const thumbUrl =
                          (isActive
                            ? inspection?.thumbnailDataUrl
                            : null) || q?.thumbnailDataUrl || null;
                        const branchText =
                          (isActive ? gitStatus?.currentBranch : q?.gitBranch) ||
                          proj.gitConfig.targetBranch ||
                          "main";
                        const activeBranchBehind = isActive
                          ? findLocalBranchInfo(gitStatus, branchText)?.behind ?? 0
                          : 0;
                        const dirty = isActive
                          ? Boolean(gitStatus?.isDirty)
                          : Boolean(q?.gitDirty);
                        const lastProjBuild =
                          history.find((h) => h.profileId === proj.id) ?? null;

                        const switchingTargetBranch = switchingBranchByProfile[proj.id] ?? null;
                        const justSwitchedBranch = justSwitchedBranchByProfile[proj.id] ?? null;
                        const livePercent = Math.max(4, Math.min(100, runProgress?.percent ?? 12));
                        const cppCompile = cppCompileByProfile[proj.id] ?? null;
                        const isCppCompiling = Boolean(cppCompile && !cppCompile.done);

                        return (
                          <div
                            key={proj.id}
                            className={`rounded-[13px] border transition-all duration-200 ease-out px-[var(--density-card-px)] py-[var(--density-card-py)] flex flex-col gap-[var(--density-gap)] ${
                              isLiveRunning || isCppCompiling
                                ? "border-[var(--cyan)]/45 bg-[var(--tint-cyan)]/35"
                                : selectionMode && selectedIds.has(proj.id)
                                ? "border-[var(--profile-accent)]/60 bg-[var(--profile-tint)]/45"
                                : openProjectMenuId === proj.id
                                ? "border-[var(--profile-accent)]/45 bg-[var(--fill-hover)]/65"
                                : "border-[var(--divider)] bg-[var(--fill-primary)]/45 hover:bg-[var(--fill-hover)]/55"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-[14px] flex-wrap xl:flex-nowrap">
                            {/* Left: Cover + Info + Direct Monochrome Tool Icons */}
                            <div className="flex items-center gap-[14px] min-w-0 flex-1">
                              {selectionMode && (
                                <ForgeCheckbox
                                  checked={selectedIds.has(proj.id)}
                                  onChange={(checked) => toggleSelected([proj.id], checked)}
                                />
                              )}
                              <button
                                type="button"
                                onClick={() => onOpenProject(proj)}
                                title={t("Abrir a página do projeto", "Open the project page")}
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
                                {/* Top line: Name + Smart Version Pill + Last Build Status + External Tool Icons + (···) */}
                                <div className="flex items-center gap-[8px] flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => onOpenProject(proj)}
                                    title={t("Abrir informações e configurações do projeto", "Open project info & settings")}
                                    className="text-[14.5px] leading-[19px] font-bold text-[var(--label-primary)] hover:text-[var(--profile-ink)] transition-colors cursor-pointer truncate max-w-[230px] text-left"
                                  >
                                    {dispName}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onOpenProject(proj, "project_version")}
                                    title={t(
                                      "Versionamento Inteligente — clique para ajustar incremento",
                                      "Smart Versioning — click to adjust increment"
                                    )}
                                    className="cursor-pointer hover:brightness-110 transition-all"
                                  >
                                    <ForgeStatusBadge tone="accent" className="font-mono-code">
                                      {smartVer.lastBuildNumber !== null
                                        ? `v${smartVer.lastVersion} · #${smartVer.lastBuildNumber} → #${smartVer.nextBuildNumber}`
                                        : `v${smartVer.nextVersion} · #${smartVer.nextBuildNumber}`}
                                    </ForgeStatusBadge>
                                  </button>

                                  {isLiveRunning ? (
                                    <button
                                      type="button"
                                      onClick={() => onNavigate("run")}
                                      className="cursor-pointer hover:brightness-110 transition-all"
                                    >
                                      <ForgeStatusBadge tone="cyan">
                                        ● {t("Compilando", "Building")} {proj.unrealConfig.platform}
                                      </ForgeStatusBadge>
                                    </button>
                                  ) : (
                                    lastProjBuild && (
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
                                          ●{" "}
                                          {lastProjBuild.status === "success"
                                            ? t("Sucesso", "Success")
                                            : lastProjBuild.status === "failed"
                                            ? t("Falha", "Failed")
                                            : t("Cancelada", "Cancelled")}
                                        </ForgeStatusBadge>
                                      </button>
                                    )
                                  )}

                                  {/* External Quick Launchers ONLY + Centralized (···) */}
                                  <div className="flex items-center gap-[6px] pl-[4px] flex-wrap">
                                    <HubToolIconButton
                                      title={t("Abrir pasta do projeto no Explorer", "Open project folder in Explorer")}
                                      onClick={() => void handleOpenExplorer(projDir)}
                                    >
                                      <FolderOpen className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                    </HubToolIconButton>

                                    <HubToolIconButton
                                      title={
                                        settings.autoCompileCppOnEditorLaunch !== false
                                          ? t(
                                              "Abrir no Unreal Editor (compila C++ automaticamente se necessário)",
                                              "Open in Unreal Editor (auto-compiles C++ if needed)"
                                            )
                                          : t("Abrir no Unreal Editor", "Open in Unreal Editor")
                                      }
                                      dimmed={isCppCompiling}
                                      onClick={() => void handleOpenUnrealEditor(proj, engine)}
                                    >
                                      {isCppCompiling ? (
                                        <Loader2 className="w-[15px] h-[15px] animate-spin text-[var(--cyan)]" />
                                      ) : (
                                        <BrandIconUnreal className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                      )}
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

                                    {/* Centralized Project Overlay Menu (···) */}
                                    <div className="relative">
                                      <HubToolIconButton
                                        title={t(
                                          "Mais ações do projeto",
                                          "More project actions"
                                        )}
                                        onClick={(e) => {
                                          projectMenuAnchorRef.current = e.currentTarget;
                                          setOpenProjectMenuId(
                                            openProjectMenuId === proj.id ? null : proj.id
                                          );
                                        }}
                                      >
                                        <MoreHorizontal className="w-[16px] h-[16px] text-[var(--label-primary)]" />
                                      </HubToolIconButton>
                                          <ProjectMoreMenu
                                            open={openProjectMenuId === proj.id}
                                            anchorRef={projectMenuAnchorRef}
                                            projectName={dispName}
                                            hasRepoConfig={Boolean(q?.hasRepoConfig)}
                                            isCppCompiling={isCppCompiling}
                                            onClose={() => setOpenProjectMenuId(null)}
                                            onConfigureProject={() => {
                                              setOpenProjectMenuId(null);
                                              onOpenProject(proj, "project_overview");
                                            }}
                                            onCompileCpp={() => {
                                              setOpenProjectMenuId(null);
                                              void onCompileProjectCpp(
                                                proj,
                                                proj.engineIdOverride || engine.id,
                                                false,
                                                false
                                              );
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
                                            onDelete={() => requestRemoveProjects([proj])}
                                          />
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

                            {/* Right: Branch Switcher Pill + 1-Click Direct Platform Build Capsule */}
                            <div className="flex flex-col items-end gap-[8px] shrink-0">
                              {/* Branch Pill + Popover */}
                              <div className="relative">
                                <button
                                  type="button"
                                  onMouseEnter={() => warmBranchesInBackground(gitRoot)}
                                  onClick={(e) => {
                                    branchAnchorRef.current = e.currentTarget;
                                    setBranchPopoverProfileId(
                                      branchPopoverProfileId === proj.id
                                        ? null
                                        : proj.id
                                    );
                                  }}
                                  title={
                                    switchingTargetBranch
                                      ? t(
                                          `Trocando para "${switchingTargetBranch}"…`,
                                          `Switching to "${switchingTargetBranch}"…`
                                        )
                                      : t(
                                          `${branchText} — Clique para trocar de branch Git`,
                                          `${branchText} — Click to switch Git branch`
                                        )
                                  }
                                  className={`h-[30px] max-w-[340px] px-[10px] rounded-[9px] border flex items-center gap-[6px] text-[12px] font-mono cursor-pointer transition-all duration-200 active:scale-[0.98] ${
                                    switchingTargetBranch
                                      ? "border-[var(--profile-accent)] bg-[var(--profile-tint)] text-[var(--label-primary)]"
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
                                  {activeBranchBehind > 0 && !switchingTargetBranch && (
                                    <span
                                      className="inline-flex items-center gap-[1px] px-[4px] py-[0.5px] rounded bg-[rgba(255,214,10,0.16)] text-[10px] font-mono text-[var(--yellow)] shrink-0"
                                      title={t(
                                        `${activeBranchBehind} commit(s) atrás do remoto`,
                                        `${activeBranchBehind} commit(s) behind remote`
                                      )}
                                    >
                                      <ArrowDown className="w-[9px] h-[9px]" />
                                      {activeBranchBehind}
                                    </span>
                                  )}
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

                                    <BranchSwitcherPopover
                                      open={branchPopoverProfileId === proj.id}
                                      anchorRef={branchAnchorRef}
                                      projectDir={gitRoot}
                                      currentBranch={branchText}
                                      onSelectBranch={(b) =>
                                        handleCheckoutBranch(proj, gitRoot, b)
                                      }
                                      onPullBranch={(b) =>
                                        handlePullBranch(proj, gitRoot, b)
                                      }
                                      onOpenGitBash={() => void handleOpenGitBash(gitRoot)}
                                      onClose={() => setBranchPopoverProfileId(null)}
                                      onShowToast={onShowToast}
                                    />
                              </div>

                              {/* 1-Click Direct Platform Build Icons */}
                              <div
                                className={`h-[36px] rounded-[11px] border px-[8px] flex items-center gap-[4px] ${
                                  isLiveRunning
                                    ? "border-[var(--cyan)]/45 bg-[var(--tint-cyan)]/40"
                                    : "border-[var(--divider)] bg-[var(--fill-secondary)]"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => void onOpenPlatformBuild(proj)}
                                  title={
                                    steamReady
                                      ? t(
                                          "Windows e Linux compilam e enviam para a Steam; Android só compila. Clique para abrir a tela de Build e escolher só build ou só Steam.",
                                          "Windows and Linux build and upload to Steam; Android only builds. Click to open the Build screen and choose build only or Steam only."
                                        )
                                      : t(
                                          "Steam desativada no pipeline deste projeto: os botões só compilam. Clique para abrir a tela de Build.",
                                          "Steam is disabled in this project's pipeline: the buttons only build. Click to open the Build screen."
                                        )
                                  }
                                  className={`h-[26px] px-[6px] rounded-[7px] text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-[var(--fill-hover)] transition-colors ${
                                    isLiveRunning
                                      ? "text-[var(--cyan)]"
                                      : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                                  }`}
                                >
                                  {isLiveRunning
                                    ? t("Compilando:", "Building:")
                                    : steamReady
                                      ? t("Build + Steam:", "Build + Steam:")
                                      : t("Só build:", "Build only:")}
                                </button>
                                {PLATFORM_PILLS.map((plat) => {
                                  const isActiveRunningPlat =
                                    isLiveRunning && proj.unrealConfig.platform === plat.id;
                                  const willSteam = plat.id !== "Android" && steamReady;
                                  const cfgs = getSelectedConfigurations(proj.unrealConfig);
                                  const cfgLabel = formatConfigurationsLabel(cfgs);
                                  const steamTarget = proj.steamConfig.setLiveBranch || "upload";
                                  const steamCfg =
                                    cfgs.length > 1 ? ` ${getSteamUploadConfiguration(cfgs)}` : "";
                                  const tip = t(
                                    `Clique para iniciar Build ${plat.label} · ${cfgLabel}${
                                      cfgs.length > 1 ? ` (${cfgs.length} em fila)` : ""
                                    } · v${smartVer.nextVersion} (#${smartVer.nextBuildNumber})${
                                      willSteam ? ` · Steam${steamCfg} (${steamTarget})` : " · Somente Build"
                                    }`,
                                    `Click to start ${plat.label} Build · ${cfgLabel}${
                                      cfgs.length > 1 ? ` (${cfgs.length} queued)` : ""
                                    } · v${smartVer.nextVersion} (#${smartVer.nextBuildNumber})${
                                      willSteam ? ` · Steam${steamCfg} (${steamTarget})` : " · Build Only"
                                    }`
                                  );
                                  return (
                                    <button
                                      key={plat.id}
                                      type="button"
                                      disabled={isRunning}
                                      onClick={() => void onQuickStartPlatformBuild(proj, plat.id)}
                                      title={tip}
                                      className={`h-[28px] w-[30px] rounded-[7px] flex items-center justify-center transition-colors disabled:cursor-not-allowed ${
                                        isActiveRunningPlat
                                          ? "bg-[var(--cyan)]/25 border border-[var(--cyan)]/60 text-[var(--cyan)]"
                                          : "cursor-pointer hover:bg-[var(--fill-hover)] text-[var(--label-primary)] disabled:opacity-45"
                                      }`}
                                    >
                                      <PlatformBrandIcon
                                        platform={plat.id}
                                        className="w-[16px] h-[16px] text-[var(--label-primary)]"
                                      />
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                            </div>

                            {/* Inline C++ Editor Compile Progress Bar */}
                            {cppCompile && (
                              <div
                                className={`rounded-[10px] border px-[12px] py-[9px] flex items-center justify-between gap-[12px] flex-wrap ${
                                  cppCompile.done
                                    ? cppCompile.ok
                                      ? "border-[var(--green)]/35 bg-[var(--tint-green)]/45"
                                      : "border-[var(--red)]/35 bg-[var(--tint-red)]/45"
                                    : "border-[var(--profile-accent)]/35 bg-[var(--profile-tint)]/45"
                                }`}
                              >
                                <div className="flex flex-col gap-[6px] flex-1 min-w-[240px]">
                                  <div className="flex items-center justify-between gap-[10px] flex-wrap text-[12px]">
                                    <span className="inline-flex items-center gap-[7px] font-semibold text-[var(--label-primary)] truncate">
                                      {!cppCompile.done ? (
                                        <Loader2 className="w-[13px] h-[13px] animate-spin text-[var(--profile-ink)] shrink-0" />
                                      ) : cppCompile.ok ? (
                                        <Check className="w-[13px] h-[13px] text-[var(--green)] shrink-0" />
                                      ) : (
                                        <AlertTriangle className="w-[13px] h-[13px] text-[var(--red)] shrink-0" />
                                      )}
                                      <span className="truncate">
                                        {cppCompile.message}
                                      </span>
                                    </span>
                                    <span
                                      className={`font-mono-code text-[11.5px] font-medium shrink-0 ${
                                        cppCompile.done
                                          ? cppCompile.ok
                                            ? "text-[var(--green)]"
                                            : "text-[var(--red)]"
                                          : "text-[var(--profile-ink)]"
                                      }`}
                                    >
                                      {cppCompile.done
                                        ? cppCompile.ok
                                          ? t("C++ Pronto · 100%", "C++ Ready · 100%")
                                          : t("Erro C++", "C++ Error")
                                        : `C++ Editor · ${Math.round(cppCompile.percent)}%`}
                                    </span>
                                  </div>
                                  {!cppCompile.done && (
                                    <div className="h-[5px] w-full rounded-full bg-[var(--fill-hover)] overflow-hidden">
                                      <div
                                        className="h-full rounded-full forge-reactive-progress transition-[width] duration-300 ease-out"
                                        style={{ width: `${Math.max(6, Math.min(100, cppCompile.percent))}%` }}
                                      />
                                    </div>
                                  )}
                                </div>
                                {cppCompile.done && (
                                  <button
                                    type="button"
                                    onClick={() => onDismissCppCompile(proj.id)}
                                    title={t("Dispensar aviso", "Dismiss")}
                                    className="h-[26px] w-[26px] rounded-[7px] hover:bg-[var(--fill-hover)] flex items-center justify-center text-[var(--label-secondary)] hover:text-[var(--label-primary)] cursor-pointer transition-colors shrink-0"
                                  >
                                    <X className="w-[14px] h-[14px]" />
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Inline Live Build Progress Bar right inside the Hub card */}
                            {isLiveRunning && (
                              <div className="rounded-[10px] border border-[var(--cyan)]/30 bg-[var(--tint-cyan)]/45 px-[12px] py-[9px] flex items-center justify-between gap-[12px] flex-wrap">
                                <div className="flex flex-col gap-[6px] flex-1 min-w-[240px]">
                                  <div className="flex items-center justify-between gap-[10px] flex-wrap text-[12px]">
                                    <span className="font-semibold text-[var(--label-primary)] truncate">
                                      {runProgress?.message ||
                                        t(
                                          `Executando ${proj.unrealConfig.platform} ${proj.unrealConfig.configuration}…`,
                                          `Running ${proj.unrealConfig.platform} ${proj.unrealConfig.configuration}…`
                                        )}
                                    </span>
                                    <span className="font-mono-code text-[11.5px] font-medium text-[var(--cyan)] shrink-0">
                                      {Math.round(livePercent)}% · {formatDurationSecs(elapsedSecs)} · #
                                      {smartVer.nextBuildNumber} v{smartVer.nextVersion}
                                    </span>
                                  </div>
                                  <div className="h-[5px] w-full rounded-full bg-[var(--fill-hover)] overflow-hidden">
                                    <div
                                      className="h-full rounded-full forge-reactive-progress transition-[width] duration-500 ease-out"
                                      style={{ width: `${livePercent}%` }}
                                    />
                                  </div>
                                </div>

                                <div className="flex items-center gap-[6px] shrink-0">
                                  <ForgeButton
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => onNavigate("run")}
                                  >
                                    <Terminal className="w-[13px] h-[13px]" />
                                    {t("Ver Console", "Open Console")}
                                  </ForgeButton>
                                  <button
                                    type="button"
                                    onClick={onCancelPipeline}
                                    className="h-[32px] px-[11px] rounded-[9px] border border-[var(--red)]/35 bg-[var(--tint-red)] text-[12px] font-semibold text-[var(--red)] hover:brightness-110 cursor-pointer transition-all"
                                  >
                                    {t("Cancelar", "Cancel")}
                                  </button>
                                </div>
                              </div>
                            )}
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

        {unassignedProfiles.length > 0 && (
          <UnassignedProjectsSection
            profiles={unassignedProfiles}
            engines={visibleEngines}
            onLinkEngine={(proj, engineId) =>
              void onSaveSpecificProfile({ ...proj, engineIdOverride: engineId })
            }
            onOpenProject={(proj) => onOpenProject(proj)}
            onRemove={(proj) => requestRemoveProjects([proj])}
            selectionMode={selectionMode}
            selectedIds={selectedIds}
            onToggleSelected={toggleSelected}
          />
        )}
      </div>

      {/* Bottom status bar */}
      {selectionMode ? (
        <div className="h-[54px] px-[var(--density-page-px)] border-t border-[var(--profile-accent)]/40 bg-[var(--profile-tint)]/40 shrink-0 flex items-center justify-between gap-[16px]">
          <div className="flex items-center gap-[12px] min-w-0">
            <ForgeCheckbox
              checked={
                configuredProfiles.length > 0 &&
                configuredProfiles.every((p) => selectedIds.has(p.id))
              }
              onChange={(checked) =>
                toggleSelected(
                  configuredProfiles.map((p) => p.id),
                  checked
                )
              }
              label={t("Selecionar todos", "Select all")}
            />
            <span className="text-[12px] text-[var(--label-secondary)] truncate">
              {t(`${selectedIds.size} selecionado(s)`, `${selectedIds.size} selected`)}
            </span>
          </div>
          <div className="flex items-center gap-[8px] shrink-0">
            <ForgeButton variant="secondary" size="sm" onClick={exitSelectionMode}>
              {t("Cancelar", "Cancel")}
            </ForgeButton>
            <ForgeButton
              variant="danger"
              size="sm"
              disabled={selectedIds.size === 0 || isRunning}
              onClick={() =>
                requestRemoveProjects(configuredProfiles.filter((p) => selectedIds.has(p.id)))
              }
            >
              <Trash2 className="w-[14px] h-[14px]" />
              {t(`Remover do Hub (${selectedIds.size})`, `Remove from Hub (${selectedIds.size})`)}
            </ForgeButton>
          </div>
        </div>
      ) : (
      <div className="h-[54px] px-[var(--density-page-px)] border-t border-[var(--divider)] bg-[var(--fill-tertiary)] shrink-0 flex items-center justify-between gap-[16px]">
        <span className="text-[12px] text-[var(--label-secondary)] truncate">
          {diskInfo && diskInfo.freeBytes > 0
            ? t(
                `${formatBytes(diskInfo.freeBytes, lang)} livres · Clique nos ícones das plataformas para buildar ou em (···) para configurar.`,
                `${formatBytes(diskInfo.freeBytes, lang)} free · Click platform icons to build or (···) to configure.`
              )
            : t(
                "Clique em Windows, Android ou Linux para iniciar uma build, ou no nome do projeto para abrir a página dele.",
                "Click Windows, Android or Linux to start building, or a project's name to open its page."
              )}
        </span>

        <ForgeButton
          variant="secondary"
          size="sm"
          onClick={() => onNavigate(isRunning ? "run" : "automation")}
        >
          <Terminal className="w-[14px] h-[14px]" />
          {isRunning
            ? t("Console (Em execução)", "Console (Running)")
            : t("Console & Fila", "Console & Queue")}
        </ForgeButton>
      </div>
      )}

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

      <ForgeConfirmDialog
        open={pendingRemoval !== null}
        busy={deleting}
        title={
          pendingRemoval?.engine
            ? t("Remover engine e seus projetos?", "Remove engine and its projects?")
            : pendingRemoval && pendingRemoval.profiles.length > 1
            ? t(
                `Remover ${pendingRemoval.profiles.length} projetos do Hub?`,
                `Remove ${pendingRemoval.profiles.length} projects from Hub?`
              )
            : t("Remover projeto do Hub?", "Remove project from Hub?")
        }
        message={
          pendingRemoval
            ? `${
                pendingRemoval.engine
                  ? t(
                      `A engine ${getEngineFolderLabel(pendingRemoval.engine)} sai do Hub junto com ${pendingRemoval.profiles.length} projeto(s): ${summarizeNames(pendingRemoval.profiles)}.`,
                      `Engine ${getEngineFolderLabel(pendingRemoval.engine)} leaves the Hub along with ${pendingRemoval.profiles.length} project(s): ${summarizeNames(pendingRemoval.profiles)}.`
                    )
                  : t(
                      `Perfis de build que serão apagados deste app: ${summarizeNames(pendingRemoval.profiles)}.`,
                      `Build profiles that will be deleted from this app: ${summarizeNames(pendingRemoval.profiles)}.`
                    )
              } ${t(
                "Os arquivos dos projetos, o histórico de builds e as builds geradas no disco não são afetados.",
                "Project files, build history and generated builds on disk are not affected."
              )}`
            : ""
        }
        confirmLabel={t("Remover", "Remove")}
        cancelLabel={t("Cancelar", "Cancel")}
        onCancel={() => setPendingRemoval(null)}
        onConfirm={() => void confirmRemoval()}
      />

      <ProjectAuditModal
        open={auditOpen}
        profiles={configuredProfiles}
        engines={visibleEngines}
        onClose={() => setAuditOpen(false)}
        onApply={applyProjectFixes}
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

const UnassignedProjectsSection: React.FC<{
  profiles: BuildProfile[];
  engines: EngineInstallation[];
  onLinkEngine: (profile: BuildProfile, engineId: string) => void;
  onOpenProject: (profile: BuildProfile) => void;
  onRemove: (profile: BuildProfile) => void;
  selectionMode: boolean;
  selectedIds: ReadonlySet<string>;
  onToggleSelected: (ids: readonly string[], selected: boolean) => void;
}> = ({
  profiles,
  engines,
  onLinkEngine,
  onOpenProject,
  onRemove,
  selectionMode,
  selectedIds,
  onToggleSelected,
}) => {
  const { t } = useI18n();

  return (
    <section className="rounded-[16px] border border-dashed border-[var(--yellow)]/40 bg-[var(--fill-secondary)] flex flex-col">
      <div className="px-[18px] py-[13px] border-b border-[var(--divider)] flex items-center gap-[10px] min-w-0">
        <span className="h-[30px] w-[30px] rounded-[9px] bg-[var(--tint-yellow)] flex items-center justify-center text-[var(--yellow)] shrink-0">
          <GitBranch className="w-[16px] h-[16px]" />
        </span>
        <div className="flex flex-col min-w-0">
          <span className="text-[14px] leading-[18px] font-bold text-[var(--label-primary)]">
            {t("Sem engine específica", "No specific engine")}
          </span>
          <span className="text-[12px] leading-[16px] text-[var(--label-secondary)] truncate">
            {t(
              "Projetos de engine Source ou de uma versão que não está no Hub. Vincule uma engine para habilitar builds.",
              "Source-engine projects or projects of a version that is not in the Hub. Link an engine to enable builds."
            )}
          </span>
        </div>
        {selectionMode && (
          <span className="ml-auto shrink-0">
            <ForgeCheckbox
              checked={profiles.every((p) => selectedIds.has(p.id))}
              onChange={(checked) =>
                onToggleSelected(
                  profiles.map((p) => p.id),
                  checked
                )
              }
              label={t("Todos", "All")}
            />
          </span>
        )}
      </div>
      <div className="p-[14px] flex flex-col gap-[8px]">
        {profiles.map((proj) => (
          <div
            key={proj.id}
            className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-primary)]/45 px-[14px] py-[10px] flex items-center justify-between gap-[12px] flex-wrap"
          >
            {selectionMode && (
              <ForgeCheckbox
                checked={selectedIds.has(proj.id)}
                onChange={(checked) => onToggleSelected([proj.id], checked)}
              />
            )}
            <button
              type="button"
              onClick={() => onOpenProject(proj)}
              className="min-w-0 flex-1 flex flex-col text-left cursor-pointer"
            >
              <span className="text-[13.5px] font-semibold text-[var(--label-primary)] truncate hover:text-[var(--profile-ink)] transition-colors">
                {proj.name}
              </span>
              <span className="text-[11.5px] font-mono text-[var(--label-secondary)] truncate">
                {proj.uprojectPath}
              </span>
            </button>
            <div className="flex items-center gap-[8px] shrink-0">
              <ForgeSelect
                value=""
                disabled={engines.length === 0}
                onChange={(e) => {
                  if (e.target.value) onLinkEngine(proj, e.target.value);
                }}
                className="min-w-[220px]"
              >
                <option value="">
                  {engines.length === 0
                    ? t("Adicione uma engine primeiro", "Add an engine first")
                    : t("Vincular à engine…", "Link to engine…")}
                </option>
                {engines.map((eng) => (
                  <option key={eng.installDir} value={eng.id}>
                    {getEngineFolderLabel(eng)} · {eng.installDir}
                  </option>
                ))}
              </ForgeSelect>
              <ForgeButton
                size="sm"
                variant="ghost"
                title={t("Remover do Hub", "Remove from Hub")}
                onClick={() => onRemove(proj)}
              >
                <Trash2 className="w-[14px] h-[14px]" />
              </ForgeButton>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

const HubToolIconButton: React.FC<{
  title: string;
  dimmed?: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
}> = ({ title, dimmed = false, onClick, children }) => {
  const motionTokens = useMotionTokens();

  // Only the glyph scales: a CSS scale transition on the bordered circle is rasterized
  // once by the compositor, which blurs and clips it under fractional webview zoom.
  return (
    <motion.button
      type="button"
      title={title}
      onClick={onClick}
      initial="rest"
      animate="rest"
      whileHover="hover"
      whileTap="tap"
      className={`h-[32px] w-[32px] rounded-full border border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)] text-[var(--label-primary)] flex items-center justify-center cursor-pointer transition-colors duration-200 ${
        dimmed ? "opacity-40" : ""
      }`}
    >
      <motion.span
        variants={motionTokens.press.variants}
        transition={motionTokens.press.transition}
        className="flex items-center justify-center"
      >
        {children}
      </motion.span>
    </motion.button>
  );
};

const EngineContextMenu: React.FC<{
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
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
  projectCount: number;
  onRemoveProjects: () => void;
  onRemoveEngine: () => void;
}> = ({
  open,
  anchorRef,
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
  projectCount,
  onRemoveProjects,
  onRemoveEngine,
}) => {
  const { t } = useI18n();

  const itemCls =
    "w-full px-[10px] py-[7px] rounded-[8px] flex items-center gap-[8px] text-[12.5px] leading-[16px] text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors text-left disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <ForgePopover
      open={open}
      anchorRef={anchorRef}
      onClose={onClose}
      align="end"
      width={224}
      role="menu"
      className="p-[6px] flex flex-col gap-[2px]"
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
        disabled={projectCount === 0}
        onClick={onRemoveProjects}
        className="w-full px-[10px] py-[7px] rounded-[8px] flex items-center gap-[8px] text-[12.5px] leading-[16px] text-[var(--red)] hover:bg-[var(--tint-red)] cursor-pointer transition-colors text-left disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Trash2 className="w-[14px] h-[14px]" />
        {t(`Remover todos os projetos (${projectCount})`, `Remove all projects (${projectCount})`)}
      </button>
      <button
        type="button"
        onClick={onRemoveEngine}
        className="w-full px-[10px] py-[7px] rounded-[8px] flex items-center gap-[8px] text-[12.5px] leading-[16px] text-[var(--red)] hover:bg-[var(--tint-red)] cursor-pointer transition-colors text-left"
      >
        <Trash2 className="w-[14px] h-[14px]" />
        {projectCount > 0
          ? t("Remover engine e seus projetos", "Remove engine and its projects")
          : t("Remover Engine", "Remove Engine")}
      </button>
    </ForgePopover>
  );
};

const ProjectMoreMenu: React.FC<{
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  projectName: string;
  hasRepoConfig: boolean;
  isCppCompiling: boolean;
  onClose: () => void;
  onConfigureProject: () => void;
  onCompileCpp: () => void;
  onResetToRepo: () => void;
  onSaveToRepo: () => void;
  onExportConfig: () => void;
  onImportConfig: () => void;
  onDelete: () => void;
}> = ({
  open,
  anchorRef,
  projectName,
  hasRepoConfig,
  isCppCompiling,
  onClose,
  onConfigureProject,
  onCompileCpp,
  onResetToRepo,
  onSaveToRepo,
  onExportConfig,
  onImportConfig,
  onDelete,
}) => {
  const { t } = useI18n();

  const panelItemCls =
    "w-full px-[10px] py-[8px] rounded-[9px] flex items-center justify-between gap-[10px] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed";
  const actionItemCls =
    "w-full px-[10px] py-[7px] rounded-[8px] flex items-center gap-[8px] text-[12px] leading-[16px] text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors text-left";

  return (
    <ForgePopover
      open={open}
      anchorRef={anchorRef}
      onClose={onClose}
      align="end"
      width={290}
      role="menu"
      className="p-[7px] flex flex-col gap-[2px]"
    >
      <div className="px-[10px] pt-[3px] pb-[5px] flex items-center justify-between gap-[8px]">
        <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--label-tertiary)] truncate">
          {projectName}
        </span>
      </div>

      <button type="button" onClick={onConfigureProject} className={panelItemCls}>
        <div className="flex items-center gap-[9px] min-w-0">
          <SlidersHorizontal className="w-[15px] h-[15px] text-[var(--profile-ink)] shrink-0" />
          <div className="flex flex-col min-w-0">
            <span className="text-[12.5px] font-semibold text-[var(--label-primary)] truncate">
              {t("Configurar projeto", "Configure project")}
            </span>
            <span className="text-[10.5px] text-[var(--label-secondary)] truncate">
              {t("Página do projeto: Build, Unreal, Git, Steam e versão", "Project page: Build, Unreal, Git, Steam & version")}
            </span>
          </div>
        </div>
        <ChevronRight className="w-[13px] h-[13px] text-[var(--profile-ink)] shrink-0" />
      </button>

      <button
        type="button"
        disabled={isCppCompiling}
        onClick={onCompileCpp}
        className={panelItemCls}
      >
        <div className="flex items-center gap-[9px] min-w-0">
          {isCppCompiling ? (
            <Loader2 className="w-[15px] h-[15px] text-[var(--cyan)] animate-spin shrink-0" />
          ) : (
            <Cpu className="w-[15px] h-[15px] text-[var(--cyan)] shrink-0" />
          )}
          <div className="flex flex-col min-w-0">
            <span className="text-[12.5px] font-medium text-[var(--label-primary)] truncate">
              {isCppCompiling
                ? t("Compilando C++…", "Compiling C++…")
                : t("Compilar C++ (Editor)", "Compile C++ (Editor)")}
            </span>
            <span className="text-[10.5px] text-[var(--label-secondary)] truncate">
              {t("Atualiza binários C++ sem abrir IDE", "Rebuild C++ modules without IDE")}
            </span>
          </div>
        </div>
      </button>

      <div className="my-[3px] border-t border-[var(--divider)]" />
      <button type="button" onClick={onExportConfig} className={actionItemCls}>
        <Download className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Exportar perfil (.json com histórico)…", "Export profile (.json with ledger)…")}
      </button>
      <button type="button" onClick={onImportConfig} className={actionItemCls}>
        <Upload className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Importar perfil (.json)…", "Import profile (.json)…")}
      </button>
      <button type="button" onClick={onSaveToRepo} className={actionItemCls}>
        <Save className="w-[14px] h-[14px] text-[var(--label-secondary)]" />
        {t("Salvar padrão no repositório", "Save default to repo")}
      </button>
      {hasRepoConfig && (
        <button type="button" onClick={onResetToRepo} className={actionItemCls}>
          <RotateCcw className="w-[14px] h-[14px] text-[var(--cyan)]" />
          {t("Redefinir para padrão do repo", "Reset to repo default")}
        </button>
      )}
      <div className="my-[3px] border-t border-[var(--divider)]" />
      <button
        type="button"
        onClick={onDelete}
        className="w-full px-[10px] py-[7px] rounded-[8px] flex items-center gap-[8px] text-[12px] leading-[16px] text-[var(--red)] hover:bg-[var(--tint-red)] cursor-pointer transition-colors text-left"
      >
        <Trash2 className="w-[14px] h-[14px]" />
        {t("Remover do Hub", "Remove from Hub")}
      </button>
    </ForgePopover>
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
    <ForgeModal
      open={open}
      onClose={onClose}
      maxWidth="max-w-[540px]"
      footer={
        <div className="w-full flex items-center justify-between gap-[10px]">
          <ForgeButton variant="secondary" disabled={busy} onClick={onPickFolder}>
            <FolderOpen className="w-[14px] h-[14px]" />
            {busy
              ? t("Verificando Engine…", "Verifying Engine…")
              : t("Procurar pasta manualmente…", "Browse Engine folder…")}
          </ForgeButton>
          <ForgeButton variant="ghost" onClick={onClose}>
            {t("Fechar", "Close")}
          </ForgeButton>
        </div>
      }
    >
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
        <div className="flex flex-col gap-[6px]">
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
  onSubmit: (params: HubGameProfileRequest) => Promise<void>;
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
    <ForgeModal
      open={open}
      onClose={onClose}
      dismissible={!submitting}
      maxWidth="max-w-[560px]"
      footer={
        <>
          <ForgeButton variant="ghost" disabled={submitting} onClick={onClose}>
            {t("Cancelar", "Cancel")}
          </ForgeButton>
          <ForgeButton
            variant="primary"
            disabled={submitting || inspecting || !uprojectPath.trim()}
            onClick={() => void handleSave()}
          >
            {submitting ? (
              <Loader2 className="w-[14px] h-[14px] animate-spin" />
            ) : (
              <Plus className="w-[14px] h-[14px]" />
            )}
            {submitting
              ? t("Salvando…", "Saving…")
              : t("Adicionar Projeto", "Add Project")}
          </ForgeButton>
        </>
      }
    >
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

      <ForgeFieldLabel label={t("Engine associada", "Target Engine")}>
        <ForgeSelect value={engineId} onChange={(e) => setEngineId(e.target.value)}>
          {visibleEngines.map((eng) => (
            <option key={eng.installDir} value={eng.id}>
              {getEngineFolderLabel(eng)} · Unreal {eng.version} ({eng.installDir})
            </option>
          ))}
        </ForgeSelect>
      </ForgeFieldLabel>

      <ForgeFieldLabel label={t("Projeto Unreal (.uproject)", "Unreal Project (.uproject)")}>
        <div className="flex items-center gap-[8px]">
          <ForgeTextField
            readOnly
            value={uprojectPath}
            placeholder={t(
              "Clique em Procurar para selecionar o .uproject…",
              "Click Browse to select your .uproject…"
            )}
            className="font-mono"
          />
          <ForgeButton
            variant="secondary"
            disabled={inspecting}
            onClick={() => void handlePickUproject()}
          >
            {inspecting ? (
              <Loader2 className="w-[14px] h-[14px] animate-spin" />
            ) : (
              <FolderOpen className="w-[14px] h-[14px]" />
            )}
            {inspecting ? t("Lendo…", "Reading…") : t("Procurar…", "Browse…")}
          </ForgeButton>
        </div>
      </ForgeFieldLabel>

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
        <ForgeFieldLabel label={t("Steam App ID (opcional)", "Steam App ID (optional)")}>
          <ForgeTextField
            value={steamAppId}
            onChange={(e) => setSteamAppId(e.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            placeholder="2941200"
            className="font-mono"
          />
        </ForgeFieldLabel>

        <ForgeFieldLabel label={t("Config externa (.json opcional)", "External JSON (optional)")}>
          <ForgeButton
            variant="secondary"
            className="w-full min-w-0"
            title={importedJsonName ?? undefined}
            onClick={() => void handlePickManualJson()}
          >
            <Upload className="w-[14px] h-[14px] shrink-0" />
            <span className="truncate">
              {importedJsonName ? importedJsonName : t("Importar .json…", "Import .json…")}
            </span>
          </ForgeButton>
        </ForgeFieldLabel>
      </div>

      {errorMsg && (
        <div className="rounded-[10px] border border-[var(--red)]/35 bg-[var(--tint-red)] px-[12px] py-[8px] text-[12px] text-[var(--red)]">
          {errorMsg}
        </div>
      )}

    </ForgeModal>
  );
};

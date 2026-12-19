import React, { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, GitBranch, History, Play, X } from "lucide-react";
import { api } from "../../api/tauri";
import { BrandIconGitHub, BrandIconSteamMono, BrandIconUnreal } from "../BrandIcons";
import { ForgeButton, ForgeStatusBadge } from "../ForgeUI";
import { ActiveIndicator, SlideCrossfade } from "../MotionPrimitives";
import { ProjectCoverCard } from "../ProjectCoverCard";
import { useMotionTokens } from "../motion/MotionPreference";
import { useAppControllerContext, useWorkspace } from "../../app/AppControllerContext";
import type { ProjectOverlayTab } from "../../app/hooks/useProjectOverlay";
import { useI18n } from "../../i18n";
import type { BuildProfile } from "../../types/models";
import { getSelectedConfigurations } from "../../utils/buildConfigurations";
import { resolveEngineForProfile } from "../../utils/format";
import { resolveSingleProjectCoverPalette } from "../../utils/projectCover";
import { ProjectBuildPanel } from "./ProjectBuildPanel";
import { ProjectGitPanel } from "./ProjectGitPanel";
import { ProjectInfoPanel } from "./ProjectInfoPanel";
import { ProjectSteamPanel } from "./ProjectSteamPanel";
import { ProjectVersionPanel } from "./ProjectVersionPanel";

interface TabDef {
  id: ProjectOverlayTab;
  pt: string;
  en: string;
  subtitlePt: string;
  subtitleEn: string;
  renderIcon: (cls: string) => React.ReactNode;
}

const OVERLAY_TABS: readonly TabDef[] = [
  {
    id: "info",
    pt: "Info da Build",
    en: "Build Info",
    subtitlePt: "Última build, artefatos, pré-voo e exportação portátil — feche com ESC para voltar ao Hub.",
    subtitleEn: "Last build, artifacts, preflight, and portable export — press ESC to return to the Hub.",
    renderIcon: (cls) => <History className={cls} />,
  },
  {
    id: "build",
    pt: "Build & Unreal",
    en: "Build & Unreal",
    subtitlePt: "Configure presets por plataforma uma vez — depois clique em Win/Android/Linux no Hub para iniciar na hora.",
    subtitleEn: "Configure per-platform presets once — then click Win/Android/Linux on the Hub to launch immediately.",
    renderIcon: (cls) => <BrandIconUnreal className={cls} />,
  },
  {
    id: "git",
    pt: "Git & GitHub",
    en: "Git & GitHub",
    subtitlePt: "Painel único para repositório, branch/commit, worktree, LFS, tags e status do token global.",
    subtitleEn: "Single panel for repository, branch/commit, worktree, LFS, tags, and global token status.",
    renderIcon: (cls) => <BrandIconGitHub className={cls} />,
  },
  {
    id: "steam",
    pt: "Steam & Depots",
    en: "Steam & Depots",
    subtitlePt: "Lugar único para AppID, Depots, Branch Steam e autenticação — sem abas duplicadas.",
    subtitleEn: "One place for AppID, Depots, Steam Branch, and auth — zero duplicated tabs.",
    renderIcon: (cls) => <BrandIconSteamMono className={cls} />,
  },
  {
    id: "version",
    pt: "Versionamento",
    en: "Versioning",
    subtitlePt: "Incremento inteligente baseado no histórico e âncora portátil gravada no perfil para toda a equipe.",
    subtitleEn: "Smart history-driven versioning with a portable anchor saved in the profile for the whole team.",
    renderIcon: (cls) => <GitBranch className={cls} />,
  },
];

export const ProjectOverlayModal: React.FC = () => {
  const { t } = useI18n();
  const motionTokens = useMotionTokens();
  const controller = useAppControllerContext();
  const { overlayTab, overlayOpen, closeOverlay, setOverlayTab } = controller.projectOverlay;

  const {
    changeProfile,
    commits,
    engines,
    fetchingGit,
    fetchRemote,
    ghSummary,
    gitStatus,
    globalSecrets,
    history,
    importProfileJson,
    inspectSteamSdk,
    inspection,
    isRunning,
    loadCommitsForRef,
    openBuildDetails,
    openExportProfile,
    openReview,
    openSettings,
    previewGroupDir,
    previewOutDir,
    previewRootDir,
    previewZipPath,
    previewConfigLayouts,
    profile,
    profileSecrets,
    profiles,
    pullBranch,
    pullingBranch,
    quickStartPlatformBuild,
    refreshProjectAndGit,
    resetProjectToRepo,
    saveProjectToRepo,
    sdkInfo,
    setExistingUploadDir,
    setProfileSecrets,
    setScreen,
    settings,
    showToast,
    syncSubmodules,
    syncingSubmodules,
    vdfPreview,
  } = useWorkspace();

  useEffect(() => {
    if (overlayOpen && overlayTab === "git" && profile.uprojectPath.trim() && commits.length === 0) {
      void refreshProjectAndGit(profile, true);
    }
  }, [overlayOpen, overlayTab, profile.id]);

  const handleSelectBranchOrMode = async (
    mode: "default_branch" | "branch" | "commit",
    branch: string
  ) => {
    const updated: BuildProfile = {
      ...profile,
      gitConfig: {
        ...profile.gitConfig,
        targetMode: mode,
        targetBranch: mode === "default_branch" ? "" : branch,
        targetCommit: mode === "commit" ? profile.gitConfig.targetCommit : null,
      },
    };
    changeProfile(updated);
    if (gitStatus?.repoRoot) {
      const refName =
        mode === "default_branch"
          ? ghSummary?.defaultBranch || gitStatus.defaultBranch || branch
          : branch;
      await loadCommitsForRef(gitStatus.repoRoot, refName);
    }
  };

  const handlePickWorktreeDir = async () => {
    const dir = await api.pickFolder(
      t("Pasta do Git Worktree isolado", "Isolated Git worktree folder"),
      settings.defaultWorktreeRoot
    );
    if (dir) {
      changeProfile({
        ...profile,
        gitConfig: { ...profile.gitConfig, worktreePath: dir },
      });
    }
  };

  const handleSaveSteamSecrets = async (username?: string, password?: string) => {
    const st = await api.updateProfileSecrets(profile.id, {
      steamUsername: username,
      steamPassword: password,
    });
    setProfileSecrets(st);
    showToast(
      t(
        "Credenciais Steam protegidas no cofre DPAPI.",
        "Steam credentials protected in DPAPI vault."
      )
    );
  };

  const handlePickSdkDir = async () => {
    const dir = await api.pickFolder(
      t("Selecionar pasta raiz do Steamworks SDK", "Select Steamworks SDK root folder")
    );
    if (dir) {
      changeProfile({
        ...profile,
        steamConfig: { ...profile.steamConfig, steamSdkPathOverride: dir },
      });
      inspectSteamSdk(dir);
    }
  };

  const handleUploadExistingBuild = async () => {
    const dir = await api.pickFolder(
      t(
        "Selecionar pasta da build pronta para enviar",
        "Select packaged build folder ready to upload"
      ),
      profile.outputConfig.outputRootDir
    );
    if (dir) {
      setExistingUploadDir(dir);
      closeOverlay();
      openReview("upload");
    }
  };

  useEffect(() => {
    if (!overlayOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeOverlay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [overlayOpen, closeOverlay]);

  const matchedEngine = useMemo(
    () => resolveEngineForProfile(profile, engines, inspection?.engineAssociation || ""),
    [profile, engines, inspection?.engineAssociation]
  );

  const activeTabIndex = Math.max(
    0,
    OVERLAY_TABS.findIndex((item) => item.id === overlayTab)
  );
  const prevTabIndexRef = useRef(activeTabIndex);
  const tabDirection = activeTabIndex >= prevTabIndexRef.current ? 1 : -1;
  useEffect(() => {
    prevTabIndexRef.current = activeTabIndex;
  }, [activeTabIndex]);

  const activeTabDef = OVERLAY_TABS[activeTabIndex] ?? OVERLAY_TABS[0];
  const displayName =
    inspection?.displayName || profile.name || t("Projeto sem nome", "Unnamed project");
  const palette = resolveSingleProjectCoverPalette(profile, profiles);
  const activePlatform: "Win64" | "Android" | "Linux" =
    profile.unrealConfig.platform === "Android" || profile.unrealConfig.platform === "Linux"
      ? profile.unrealConfig.platform
      : "Win64";

  const content = (
    <AnimatePresence>
      {overlayOpen && overlayTab && (
        <motion.div
          key="project-overlay-backdrop"
          {...motionTokens.backdrop}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-[20px]"
          style={{ backdropFilter: "blur(8px)" }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeOverlay();
          }}
        >
          <motion.div
            {...motionTokens.dialog}
            role="dialog"
            aria-modal="true"
            className="w-full max-w-[1040px] h-[min(780px,calc(100vh-44px))] rounded-[18px] border border-[var(--profile-accent)]/35 bg-[var(--modal-surface)] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
          >
            {/* Header: Project Context + Close + 5 Unified Domain Pills */}
            <div className="shrink-0 bg-[var(--modal-panel)] border-b border-[var(--divider)] px-[22px] pt-[16px] pb-[13px] flex flex-col gap-[12px]">
              <div className="flex items-center justify-between gap-[12px]">
                <div className="flex items-center gap-[12px] min-w-0">
                  <ProjectCoverCard
                    thumbnailUrl={inspection?.thumbnailDataUrl || null}
                    projectName={displayName}
                    palette={palette}
                    size="xs"
                  />
                  <div className="flex flex-col gap-[2px] min-w-0">
                    <div className="flex items-center gap-[8px] flex-wrap">
                      <h2 className="text-[16px] leading-[20px] font-bold text-[var(--label-primary)] m-0 truncate">
                        {displayName}
                      </h2>
                      {matchedEngine && (
                        <ForgeStatusBadge tone="neutral" className="font-mono-code">
                          UE_{matchedEngine.majorVersion}.{matchedEngine.minorVersion}
                        </ForgeStatusBadge>
                      )}
                      <ForgeStatusBadge tone="accent">
                        {t(activeTabDef.pt, activeTabDef.en)}
                      </ForgeStatusBadge>
                    </div>
                    <p className="text-[11.5px] leading-[15px] text-[var(--label-secondary)] m-0 truncate">
                      {t(activeTabDef.subtitlePt, activeTabDef.subtitleEn)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-[8px] shrink-0">
                  <span className="hidden sm:inline-flex items-center px-[7px] py-[2px] rounded-[6px] border border-[var(--divider)] bg-[var(--fill-tertiary)] text-[10px] font-mono-code text-[var(--label-tertiary)]">
                    ESC
                  </span>
                  <button
                    type="button"
                    onClick={closeOverlay}
                    title={t("Fechar e voltar ao Hub (ESC)", "Close and return to Hub (ESC)")}
                    className="h-[32px] w-[32px] rounded-[9px] border border-[var(--divider)] bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)] flex items-center justify-center text-[var(--label-primary)] cursor-pointer transition-colors"
                  >
                    <X className="w-[15px] h-[15px]" />
                  </button>
                </div>
              </div>

              {/* 5 Unified Project Domain Pills */}
              <nav className="flex items-center gap-[6px] overflow-x-auto pb-[2px] -mb-[2px]">
                {OVERLAY_TABS.map((tab) => {
                  const active = overlayTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOverlayTab(tab.id)}
                      className={`relative h-[32px] px-[12px] rounded-[9px] border text-[12px] whitespace-nowrap flex items-center gap-[7px] cursor-pointer transition-colors shrink-0 ${
                        active
                          ? "border-transparent text-[var(--profile-ink)] font-semibold"
                          : "border-[var(--divider)] bg-[var(--fill-tertiary)] text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] font-medium"
                      }`}
                    >
                      {active && (
                        <ActiveIndicator
                          layoutId="project-overlay-tab-pill"
                          className="absolute inset-0 rounded-[9px] forge-tab-active"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-[7px]">
                        {tab.renderIcon(
                          `w-[14px] h-[14px] ${
                            active ? "text-[var(--profile-ink)]" : "text-[var(--label-secondary)]"
                          }`
                        )}
                        {t(tab.pt, tab.en)}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Fixed-height Animated Scrollable Body */}
            <div className="relative flex-1 min-h-0 overflow-hidden">
              <SlideCrossfade
                contentKey={`${profile.id}-${overlayTab}`}
                direction={tabDirection}
                className="overflow-y-auto overscroll-contain px-[22px] py-[18px]"
              >
                {overlayTab === "info" && (
                  <ProjectInfoPanel
                    profile={profile}
                    engines={engines}
                    inspection={inspection}
                    gitStatus={gitStatus}
                    sdkInfo={sdkInfo}
                    history={history}
                    onOpenBuildDetails={(entry) => {
                      closeOverlay();
                      openBuildDetails(entry);
                    }}
                    onOpenHistoryScreen={() => {
                      closeOverlay();
                      setScreen("history");
                    }}
                    onExportConfig={(p) => {
                      closeOverlay();
                      void openExportProfile(p);
                    }}
                    onImportConfig={importProfileJson}
                    onSaveToRepo={async (p) => {
                      await saveProjectToRepo(p);
                    }}
                    onResetToRepo={async (p) => {
                      await resetProjectToRepo(p, null);
                    }}
                    onShowToast={showToast}
                  />
                )}

                {overlayTab === "build" && (
                  <ProjectBuildPanel
                    profile={profile}
                    settings={settings}
                    engines={engines}
                    inspection={inspection}
                    history={history}
                    previewRootDir={previewRootDir}
                    previewGroupDir={previewGroupDir}
                    previewOutDir={previewOutDir}
                    previewZipPath={previewZipPath}
                    previewConfigLayouts={previewConfigLayouts}
                    onChangeProfile={changeProfile}
                    onOpenCloudTab={() => {
                      closeOverlay();
                      setScreen("cloud");
                    }}
                  />
                )}

                {overlayTab === "git" && (
                  <ProjectGitPanel
                    profile={profile}
                    inspection={inspection}
                    gitStatus={gitStatus}
                    commits={commits}
                    ghSummary={ghSummary}
                    hasGithubPat={globalSecrets.hasGithubPat}
                    defaultWorktreeRoot={settings.defaultWorktreeRoot}
                    fetchingGit={fetchingGit}
                    pullingBranch={pullingBranch}
                    syncingSubmodules={syncingSubmodules}
                    isRunning={isRunning}
                    onChangeProfile={changeProfile}
                    onFetchRemote={() => void fetchRemote()}
                    onPullBranch={(b) => void pullBranch(b, false)}
                    onSyncSubmodules={() => void syncSubmodules()}
                    onSelectBranchOrMode={(mode, branch) =>
                      void handleSelectBranchOrMode(mode, branch)
                    }
                    onPickWorktreeDir={() => void handlePickWorktreeDir()}
                    onOpenGlobalGithubSettings={() => {
                      closeOverlay();
                      openSettings("integrations");
                    }}
                  />
                )}

                {overlayTab === "steam" && (
                  <ProjectSteamPanel
                    profile={profile}
                    defaultSdkPath={settings.defaultSteamSdkPath}
                    sdkInfo={sdkInfo}
                    secretsStatus={profileSecrets}
                    vdfPreview={vdfPreview}
                    isRunning={isRunning}
                    onChangeProfile={changeProfile}
                    onSaveSteamSecrets={(u, p) => void handleSaveSteamSecrets(u, p)}
                    onPickSdkDir={() => void handlePickSdkDir()}
                    onReinspectSdk={() =>
                      inspectSteamSdk(
                        profile.steamConfig.steamSdkPathOverride.trim() ||
                          settings.defaultSteamSdkPath
                      )
                    }
                    onOpenSteamGuard={() => {
                      closeOverlay();
                      setScreen("steam_guard");
                    }}
                    onOpenGlobalSteamSettings={() => {
                      closeOverlay();
                      openSettings("integrations");
                    }}
                    onUploadExistingBuild={() => void handleUploadExistingBuild()}
                  />
                )}

                {overlayTab === "version" && (
                  <ProjectVersionPanel
                    profile={profile}
                    gitStatus={gitStatus}
                    history={history}
                    onChangeProfile={changeProfile}
                    onExportConfig={(p) => {
                      closeOverlay();
                      void openExportProfile(p);
                    }}
                    onSaveToRepo={async (p) => {
                      await saveProjectToRepo(p);
                    }}
                    onShowToast={showToast}
                  />
                )}
              </SlideCrossfade>
            </div>

            {/* Footer */}
            <div className="shrink-0 bg-[var(--modal-panel)] border-t border-[var(--divider)] px-[22px] py-[13px] flex items-center justify-between gap-[12px] flex-wrap">
              <span className="text-[11.5px] font-medium text-[var(--green)]">
                ●{" "}
                {t(
                  `Alterações salvas automaticamente em ${displayName}`,
                  `Changes saved automatically to ${displayName}`
                )}
              </span>

              <div className="flex items-center gap-[8px]">
                {(overlayTab === "build" || overlayTab === "info") && (
                  <ForgeButton
                    variant="secondary"
                    size="sm"
                    disabled={isRunning}
                    onClick={() => {
                      closeOverlay();
                      void quickStartPlatformBuild(profile, activePlatform);
                    }}
                  >
                    <Play className="w-[13px] h-[13px]" />
                    {(() => {
                      const count = getSelectedConfigurations(profile.unrealConfig).length;
                      const platLabel = activePlatform === "Win64" ? "Windows" : activePlatform;
                      return count > 1
                        ? t(
                            `Iniciar ${count} Builds ${platLabel} (Fila)`,
                            `Start ${count} ${platLabel} Builds (Queue)`
                          )
                        : t(`Iniciar Build ${platLabel}`, `Start ${platLabel} Build`);
                    })()}
                  </ForgeButton>
                )}
                <ForgeButton variant="primary" size="sm" onClick={closeOverlay}>
                  <Check className="w-[13.5px] h-[13.5px]" />
                  {t("Concluir e Voltar ao Hub", "Done & Back to Hub")}
                </ForgeButton>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") return content;
  return createPortal(content, document.body);
};

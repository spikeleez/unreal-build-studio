import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowDown, ExternalLink, RefreshCw } from "lucide-react";
import { BrandIconGitHub } from "../BrandIcons";
import {
  ForgeButton,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeRadio,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeTextField,
} from "../ForgeUI";
import { useI18n } from "../../i18n";
import type {
  BuildProfile,
  GitCommitInfo,
  GitHubRepoSummary,
  GitRepoStatus,
  ProjectInspection,
} from "../../types/models";
import {
  findLocalBranchInfo,
  formatDatePtBr,
  formatVersionString,
  resolveTargetBranchDisplay,
  stripRemotePrefix,
} from "../../utils/format";

export interface ProjectGitPanelProps {
  profile: BuildProfile;
  inspection: ProjectInspection | null;
  gitStatus: GitRepoStatus | null;
  commits: GitCommitInfo[];
  ghSummary: GitHubRepoSummary | null;
  hasGithubPat: boolean;
  defaultWorktreeRoot: string;
  fetchingGit: boolean;
  pullingBranch: string | null;
  syncingSubmodules: boolean;
  isRunning: boolean;
  onChangeProfile: (updated: BuildProfile) => void;
  onFetchRemote: () => void;
  onPullBranch: (branch: string) => void;
  onSyncSubmodules: () => void;
  onSelectBranchOrMode: (mode: "default_branch" | "branch" | "commit", branch: string) => void;
  onPickWorktreeDir: () => void;
  onOpenGlobalGithubSettings: () => void;
}

export const ProjectGitPanel: React.FC<ProjectGitPanelProps> = ({
  profile,
  inspection,
  gitStatus,
  commits,
  ghSummary,
  hasGithubPat,
  defaultWorktreeRoot,
  fetchingGit,
  pullingBranch,
  syncingSubmodules,
  isRunning,
  onChangeProfile,
  onFetchRemote,
  onPullBranch,
  onSyncSubmodules,
  onSelectBranchOrMode,
  onPickWorktreeDir,
  onOpenGlobalGithubSettings,
}) => {
  const { t, lang } = useI18n();
  const gc = profile.gitConfig;

  const detectedDefault =
    ghSummary?.defaultBranch?.trim() || gitStatus?.defaultBranch?.trim() || "";
  const activeBranch = resolveTargetBranchDisplay(profile, gitStatus, ghSummary);

  const uniqueBranches = Array.from(
    (gitStatus?.branches ?? [])
      .reduce((acc, b) => {
        const clean = stripRemotePrefix(b.name, b.isRemote);
        const existing = acc.get(clean);
        if (!existing || (existing.isRemote && !b.isRemote)) {
          acc.set(clean, b);
        }
        return acc;
      }, new Map<string, NonNullable<GitRepoStatus["branches"]>[number]>())
      .entries()
  );

  const branchValue =
    gc.targetMode === "default_branch"
      ? detectedDefault || activeBranch
      : gc.targetBranch.trim() || detectedDefault || activeBranch;

  const selectedBranchInfo = findLocalBranchInfo(gitStatus, branchValue);
  const behindCount = selectedBranchInfo?.behind ?? 0;
  const canPull =
    Boolean(gitStatus?.isGitRepo) &&
    gc.targetMode !== "commit" &&
    Boolean(branchValue.trim()) &&
    branchValue !== "HEAD" &&
    branchValue !== "default";

  const patchGc = (partial: Partial<BuildProfile["gitConfig"]>) => {
    onChangeProfile({
      ...profile,
      gitConfig: { ...gc, ...partial },
    });
  };

  const versionPreview = formatVersionString(profile);
  const tagPreview = (gc.tagPattern || "v{version}-b{build}")
    .replace("{version}", versionPreview)
    .replace("{build}", String(profile.versionConfig.buildNumber))
    .replace("{branch}", activeBranch.replace(/[^\w.-]+/g, "-"));

  const ghOwnerRepo = gitStatus?.githubOwnerRepo || ghSummary?.fullName || null;

  return (
    <div className="flex flex-col gap-[16px]">
      {/* Top Repository Connection Banner */}
      <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--modal-panel)] px-[16px] py-[13px] flex items-center justify-between gap-[12px] flex-wrap">
        <div className="flex items-center gap-[12px] min-w-0">
          <span className="h-[36px] w-[36px] rounded-[10px] border border-[var(--divider)] bg-[var(--surface-control)] flex items-center justify-center text-[var(--label-primary)] shrink-0">
            <BrandIconGitHub className="w-[18px] h-[18px]" />
          </span>
          <div className="flex flex-col gap-[3px] min-w-0">
            <div className="flex items-center gap-[8px] flex-wrap">
              <span className="text-[13.5px] font-bold font-mono-code text-[var(--label-primary)] truncate">
                {ghOwnerRepo ||
                  gitStatus?.remoteUrl ||
                  inspection?.gitRepoRoot ||
                  t("Sem repositório Git conectado", "No Git repository connected")}
              </span>
              {gitStatus?.isGitRepo && (
                <ForgeStatusBadge tone={gitStatus.isDirty ? "yellow" : "green"}>
                  {gitStatus.isDirty
                    ? t(
                        `● ${gitStatus.dirtyFilesCount} pendência(s)`,
                        `● ${gitStatus.dirtyFilesCount} dirty`
                      )
                    : t("● Working tree limpo", "● Clean working tree")}
                </ForgeStatusBadge>
              )}
              <ForgeStatusBadge tone={hasGithubPat ? "accent" : "neutral"}>
                {hasGithubPat ? "PAT Global DPAPI ✓" : t("PAT opcional", "PAT optional")}
              </ForgeStatusBadge>
            </div>
            <span
              className="text-[11.5px] text-[var(--label-secondary)] truncate"
              title={
                gitStatus?.isGitRepo
                  ? `${gitStatus.repoRoot} · Branch: ${activeBranch}`
                  : undefined
              }
            >
              {gitStatus?.isGitRepo
                ? `${t("Raiz local", "Local root")}: ${gitStatus.repoRoot} · Branch: ${activeBranch}`
                : t(
                    "Pasta do .uproject não está em um repositório Git.",
                    "The .uproject folder is not inside a Git repository."
                  )}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-[8px] flex-wrap shrink-0">
          {gitStatus?.isGitRepo && (
            <ForgeButton
              size="sm"
              disabled={fetchingGit || isRunning}
              onClick={onFetchRemote}
            >
              <RefreshCw className={`w-[13px] h-[13px] ${fetchingGit ? "animate-spin" : ""}`} />
              Fetch
            </ForgeButton>
          )}
          {canPull && (
            <ForgeButton
              size="sm"
              disabled={Boolean(pullingBranch) || syncingSubmodules || isRunning}
              onClick={() => onPullBranch(branchValue)}
            >
              <ArrowDown className="w-[13px] h-[13px]" />
              {pullingBranch
                ? t("Atualizando…", "Pulling…")
                : behindCount > 0
                ? `Pull (↓${behindCount})`
                : "Pull"}
            </ForgeButton>
          )}
          {gitStatus?.isGitRepo && gitStatus.hasSubmodules && (
            <ForgeButton
              size="sm"
              disabled={syncingSubmodules || fetchingGit || Boolean(pullingBranch) || isRunning}
              onClick={onSyncSubmodules}
              title={t(
                "Executa submodule sync + update --init --recursive e resolve problemas de submódulos automaticamente",
                "Runs submodule sync + update --init --recursive and automatically resolves submodule issues"
              )}
            >
              <RefreshCw
                className={`w-[13px] h-[13px] ${syncingSubmodules ? "animate-spin" : ""}`}
              />
              {syncingSubmodules
                ? t("Submódulos…", "Submodules…")
                : t("Submódulos", "Submodules")}
            </ForgeButton>
          )}
          {ghOwnerRepo && (
            <ForgeButton
              size="sm"
              onClick={() => void openUrl(`https://github.com/${ghOwnerRepo}`)}
            >
              <ExternalLink className="w-[13px] h-[13px]" />
              GitHub
            </ForgeButton>
          )}
        </div>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-[16px] items-start">
        {/* Left: Target mode, worktree, LFS, Auto-tag */}
        <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[12px]">
          <h3 className="text-[13.5px] font-semibold text-[var(--label-primary)] m-0">
            {t("Origem da build & automação Git", "Build source & Git automation")}
          </h3>

          {/* Target mode segmented buttons */}
          <div className="grid grid-cols-3 gap-[4px] p-[3px] rounded-[10px] border border-[var(--divider)] bg-[var(--segmented-bg)]">
            {(
              [
                { id: "default_branch" as const, pt: "Branch padrão", en: "Default branch" },
                { id: "branch" as const, pt: "Branch fixa", en: "Specific branch" },
                { id: "commit" as const, pt: "Commit (SHA)", en: "Commit (SHA)" },
              ] as const
            ).map((opt) => {
              const active = gc.targetMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    const nextBranch =
                      opt.id === "default_branch"
                        ? ""
                        : gc.targetBranch.trim() ||
                          detectedDefault ||
                          uniqueBranches[0]?.[0] ||
                          gitStatus?.currentBranch ||
                          "";
                    onSelectBranchOrMode(opt.id, nextBranch);
                  }}
                  className={`h-[30px] rounded-[8px] text-[11.5px] cursor-pointer transition-all ${
                    active
                      ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                      : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                  }`}
                >
                  {t(opt.pt, opt.en)}
                </button>
              );
            })}
          </div>

          <ForgeFieldLabel
            label={t("Branch de build", "Target branch")}
            hint={t(
              "No Hub você também pode alternar rapidamente pelo seletor de branch do card.",
              "You can also switch branches quickly from the card selector on the Hub."
            )}
          >
            <ForgeSelect
              value={branchValue}
              disabled={gc.targetMode === "default_branch"}
              onChange={(e) => onSelectBranchOrMode(gc.targetMode, e.target.value)}
            >
              {uniqueBranches.length === 0 ? (
                <option value={branchValue}>{branchValue}</option>
              ) : (
                uniqueBranches.map(([clean]) => (
                  <option key={clean} value={clean}>
                    {clean}
                  </option>
                ))
              )}
            </ForgeSelect>
          </ForgeFieldLabel>

          <ForgeFieldLabel label={t("Pasta de Git Worktree isolado", "Isolated Git Worktree folder")}>
            <ForgeTextField
              value={gc.worktreePath}
              onChange={(e) => patchGc({ worktreePath: e.target.value })}
              placeholder={defaultWorktreeRoot || "D:\\Worktrees\\Project"}
              actionLabel={t("Procurar…", "Browse…")}
              onAction={onPickWorktreeDir}
            />
          </ForgeFieldLabel>

          <div className="flex flex-col gap-[8px] pt-[2px]">
            <ForgeCheckbox
              checked={gc.syncMode === "isolated_worktree"}
              onChange={(v) =>
                patchGc({ syncMode: v ? "isolated_worktree" : "direct_safe" })
              }
              label={t(
                "Compilar em Git Worktree isolado (não interfere no trabalho local)",
                "Build in isolated Git Worktree (does not touch local working tree)"
              )}
            />
            <ForgeCheckbox
              checked={gc.autoPull}
              onChange={(v) => patchGc({ autoPull: v })}
              label={t(
                "Atualizar branch (pull fast-forward) antes de compilar",
                "Pull branch (fast-forward) before building"
              )}
            />
            <ForgeCheckbox
              checked={Boolean(gc.lfsPull)}
              onChange={(v) => patchGc({ lfsPull: v })}
              label={t(
                "Baixar arquivos Git LFS (git lfs pull)",
                "Download Git LFS files (git lfs pull)"
              )}
            />
            <ForgeCheckbox
              checked={Boolean(gc.tagOnSuccess)}
              onChange={(v) => patchGc({ tagOnSuccess: v })}
              label={t(
                "Criar tag Git automaticamente quando a build concluir com sucesso",
                "Create a Git tag automatically when the build succeeds"
              )}
            />
          </div>

          {gc.tagOnSuccess && (
            <div className="flex flex-col gap-[8px] pt-[4px] border-t border-[var(--divider)]">
              <ForgeFieldLabel label={t("Padrão da tag", "Tag pattern")}>
                <ForgeTextField
                  value={gc.tagPattern ?? "v{version}-b{build}"}
                  onChange={(e) => patchGc({ tagPattern: e.target.value })}
                  placeholder="v{version}-b{build}"
                />
              </ForgeFieldLabel>
              <div className="flex items-center justify-between gap-[8px] rounded-[8px] border border-[var(--divider)] bg-[var(--surface-code)] px-[11px] py-[7px] text-[11px]">
                <span className="text-[var(--label-secondary)]">
                  {t("Próxima tag automática:", "Next automatic tag:")}
                </span>
                <span className="font-mono-code font-bold text-[var(--profile-ink)]">
                  {tagPreview}
                </span>
              </div>
              <ForgeCheckbox
                checked={Boolean(gc.pushTag)}
                onChange={(v) => patchGc({ pushTag: v })}
                label={t("Enviar a tag para o remoto (git push)", "Push tag to remote (git push)")}
              />
            </div>
          )}
        </div>

        {/* Right: Recent commits + Single Global PAT link */}
        <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[12px]">
          <div className="flex items-center justify-between gap-[8px]">
            <h3 className="text-[13.5px] font-semibold text-[var(--label-primary)] m-0">
              {t("Commits recentes (fixar SHA opcional)", "Recent commits (optional SHA pin)")}
            </h3>
            <ForgeStatusBadge tone="accent" className="font-mono-code">
              {activeBranch}
            </ForgeStatusBadge>
          </div>

          <div className="flex flex-col gap-[7px] max-h-[300px] overflow-y-auto pr-[2px]">
            {/* HEAD auto row */}
            <div
              onClick={() =>
                patchGc({
                  targetMode: gc.targetMode === "commit" ? "branch" : gc.targetMode,
                  targetCommit: null,
                })
              }
              className={`rounded-[10px] border px-[12px] py-[9px] flex items-center gap-[10px] cursor-pointer transition-colors ${
                gc.targetMode !== "commit" || !gc.targetCommit
                  ? "forge-tab-active"
                  : "border-[var(--divider)] bg-[var(--surface-control)]/60 hover:bg-[var(--fill-hover)]"
              }`}
            >
              <ForgeRadio
                selected={gc.targetMode !== "commit" || !gc.targetCommit}
                onSelect={() =>
                  patchGc({
                    targetMode: gc.targetMode === "commit" ? "branch" : gc.targetMode,
                    targetCommit: null,
                  })
                }
              />
              <div className="flex flex-col gap-[2px] min-w-0 flex-1">
                <div className="flex items-center gap-[7px]">
                  <ForgeStatusBadge tone="accent" className="font-mono-code">
                    HEAD · {commits[0]?.shortHash || "auto"}
                  </ForgeStatusBadge>
                  <span className="text-[12px] font-semibold text-[var(--label-primary)] truncate">
                    {t("Usar último commit da branch (automático)", "Use branch HEAD (automatic)")}
                  </span>
                </div>
                {commits[0] && (
                  <span className="text-[11px] text-[var(--label-secondary)] truncate">
                    {commits[0].subject} · {commits[0].authorName}
                  </span>
                )}
              </div>
            </div>

            {commits.slice(0, 8).map((c) => {
              const selected =
                gc.targetMode === "commit" &&
                (gc.targetCommit === c.hash || gc.targetCommit === c.shortHash);
              return (
                <div
                  key={c.hash}
                  onClick={() => patchGc({ targetMode: "commit", targetCommit: c.hash })}
                  className={`rounded-[10px] border px-[12px] py-[9px] flex items-center gap-[10px] cursor-pointer transition-colors ${
                    selected
                      ? "forge-tab-active"
                      : "border-[var(--divider)] bg-[var(--surface-control)]/60 hover:bg-[var(--fill-hover)]"
                  }`}
                >
                  <ForgeRadio
                    selected={selected}
                    onSelect={() => patchGc({ targetMode: "commit", targetCommit: c.hash })}
                  />
                  <div className="flex flex-col gap-[2px] min-w-0 flex-1">
                    <div className="flex items-center gap-[7px]">
                      <ForgeStatusBadge tone="neutral" className="font-mono-code shrink-0">
                        {c.shortHash}
                      </ForgeStatusBadge>
                      <span className="text-[12px] font-medium text-[var(--label-primary)] truncate">
                        {c.subject}
                      </span>
                    </div>
                    <span className="text-[10.5px] text-[var(--label-secondary)] truncate">
                      {c.authorName} · {formatDatePtBr(c.dateIso, lang)}
                    </span>
                  </div>
                </div>
              );
            })}

            {commits.length === 0 && (
              <p className="text-[11.5px] text-[var(--label-secondary)] m-0 py-[10px]">
                {t(
                  "Nenhum commit carregado para esta branch.",
                  "No commits loaded for this branch."
                )}
              </p>
            )}
          </div>

          {/* Single Global PAT Reference (eliminates 3x GitHub duplication) */}
          <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[12px] py-[10px] flex items-center justify-between gap-[10px] flex-wrap">
            <div className="flex flex-col gap-[1px]">
              <span className="text-[12px] font-semibold text-[var(--label-primary)]">
                {t("Autenticação GitHub (Token PAT)", "GitHub Authentication (PAT)")}
              </span>
              <span className="text-[11px] text-[var(--label-secondary)]">
                {t(
                  "Configurada uma única vez no Cofre Global DPAPI",
                  "Configured once in the Global DPAPI Vault"
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenGlobalGithubSettings}
              className="inline-flex items-center gap-[4px] text-[11.5px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer bg-transparent border-0 p-0"
            >
              {t("Gerenciar Token", "Manage Token")}
              <ExternalLink className="w-[12px] h-[12px]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

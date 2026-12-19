import React from "react";
import { useI18n } from "../i18n";
import { ActiveIndicator, ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  BuildHistoryEntry,
  BuildProfile,
  GitCommitInfo,
  GitHubRepoSummary,
  GitRepoStatus,
  ProjectInspection,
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
  ForgeRadio,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeTextField,
  type ScreenId,
} from "../components/ForgeUI";
import {
  findLocalBranchInfo,
  formatDatePtBr,
  formatDateShortDay,
  formatVersionString,
  resolveTargetBranchDisplay,
  resolveTargetCommitDisplay,
  stripRemotePrefix,
} from "../utils/format";
import { api } from "../api/tauri";

const PipelineStepTabs: React.FC<{
  activeStep: number;
  onNavigate: (s: ScreenId) => void;
}> = ({ activeStep, onNavigate }) => {
  const { t } = useI18n();
  const steps: { num: string; label: string; target: ScreenId }[] = [
    { num: "01", label: t("Origem", "Source"), target: "source" },
    { num: "02", label: t("Versão", "Version"), target: "version" },
    { num: "03", label: "Build", target: "unreal" },
    { num: "04", label: "Steam", target: "steam" },
    { num: "05", label: t("Revisão", "Review"), target: "review" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-[8px]">
      {steps.map((st, idx) => {
        const isCurrent = idx + 1 === activeStep;
        return (
          <button
            key={st.num}
            type="button"
            onClick={() => onNavigate(st.target)}
            className={`relative rounded-[10px] px-[13px] py-[7px] text-[12px] leading-[15px] cursor-pointer transition-colors whitespace-nowrap ${
              isCurrent
                ? "text-[var(--profile-ink)] font-semibold"
                : "bg-[var(--fill-primary)] border border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
            }`}
          >
            {isCurrent && (
              <ActiveIndicator
                layoutId="pipeline-step-pill"
                className="absolute inset-0 rounded-[10px] forge-tab-active"
              />
            )}
            <span className="relative z-10">
              {st.num} &nbsp;{st.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export const SourceView: React.FC<{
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
  onChangeProfile: (p: BuildProfile) => void;
  onBrowseUproject: () => void;
  onRefreshGit: () => void;
  onFetchRemote: () => void;
  onPullBranch: (branch: string) => void;
  onSyncSubmodules: () => void;
  onSyncNow: () => void;
  onSelectBranchOrMode: (
    mode: "default_branch" | "branch" | "commit",
    branch: string
  ) => void;
  onPickWorktreeDir: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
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
  onBrowseUproject,
  onRefreshGit,
  onFetchRemote,
  onPullBranch,
  onSyncSubmodules,
  onSyncNow,
  onSelectBranchOrMode,
  onPickWorktreeDir,
  onNavigate,
}) => {
  const { t, lang } = useI18n();
  const { gitConfig } = profile;
  const detectedDefault =
    ghSummary?.defaultBranch?.trim() || gitStatus?.defaultBranch?.trim() || "";
  const activeBranch = resolveTargetBranchDisplay(profile, gitStatus, ghSummary);
  const shortSha = resolveTargetCommitDisplay(profile, gitStatus, ghSummary);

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
    gitConfig.targetMode === "default_branch"
      ? detectedDefault || activeBranch
      : gitConfig.targetBranch.trim() || detectedDefault || activeBranch;
  const selectedBranchInfo = findLocalBranchInfo(gitStatus, branchValue);
  const selectedBranchBehind = selectedBranchInfo?.behind ?? 0;
  const selectedBranchAhead = selectedBranchInfo?.ahead ?? 0;
  const canPullSelectedBranch =
    Boolean(gitStatus?.isGitRepo) &&
    gitConfig.targetMode !== "commit" &&
    Boolean(branchValue.trim()) &&
    branchValue !== "HEAD" &&
    branchValue !== "default";
  const isPullingSelected = Boolean(pullingBranch);

  const hasMissingExplicitBranch =
    gitConfig.targetMode === "branch" &&
    Boolean(gitStatus?.isGitRepo) &&
    uniqueBranches.length > 0 &&
    Boolean(gitConfig.targetBranch.trim()) &&
    !uniqueBranches.some(([clean]) => clean === gitConfig.targetBranch.trim());

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   CÓDIGO-FONTE",
          "WORKSPACE   /   SOURCE CONTROL"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[18px]"
      >
        <PipelineStepTabs activeStep={1} onNavigate={onNavigate} />

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px] gap-[12px] items-start">
          {/* Left card */}
          <ForgeCard className="flex flex-col gap-[14px]">
            <div>
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Repositório", "Repository")}
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] mt-[4px]">
                {t(
                  "A origem será fixada pelo SHA no início da execução.",
                  "The source revision is pinned by commit SHA when execution starts."
                )}
              </p>
            </div>

            <ForgeFieldLabel label={t("Projeto Unreal (.uproject)", "Unreal project (.uproject)")}>
              <ForgeTextField
                value={profile.uprojectPath}
                onChange={(e) =>
                  onChangeProfile({ ...profile, uprojectPath: e.target.value })
                }
                placeholder={t("D:\\Projects\\Jogo\\Jogo.uproject", "D:\\Projects\\Game\\Game.uproject")}
                actionLabel={t("Procurar…", "Browse…")}
                onAction={onBrowseUproject}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label={t("Repositório", "Repository")}
              hint={
                gitStatus?.isGitRepo
                  ? `${t("Raiz local", "Local root")}: ${gitStatus.repoRoot}${
                      gitStatus.isDirty
                        ? t(
                            ` · ${gitStatus.dirtyFilesCount} alteração(ões) pendente(s)`,
                            ` · ${gitStatus.dirtyFilesCount} pending change(s)`
                          )
                        : t(" · Working tree limpo", " · Clean working tree")
                    }`
                  : t(
                      "Pasta do .uproject não está em um repositório Git.",
                      "The .uproject directory is not inside a Git repository."
                    )
              }
            >
              <ForgeTextField
                value={
                  gitStatus?.githubOwnerRepo ||
                  gitStatus?.remoteUrl ||
                  inspection?.gitRepoRoot ||
                  t("Não conectado a um repositório Git", "Not connected to a Git repository")
                }
                readOnly
                actionLabel={t("Atualizar", "Refresh")}
                actionDisabled={fetchingGit}
                onAction={onRefreshGit}
              />
            </ForgeFieldLabel>

            <div className="grid grid-cols-2 gap-[12px]">
              <ForgeFieldLabel label={t("Selecionar por", "Target mode")}>
                <ForgeSelect
                  value={gitConfig.targetMode}
                  onChange={(e) => {
                    const nextMode = e.target.value as
                      | "default_branch"
                      | "branch"
                      | "commit";
                    const existingTarget = gitConfig.targetBranch.trim();
                    const branchIsValid =
                      Boolean(existingTarget) &&
                      (uniqueBranches.length === 0 ||
                        uniqueBranches.some(([clean]) => clean === existingTarget));
                    const nextBranch =
                      nextMode === "default_branch"
                        ? ""
                        : branchIsValid
                        ? existingTarget
                        : detectedDefault ||
                          uniqueBranches[0]?.[0] ||
                          gitStatus?.currentBranch ||
                          "";
                    onSelectBranchOrMode(nextMode, nextBranch);
                  }}
                >
                  <option value="default_branch">
                    {detectedDefault
                      ? t(
                          `Branch padrão (${detectedDefault})`,
                          `Default branch (${detectedDefault})`
                        )
                      : t("Branch padrão (detectar do Git)", "Default branch (auto-detect)")}
                  </option>
                  <option value="branch">{t("Branch específica", "Specific branch")}</option>
                  <option value="commit">{t("Commit específico (SHA)", "Specific commit (SHA)")}</option>
                </ForgeSelect>
              </ForgeFieldLabel>

              <ForgeFieldLabel label="Branch">
                <ForgeSelect
                  value={branchValue}
                  disabled={gitConfig.targetMode === "default_branch"}
                  onChange={(e) =>
                    onSelectBranchOrMode(gitConfig.targetMode, e.target.value)
                  }
                >
                  {uniqueBranches.length === 0 ? (
                    <option value={branchValue}>{branchValue}</option>
                  ) : (
                    <>
                      {hasMissingExplicitBranch && (
                        <option value={gitConfig.targetBranch.trim()}>
                          {gitConfig.targetBranch.trim()}{" "}
                          {t("(não encontrada)", "(not found)")}
                        </option>
                      )}
                      {uniqueBranches.map(([cleanName, b]) => {
                        const suffixParts: string[] = [];
                        if (b.isCurrent) suffixParts.push(t("atual", "current"));
                        if (!b.isRemote && (b.behind ?? 0) > 0) {
                          suffixParts.push(t(`↓${b.behind} atrás`, `↓${b.behind} behind`));
                        }
                        return (
                          <option key={b.fullName} value={cleanName}>
                            {cleanName}
                            {suffixParts.length > 0 ? ` (${suffixParts.join(" · ")})` : ""}
                          </option>
                        );
                      })}
                    </>
                  )}
                </ForgeSelect>
              </ForgeFieldLabel>
            </div>

            {hasMissingExplicitBranch && (
              <ForgeCallout tone="yellow">
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <span>
                    {t("A branch configurada", "Configured branch")} (
                    <strong>{gitConfig.targetBranch}</strong>){" "}
                    {t("não existe neste repositório.", "does not exist in this repository.")}{" "}
                    {detectedDefault
                      ? t(
                          `A branch padrão detectada é "${detectedDefault}".`,
                          `Detected default branch is "${detectedDefault}".`
                        )
                      : t(
                          "Selecione uma branch existente ou use a detecção automática.",
                          "Select an existing branch or use automatic detection."
                        )}
                  </span>
                  <ForgeButton
                    onClick={() => onSelectBranchOrMode("default_branch", "")}
                  >
                    {detectedDefault
                      ? t(
                          `Usar branch padrão (${detectedDefault})`,
                          `Use default branch (${detectedDefault})`
                        )
                      : t("Usar branch padrão", "Use default branch")}
                  </ForgeButton>
                </div>
              </ForgeCallout>
            )}

            {gitStatus?.tags && gitStatus.tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-[6px]">
                <span className="text-[10px] text-[var(--label-secondary)]">
                  TAGS:
                </span>
                {gitStatus.tags.slice(0, 6).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      onChangeProfile({
                        ...profile,
                        gitConfig: {
                          ...gitConfig,
                          targetMode: "commit",
                          targetCommit: tag,
                        },
                      })
                    }
                    className="rounded-[8px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[10px] py-[4px] text-[11px] leading-[14px] text-[var(--label-secondary)] hover:text-[var(--profile-ink)] cursor-pointer transition-colors"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}

            {canPullSelectedBranch && selectedBranchBehind > 0 && (
              <ForgeCallout tone="yellow">
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <span>
                    {t(
                      `A branch local "${branchValue}" está ${selectedBranchBehind} commit(s) atrás do remoto${
                        selectedBranchAhead > 0
                          ? ` e ${selectedBranchAhead} à frente`
                          : ""
                      }. Você pode puxar somente os commits desta branch sem alterar a branch padrão.`,
                      `Local branch "${branchValue}" is ${selectedBranchBehind} commit(s) behind remote${
                        selectedBranchAhead > 0
                          ? ` and ${selectedBranchAhead} ahead`
                          : ""
                      }. You can pull only this branch's commits without touching the default branch.`
                    )}
                  </span>
                  <ForgeButton
                    disabled={isRunning || isPullingSelected || fetchingGit}
                    onClick={() => onPullBranch(branchValue)}
                  >
                    {isPullingSelected
                      ? t(`Atualizando ${branchValue}…`, `Pulling ${branchValue}…`)
                      : t(`Fazer pull de ${branchValue}`, `Pull ${branchValue}`)}
                  </ForgeButton>
                </div>
              </ForgeCallout>
            )}

            <div className="flex flex-wrap items-center gap-[10px]">
              <ForgeButton
                disabled={fetchingGit || isPullingSelected || !gitStatus?.isGitRepo}
                onClick={onFetchRemote}
              >
                {fetchingGit
                  ? t("Sincronizando remotas…", "Fetching remotes…")
                  : t("Atualizar branches", "Refresh branches")}
              </ForgeButton>
              {canPullSelectedBranch && (
                <ForgeButton
                  disabled={isRunning || isPullingSelected || fetchingGit}
                  onClick={() => onPullBranch(branchValue)}
                >
                  {isPullingSelected
                    ? t(`Puxando "${branchValue}"…`, `Pulling "${branchValue}"…`)
                    : selectedBranchBehind > 0
                    ? t(
                        `Pull de "${branchValue}" (↓${selectedBranchBehind})`,
                        `Pull "${branchValue}" (↓${selectedBranchBehind})`
                      )
                    : t(`Pull de "${branchValue}"`, `Pull "${branchValue}"`)}
                </ForgeButton>
              )}
              {gitStatus?.isGitRepo && gitStatus.hasSubmodules && (
                <ForgeButton
                  disabled={
                    isRunning || isPullingSelected || fetchingGit || syncingSubmodules
                  }
                  onClick={onSyncSubmodules}
                >
                  {syncingSubmodules
                    ? t("Atualizando submódulos…", "Updating submodules…")
                    : t("Atualizar submódulos", "Update submodules")}
                </ForgeButton>
              )}
              <ForgeButton
                disabled={isRunning || isPullingSelected || syncingSubmodules || !gitStatus?.isGitRepo}
                onClick={onSyncNow}
              >
                {t("Sincronizar agora", "Sync now")}
              </ForgeButton>
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t("Branch padrão", "Default branch")}:{" "}
              {detectedDefault || t("não detectada", "not detected")} ·{" "}
              {ghSummary
                ? t(
                    `${ghSummary.openPrs.length} PR(s) abertos no GitHub`,
                    `${ghSummary.openPrs.length} open PR(s) on GitHub`
                  )
                : t(
                    "Inclui branches remotas e tags.",
                    "Includes remote branches and tags."
                  )}
            </p>
          </ForgeCard>

          {/* Right card */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Checkout isolado", "Isolated checkout")}
            </h2>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "A build pode usar um worktree separado para que seu projeto e alterações locais não sejam descartados.",
                "Builds can use a separate worktree so your active editor workspace and local edits are untouched."
              )}
            </p>

            <ForgeFieldLabel label={t("Modo de checkout", "Checkout mode")}>
              <ForgeSelect
                value={gitConfig.syncMode}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    gitConfig: {
                      ...gitConfig,
                      syncMode: e.target.value as "direct_safe" | "isolated_worktree",
                    },
                  })
                }
              >
                <option value="isolated_worktree">
                  {t(
                    "Git Worktree isolada (Recomendado)",
                    "Isolated Git Worktree (Recommended)"
                  )}
                </option>
                <option value="direct_safe">
                  {t(
                    "Checkout direto seguro no repositório",
                    "Safe direct checkout in repository"
                  )}
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {gitConfig.syncMode === "isolated_worktree" ? (
              <ForgeFieldLabel label={t("Diretório do worktree", "Worktree directory")}>
                <ForgeTextField
                  value={gitConfig.worktreePath}
                  onChange={(e) =>
                    onChangeProfile({
                      ...profile,
                      gitConfig: { ...gitConfig, worktreePath: e.target.value },
                    })
                  }
                  placeholder={defaultWorktreeRoot}
                  actionLabel={t("Procurar…", "Browse…")}
                  onAction={onPickWorktreeDir}
                />
              </ForgeFieldLabel>
            ) : (
              <ForgeFieldLabel
                label={t(
                  "Se houver alterações locais (dirty tree)",
                  "If uncommitted changes exist (dirty tree)"
                )}
              >
                <ForgeSelect
                  value={gitConfig.dirtyPolicy}
                  onChange={(e) =>
                    onChangeProfile({
                      ...profile,
                      gitConfig: {
                        ...gitConfig,
                        dirtyPolicy: e.target.value as "abort" | "auto_stash",
                      },
                    })
                  }
                >
                  <option value="abort">
                    {t("Abortar por segurança", "Abort for safety")}
                  </option>
                  <option value="auto_stash">
                    {t("Auto-Stash temporário e restaurar", "Temporary Auto-Stash and restore")}
                  </option>
                </ForgeSelect>
              </ForgeFieldLabel>
            )}

            <div className="flex flex-col gap-[8px] pt-[2px]">
              <ForgeCheckbox
                checked={gitConfig.enabledInPipeline}
                onChange={(v) =>
                  onChangeProfile({
                    ...profile,
                    gitConfig: { ...gitConfig, enabledInPipeline: v },
                  })
                }
                label={t(
                  "Executar sincronização Git na pipeline",
                  "Run Git sync during pipeline"
                )}
              />
              <ForgeCheckbox
                checked={gitConfig.autoPull}
                onChange={(v) =>
                  onChangeProfile({
                    ...profile,
                    gitConfig: { ...gitConfig, autoPull: v },
                  })
                }
                label={t(
                  "Pull fast-forward antes da build",
                  "Fast-forward pull before build"
                )}
              />
              <ForgeCheckbox
                checked={gitConfig.restoreBranchAfterBuild}
                onChange={(v) =>
                  onChangeProfile({
                    ...profile,
                    gitConfig: { ...gitConfig, restoreBranchAfterBuild: v },
                  })
                }
                label={t(
                  "Restaurar branch anterior após concluir",
                  "Restore previous branch after completion"
                )}
              />
              <ForgeCheckbox
                checked={Boolean(gitConfig.lfsPull)}
                onChange={(v) =>
                  onChangeProfile({
                    ...profile,
                    gitConfig: { ...gitConfig, lfsPull: v },
                  })
                }
                label={t(
                  "Baixar arquivos Git LFS (git lfs pull)",
                  "Download Git LFS files (git lfs pull)"
                )}
              />
              <ForgeCheckbox
                checked={Boolean(gitConfig.tagOnSuccess)}
                onChange={(v) =>
                  onChangeProfile({
                    ...profile,
                    gitConfig: { ...gitConfig, tagOnSuccess: v },
                  })
                }
                label={t(
                  "Criar tag Git quando a pipeline terminar com sucesso",
                  "Create a Git tag when the pipeline succeeds"
                )}
              />
            </div>

            {gitConfig.tagOnSuccess && (
              <div className="flex flex-col gap-[10px]">
                <ForgeFieldLabel
                  label={t("Padrão da tag", "Tag pattern")}
                  hint={t(
                    "Variáveis: {version}, {build}, {branch}, {project}, {date}",
                    "Variables: {version}, {build}, {branch}, {project}, {date}"
                  )}
                >
                  <ForgeTextField
                    value={gitConfig.tagPattern ?? "v{version}-b{build}"}
                    onChange={(e) =>
                      onChangeProfile({
                        ...profile,
                        gitConfig: { ...gitConfig, tagPattern: e.target.value },
                      })
                    }
                    placeholder="v{version}-b{build}"
                  />
                </ForgeFieldLabel>
                <ForgeCheckbox
                  checked={Boolean(gitConfig.pushTag)}
                  onChange={(v) =>
                    onChangeProfile({
                      ...profile,
                      gitConfig: { ...gitConfig, pushTag: v },
                    })
                  }
                  label={t(
                    "Enviar a tag para o remoto (git push)",
                    "Push the tag to the remote (git push)"
                  )}
                />
              </div>
            )}

            <div>
              <ForgeStatusBadge tone={hasGithubPat ? "green" : "neutral"}>
                {hasGithubPat
                  ? t(
                      "Autenticação GitHub local configurada",
                      "Local GitHub authentication configured"
                    )
                  : t(
                      "GitHub PAT opcional (repositórios públicos)",
                      "GitHub PAT optional (public repositories)"
                    )}
              </ForgeStatusBadge>
            </div>

            <div>
              <ForgeButton onClick={() => onNavigate("settings")}>
                {t("Gerenciar conexão", "Manage connection")}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        {/* Commits table */}
        <div className="flex flex-col gap-[4px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            {t("Commit de origem", "Source commit")}
          </h3>
          <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
            {t(
              "Selecione um commit ou use o mais recente da branch ao executar.",
              "Select a specific commit or always use the latest branch commit when running."
            )}
          </p>
        </div>

        <ForgeCard className="px-[20px] py-[8px]">
          <div className="grid grid-cols-[minmax(115px,1fr)_84px_minmax(160px,1.5fr)_minmax(150px,auto)] gap-[14px] py-[12px] border-b border-[var(--divider)] text-[11px] leading-[14px] font-semibold text-[var(--label-secondary)] uppercase">
            <span>{t("SELEÇÃO", "SELECT")}</span>
            <span>COMMIT</span>
            <span>{t("MENSAGEM", "MESSAGE")}</span>
            <span>{t("AUTOR / DATA", "AUTHOR / DATE")}</span>
          </div>

          <div className="max-h-[260px] overflow-y-auto divide-y divide-[var(--divider)]">
            <div className="grid grid-cols-[minmax(115px,1fr)_84px_minmax(160px,1.5fr)_minmax(150px,auto)] gap-[14px] items-center py-[13px] text-[13px]">
              <ForgeRadio
                selected={
                  gitConfig.targetMode !== "commit" || !gitConfig.targetCommit
                }
                onSelect={() => {
                  const hasValidExplicitBranch =
                    Boolean(gitConfig.targetBranch.trim()) &&
                    (!detectedDefault || gitConfig.targetBranch.trim() !== detectedDefault) &&
                    (uniqueBranches.length === 0 ||
                      uniqueBranches.some(([clean]) => clean === gitConfig.targetBranch.trim()));
                  onChangeProfile({
                    ...profile,
                    gitConfig: {
                      ...gitConfig,
                      targetMode:
                        gitConfig.targetMode === "commit"
                          ? hasValidExplicitBranch
                            ? "branch"
                            : "default_branch"
                          : gitConfig.targetMode,
                      targetCommit: null,
                    },
                  });
                }}
                label={t("Usar HEAD da branch", "Use branch HEAD")}
              />
              <span className="font-mono-code text-[11px] text-[var(--profile-ink)]">
                {commits[0]?.shortHash || "HEAD"}
              </span>
              <span className="text-[var(--label-secondary)] truncate">
                {t(
                  `Último commit disponível na branch ${activeBranch}`,
                  `Latest commit available on branch ${activeBranch}`
                )}
              </span>
              <span className="text-[var(--label-secondary)]">
                {t("Automático", "Automatic")}
              </span>
            </div>

            {commits.map((c) => {
              const isSelected =
                gitConfig.targetMode === "commit" &&
                (gitConfig.targetCommit === c.hash ||
                  gitConfig.targetCommit === c.shortHash);
              return (
                <div
                  key={c.hash}
                  onClick={() =>
                    onChangeProfile({
                      ...profile,
                      gitConfig: {
                        ...gitConfig,
                        targetMode: "commit",
                        targetCommit: c.hash,
                      },
                    })
                  }
                  className="grid grid-cols-[minmax(115px,1fr)_84px_minmax(160px,1.5fr)_minmax(150px,auto)] gap-[14px] items-center py-[13px] text-[13px] cursor-pointer hover:bg-[var(--fill-tertiary)] -mx-[8px] px-[8px] rounded-[10px] transition-colors"
                >
                  <ForgeRadio
                    selected={isSelected}
                    onSelect={() =>
                      onChangeProfile({
                        ...profile,
                        gitConfig: {
                          ...gitConfig,
                          targetMode: "commit",
                          targetCommit: c.hash,
                        },
                      })
                    }
                    label={isSelected ? t("Fixar este commit", "Pin this commit") : ""}
                  />
                  <span className="font-mono-code text-[11px] text-[var(--label-primary)]">
                    {c.shortHash}
                  </span>
                  <span className="text-[var(--label-primary)] truncate">
                    {c.subject}
                  </span>
                  <span className="text-[var(--profile-ink)] truncate">
                    {c.authorName} · {formatDatePtBr(c.dateIso, lang)}
                  </span>
                </div>
              );
            })}

            {commits.length === 0 && (
              <p className="py-[14px] text-[12px] text-[var(--label-secondary)]">
                {t(
                  `Nenhum commit carregado para ${activeBranch}.`,
                  `No commits loaded for ${activeBranch}.`
                )}
              </p>
            )}
          </div>
        </ForgeCard>

        <ForgeCallout tone="accent">
          {t(
            `Selecionado: ${activeBranch} @ ${shortSha}. O SHA exato será registrado no histórico, mesmo que a branch avance.`,
            `Selected: ${activeBranch} @ ${shortSha}. The exact commit SHA will be recorded in history even if the branch advances.`
          )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>
          {t("Voltar", "Back")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("version")}>
          {t("Continuar para versão", "Continue to version")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const VersionView: React.FC<{
  profile: BuildProfile;
  gitStatus: GitRepoStatus | null;
  history: BuildHistoryEntry[];
  authorName: string;
  onChangeProfile: (p: BuildProfile) => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  gitStatus,
  history,
  authorName,
  onChangeProfile,
  onNavigate,
}) => {
  const { t, lang } = useI18n();
  const vc = profile.versionConfig;
  const versionStr = formatVersionString(profile);
  const activeBranch = resolveTargetBranchDisplay(profile, gitStatus);
  const shortSha = resolveTargetCommitDisplay(profile, gitStatus);
  const fullIdentifier = `${versionStr}+build.${vc.buildNumber}.${shortSha}`;

  const latestBuild = history.find((h) => h.profileId === profile.id) ?? null;
  const [iniSyncFeedback, setIniSyncFeedback] = React.useState<string | null>(null);

  const patchVc = (partial: Partial<BuildProfile["versionConfig"]>) => {
    onChangeProfile({
      ...profile,
      versionConfig: { ...vc, ...partial },
    });
  };

  const handleSyncIniNow = async () => {
    if (!profile.uprojectPath) return;
    try {
      const ok = await api.syncVersionIniNow(profile.uprojectPath, versionStr);
      setIniSyncFeedback(
        ok
          ? t(
              `DefaultGame.ini atualizado: ProjectVersion=${versionStr}`,
              `DefaultGame.ini updated: ProjectVersion=${versionStr}`
            )
          : t(
              "Config/DefaultGame.ini não encontrado neste projeto.",
              "Config/DefaultGame.ini not found in this project."
            )
      );
    } catch (e) {
      setIniSyncFeedback(String(e));
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   VERSIONAMENTO",
          "WORKSPACE   /   VERSIONING"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[18px]"
      >
        <PipelineStepTabs activeStep={2} onNavigate={onNavigate} />

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_380px] gap-[12px] items-start">
          {/* Left card */}
          <ForgeCard className="flex flex-col gap-[14px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Versão do pacote", "Package version")}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-[12px]">
              <ForgeFieldLabel label="Major">
                <ForgeTextField
                  type="number"
                  min={0}
                  value={vc.major}
                  onChange={(e) => patchVc({ major: Number(e.target.value) || 0 })}
                />
              </ForgeFieldLabel>
              <ForgeFieldLabel label="Minor">
                <ForgeTextField
                  type="number"
                  min={0}
                  value={vc.minor}
                  onChange={(e) => patchVc({ minor: Number(e.target.value) || 0 })}
                />
              </ForgeFieldLabel>
              <ForgeFieldLabel label="Patch">
                <ForgeTextField
                  type="number"
                  min={0}
                  value={vc.patch}
                  onChange={(e) => patchVc({ patch: Number(e.target.value) || 0 })}
                />
              </ForgeFieldLabel>
            </div>

            <ForgeFieldLabel label={t("Canal / pré-lançamento", "Channel / pre-release")}>
              <ForgeSelect
                value={
                  ["", "alpha", "beta", "rc.1", "rc.2", "dev"].includes(vc.preRelease)
                    ? vc.preRelease
                    : "__custom"
                }
                onChange={(e) => {
                  if (e.target.value !== "__custom") {
                    patchVc({ preRelease: e.target.value });
                  }
                }}
              >
                <option value="">{t("Release (sem sufixo)", "Release (no suffix)")}</option>
                <option value="dev">dev</option>
                <option value="alpha">alpha</option>
                <option value="beta">beta</option>
                <option value="rc.1">rc.1</option>
                <option value="rc.2">rc.2</option>
                {![ "", "alpha", "beta", "rc.1", "rc.2", "dev" ].includes(vc.preRelease) && (
                  <option value="__custom">{vc.preRelease}</option>
                )}
              </ForgeSelect>
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label={t("Número da próxima build", "Next build number")}
              hint={t(
                "O número é reservado ao executar e incrementado ao concluir.",
                "The number is reserved on start and incremented when completed."
              )}
            >
              <ForgeTextField
                type="number"
                min={1}
                value={vc.buildNumber}
                onChange={(e) =>
                  patchVc({ buildNumber: Math.max(1, Number(e.target.value) || 1) })
                }
                actionLabel={
                  vc.autoIncrementBuild
                    ? t("Incremento automático: ON", "Auto increment: ON")
                    : t("Incremento automático: OFF", "Auto increment: OFF")
                }
                onAction={() =>
                  patchVc({ autoIncrementBuild: !vc.autoIncrementBuild })
                }
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Formato do identificador", "Identifier template")}>
              <ForgeTextField
                value={vc.versionTemplate}
                onChange={(e) => patchVc({ versionTemplate: e.target.value })}
                placeholder="{major}.{minor}.{patch}"
              />
            </ForgeFieldLabel>
          </ForgeCard>

          {/* Right card: Preview */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <span className="text-[10px] leading-[13px] text-[var(--profile-ink)] uppercase tracking-[0.04em]">
              {t("PRÓXIMA ENTREGA", "NEXT RELEASE")}
            </span>
            <p className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              {versionStr}
            </p>
            <p className="font-mono-code text-[11px] leading-[15px] text-[var(--label-secondary)] break-all">
              {fullIdentifier}
            </p>

            <div className="flex flex-col gap-[8px] py-[4px]">
              <ForgeKeyValue label={t("Perfil", "Profile")} value={profile.name} />
              <ForgeKeyValue
                label={t("Origem", "Source")}
                value={`${activeBranch} @ ${shortSha}`}
              />
              <ForgeKeyValue
                label={t("Responsável", "Author")}
                value={authorName}
              />
              <ForgeKeyValue
                label={t("Data prevista", "Target date")}
                value={formatDateShortDay(new Date().toISOString(), lang)}
              />
              <ForgeKeyValue
                label={t("Build anterior", "Previous build")}
                value={
                  latestBuild
                    ? `#${latestBuild.buildNumber} · ${latestBuild.version}`
                    : t("Primeira build", "First build")
                }
              />
            </div>

            <ForgeCallout tone="accent">
              {t(
                "A versão do jogo e o BuildID da Steam são identificadores diferentes.",
                "Game version and Steam BuildID are separate identifiers."
              )}
            </ForgeCallout>
          </ForgeCard>
        </div>

        {/* Notas desta build */}
        <ForgeCard className="flex flex-col gap-[12px]">
          <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            {t(
              "Notas e sincronização com o projeto",
              "Notes and project sync"
            )}
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px]">
            <ForgeFieldLabel
              label={t(
                "Descrição enviada para a Steam (SteamPipe)",
                "Description uploaded to Steam (SteamPipe)"
              )}
            >
              <ForgeTextField
                value={vc.steamDescTemplate}
                onChange={(e) => patchVc({ steamDescTemplate: e.target.value })}
                placeholder="v{version} (Build #{build}) | {branch}@{shortCommit}"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Notas desta build (opcional)", "Release notes (optional)")}>
              <ForgeTextField
                value={vc.releaseNotes || ""}
                onChange={(e) => patchVc({ releaseNotes: e.target.value })}
                placeholder={t(
                  "Ex: Release candidate 1 · Ajustes de streaming e localização.",
                  "e.g. Release candidate 1 · Streaming and localization fixes."
                )}
              />
            </ForgeFieldLabel>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-[12px]">
            <ForgeCheckbox
              checked={vc.syncToDefaultGameIni}
              onChange={(v) => patchVc({ syncToDefaultGameIni: v })}
              label={t(
                "Aplicar ProjectVersion ao DefaultGame.ini durante a build",
                "Write ProjectVersion to DefaultGame.ini during build"
              )}
            />
            <div className="flex items-center gap-[10px]">
              {iniSyncFeedback && (
                <span className="text-[11px] text-[var(--profile-ink)]">
                  {iniSyncFeedback}
                </span>
              )}
              <ForgeButton
                disabled={!profile.uprojectPath}
                onClick={() => void handleSyncIniNow()}
              >
                {t("Gravar no DefaultGame.ini agora", "Write to DefaultGame.ini now")}
              </ForgeButton>
            </div>
          </div>
        </ForgeCard>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("source")}>
          {t("Voltar", "Back")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("unreal")}>
          {t("Configurar Unreal", "Configure Unreal")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

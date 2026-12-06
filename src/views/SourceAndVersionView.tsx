import React from "react";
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
  const steps: { num: string; label: string; target: ScreenId }[] = [
    { num: "01", label: "Origem", target: "source" },
    { num: "02", label: "Versão", target: "version" },
    { num: "03", label: "Build", target: "unreal" },
    { num: "04", label: "Steam", target: "steam" },
    { num: "05", label: "Revisão", target: "review" },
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
            className={`rounded-[5px] px-[9px] py-[4px] text-[10px] leading-[13px] cursor-pointer transition-colors whitespace-nowrap ${
              isCurrent
                ? "bg-[var(--profile-tint)] text-[var(--profile-ink)] font-semibold"
                : "bg-[var(--window-background)] border border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
            }`}
          >
            {st.num} &nbsp;{st.label}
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
  isRunning: boolean;
  onChangeProfile: (p: BuildProfile) => void;
  onBrowseUproject: () => void;
  onRefreshGit: () => void;
  onFetchRemote: () => void;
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
  isRunning,
  onChangeProfile,
  onBrowseUproject,
  onRefreshGit,
  onFetchRemote,
  onSyncNow,
  onSelectBranchOrMode,
  onPickWorktreeDir,
  onNavigate,
}) => {
  const { gitConfig } = profile;
  const detectedDefault =
    ghSummary?.defaultBranch?.trim() || gitStatus?.defaultBranch?.trim() || "";
  const activeBranch = resolveTargetBranchDisplay(profile, gitStatus, ghSummary);
  const shortSha = resolveTargetCommitDisplay(profile, gitStatus, ghSummary);

  const uniqueBranches = Array.from(
    new Map(
      (gitStatus?.branches ?? []).map((b) => [
        stripRemotePrefix(b.name, b.isRemote),
        b,
      ])
    ).entries()
  );

  const branchValue =
    gitConfig.targetMode === "default_branch"
      ? detectedDefault || activeBranch
      : gitConfig.targetBranch.trim() || detectedDefault || activeBranch;

  const hasMissingExplicitBranch =
    gitConfig.targetMode === "branch" &&
    Boolean(gitStatus?.isGitRepo) &&
    uniqueBranches.length > 0 &&
    Boolean(gitConfig.targetBranch.trim()) &&
    !uniqueBranches.some(([clean]) => clean === gitConfig.targetBranch.trim());

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   CÓDIGO-FONTE"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Escolha o ponto de partida."
        subtitle="Repositório, branch e commit ficam registrados em cada execução."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[18px]">
        <PipelineStepTabs activeStep={1} onNavigate={onNavigate} />

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-[12px] items-start">
          {/* Left card: Repositório */}
          <ForgeCard className="flex flex-col gap-[14px]">
            <div>
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Repositório
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] mt-[4px]">
                A origem será fixada pelo SHA no início da execução.
              </p>
            </div>

            <ForgeFieldLabel label="Projeto Unreal (.uproject)">
              <ForgeTextField
                value={profile.uprojectPath}
                onChange={(e) =>
                  onChangeProfile({ ...profile, uprojectPath: e.target.value })
                }
                placeholder="D:\Projects\Jogo\Jogo.uproject"
                actionLabel="Procurar…"
                onAction={onBrowseUproject}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label="Repositório"
              hint={
                gitStatus?.isGitRepo
                  ? `Raiz local: ${gitStatus.repoRoot}${
                      gitStatus.isDirty
                        ? ` · ${gitStatus.dirtyFilesCount} alteração(ões) pendente(s)`
                        : " · Working tree limpo"
                    }`
                  : "Pasta do .uproject não está em um repositório Git."
              }
            >
              <ForgeTextField
                value={
                  gitStatus?.githubOwnerRepo ||
                  gitStatus?.remoteUrl ||
                  inspection?.gitRepoRoot ||
                  "Não conectado a um repositório Git"
                }
                readOnly
                actionLabel="Atualizar"
                actionDisabled={fetchingGit}
                onAction={onRefreshGit}
              />
            </ForgeFieldLabel>

            <div className="grid grid-cols-2 gap-[12px]">
              <ForgeFieldLabel label="Selecionar por">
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
                      ? `Branch padrão (${detectedDefault})`
                      : "Branch padrão (detectar do Git)"}
                  </option>
                  <option value="branch">Branch específica</option>
                  <option value="commit">Commit específico (SHA)</option>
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
                          {gitConfig.targetBranch.trim()} (não encontrada)
                        </option>
                      )}
                      {uniqueBranches.map(([cleanName, b]) => (
                        <option key={b.fullName} value={cleanName}>
                          {cleanName} {b.isCurrent ? "(atual)" : ""}
                        </option>
                      ))}
                    </>
                  )}
                </ForgeSelect>
              </ForgeFieldLabel>
            </div>

            {hasMissingExplicitBranch && (
              <ForgeCallout tone="yellow">
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <span>
                    A branch configurada (<strong>{gitConfig.targetBranch}</strong>) não
                    existe neste repositório.{" "}
                    {detectedDefault
                      ? `A branch padrão detectada é "${detectedDefault}".`
                      : "Selecione uma branch existente ou use a detecção automática."}
                  </span>
                  <ForgeButton
                    onClick={() => onSelectBranchOrMode("default_branch", "")}
                  >
                    {detectedDefault
                      ? `Usar branch padrão (${detectedDefault})`
                      : "Usar branch padrão"}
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
                    className="rounded-[5px] bg-[var(--window-background)] border border-[var(--divider)] px-[8px] py-[2px] text-[10px] text-[var(--label-secondary)] hover:text-[var(--profile-ink)] cursor-pointer"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-[10px]">
              <ForgeButton
                disabled={fetchingGit || !gitStatus?.isGitRepo}
                onClick={onFetchRemote}
              >
                {fetchingGit ? "Sincronizando remotas…" : "Atualizar branches"}
              </ForgeButton>
              <ForgeButton
                disabled={isRunning || !gitStatus?.isGitRepo}
                onClick={onSyncNow}
              >
                Sincronizar agora
              </ForgeButton>
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              Branch padrão: {detectedDefault || "não detectada"} ·{" "}
              {ghSummary
                ? `${ghSummary.openPrs.length} PR(s) abertos no GitHub`
                : "Inclui branches remotas e tags."}
            </p>
          </ForgeCard>

          {/* Right card: Checkout seguro / isolado */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Checkout isolado
            </h2>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              A build pode usar um worktree separado para que seu projeto e
              alterações locais não sejam descartados.
            </p>

            <ForgeFieldLabel label="Modo de checkout">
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
                  Git Worktree isolada (Recomendado)
                </option>
                <option value="direct_safe">
                  Checkout direto seguro no repositório
                </option>
              </ForgeSelect>
            </ForgeFieldLabel>

            {gitConfig.syncMode === "isolated_worktree" ? (
              <ForgeFieldLabel label="Diretório do worktree">
                <ForgeTextField
                  value={gitConfig.worktreePath}
                  onChange={(e) =>
                    onChangeProfile({
                      ...profile,
                      gitConfig: { ...gitConfig, worktreePath: e.target.value },
                    })
                  }
                  placeholder={defaultWorktreeRoot}
                  actionLabel="Procurar…"
                  onAction={onPickWorktreeDir}
                />
              </ForgeFieldLabel>
            ) : (
              <ForgeFieldLabel label="Se houver alterações locais (dirty tree)">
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
                  <option value="abort">Abortar por segurança</option>
                  <option value="auto_stash">Auto-Stash temporário e restaurar</option>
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
                label="Executar sincronização Git na pipeline"
              />
              <ForgeCheckbox
                checked={gitConfig.autoPull}
                onChange={(v) =>
                  onChangeProfile({
                    ...profile,
                    gitConfig: { ...gitConfig, autoPull: v },
                  })
                }
                label="Pull fast-forward antes da build"
              />
              <ForgeCheckbox
                checked={gitConfig.restoreBranchAfterBuild}
                onChange={(v) =>
                  onChangeProfile({
                    ...profile,
                    gitConfig: { ...gitConfig, restoreBranchAfterBuild: v },
                  })
                }
                label="Restaurar branch anterior após concluir"
              />
            </div>

            <div>
              <ForgeStatusBadge tone={hasGithubPat ? "green" : "neutral"}>
                {hasGithubPat
                  ? "Autenticação GitHub local configurada"
                  : "GitHub PAT opcional (repositórios públicos)"}
              </ForgeStatusBadge>
            </div>

            <div>
              <ForgeButton onClick={() => onNavigate("settings")}>
                Gerenciar conexão
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        {/* Commits table */}
        <div className="flex flex-col gap-[4px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            Commit de origem
          </h3>
          <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
            Selecione um commit ou use o mais recente da branch ao executar.
          </p>
        </div>

        <ForgeCard className="px-[16px] py-[6px]">
          <div className="grid grid-cols-[170px_110px_1fr_210px] gap-[12px] py-[10px] border-b border-[var(--divider)] text-[10px] leading-[13px] text-[var(--label-secondary)] uppercase">
            <span>SELEÇÃO</span>
            <span>COMMIT</span>
            <span>MENSAGEM</span>
            <span>AUTOR / DATA</span>
          </div>

          <div className="max-h-[250px] overflow-y-auto divide-y divide-[var(--divider)]">
            <div className="grid grid-cols-[170px_110px_1fr_210px] gap-[12px] items-center py-[12px] text-[12px]">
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
                label="Usar HEAD da branch"
              />
              <span className="font-mono-code text-[11px] text-[var(--profile-ink)]">
                {commits[0]?.shortHash || "HEAD"}
              </span>
              <span className="text-[var(--label-secondary)] truncate">
                Último commit disponível na branch {activeBranch}
              </span>
              <span className="text-[var(--label-secondary)]">Automático</span>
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
                  className="grid grid-cols-[170px_110px_1fr_210px] gap-[12px] items-center py-[12px] text-[12px] cursor-pointer hover:bg-[var(--fill-tertiary)] -mx-[8px] px-[8px] rounded-[6px] transition-colors"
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
                    label={isSelected ? "Fixar este commit" : ""}
                  />
                  <span className="font-mono-code text-[11px] text-[var(--label-primary)]">
                    {c.shortHash}
                  </span>
                  <span className="text-[var(--label-primary)] truncate">
                    {c.subject}
                  </span>
                  <span className="text-[var(--profile-ink)] truncate">
                    {c.authorName} · {formatDatePtBr(c.dateIso)}
                  </span>
                </div>
              );
            })}

            {commits.length === 0 && (
              <p className="py-[14px] text-[12px] text-[var(--label-secondary)]">
                Nenhum commit carregado para {activeBranch}.
              </p>
            )}
          </div>
        </ForgeCard>

        <ForgeCallout tone="accent">
          Selecionado: {activeBranch} @ {shortSha}. O SHA exato será registrado no
          histórico, mesmo que a branch avance.
        </ForgeCallout>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>Voltar</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("version")}>
          Continuar para versão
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
          ? `DefaultGame.ini atualizado: ProjectVersion=${versionStr}`
          : "Config/DefaultGame.ini não encontrado neste projeto."
      );
    } catch (e) {
      setIniSyncFeedback(String(e));
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   VERSIONAMENTO"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Nomeie sua entrega."
        subtitle="Versionamento claro mantém histórico, pacotes e uploads da Steam alinhados."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[18px]">
        <PipelineStepTabs activeStep={2} onNavigate={onNavigate} />

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-[12px] items-start">
          {/* Left card */}
          <ForgeCard className="flex flex-col gap-[14px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Versão do pacote
            </h2>

            <div className="grid grid-cols-3 gap-[12px]">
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

            <ForgeFieldLabel label="Canal / pré-lançamento">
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
                <option value="">Release (sem sufixo)</option>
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
              label="Número da próxima build"
              hint="O número é reservado ao executar e incrementado ao concluir."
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
                    ? "Incremento automático: ON"
                    : "Incremento automático: OFF"
                }
                onAction={() =>
                  patchVc({ autoIncrementBuild: !vc.autoIncrementBuild })
                }
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Formato do identificador">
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
              PRÓXIMA ENTREGA
            </span>
            <p className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              {versionStr}
            </p>
            <p className="font-mono-code text-[11px] leading-[15px] text-[var(--label-secondary)] break-all">
              {fullIdentifier}
            </p>

            <div className="flex flex-col gap-[8px] py-[4px]">
              <ForgeKeyValue label="Perfil" value={profile.name} />
              <ForgeKeyValue label="Origem" value={`${activeBranch} @ ${shortSha}`} />
              <ForgeKeyValue label="Responsável" value={authorName} />
              <ForgeKeyValue
                label="Data prevista"
                value={formatDateShortDay(new Date().toISOString())}
              />
              <ForgeKeyValue
                label="Build anterior"
                value={
                  latestBuild
                    ? `#${latestBuild.buildNumber} · ${latestBuild.version}`
                    : "Primeira build"
                }
              />
            </div>

            <ForgeCallout tone="accent">
              A versão do jogo e o BuildID da Steam são identificadores diferentes.
            </ForgeCallout>
          </ForgeCard>
        </div>

        {/* Notas desta build */}
        <ForgeCard className="flex flex-col gap-[12px]">
          <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            Notas e sincronização com o projeto
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px]">
            <ForgeFieldLabel label="Descrição enviada para a Steam (SteamPipe)">
              <ForgeTextField
                value={vc.steamDescTemplate}
                onChange={(e) => patchVc({ steamDescTemplate: e.target.value })}
                placeholder="v{version} (Build #{build}) | {branch}@{shortCommit}"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Notas desta build (opcional)">
              <ForgeTextField
                value={vc.releaseNotes || ""}
                onChange={(e) => patchVc({ releaseNotes: e.target.value })}
                placeholder="Ex: Release candidate 1 · Ajustes de streaming e localização."
              />
            </ForgeFieldLabel>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-[12px]">
            <ForgeCheckbox
              checked={vc.syncToDefaultGameIni}
              onChange={(v) => patchVc({ syncToDefaultGameIni: v })}
              label="Aplicar ProjectVersion ao DefaultGame.ini durante a build"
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
                Gravar no DefaultGame.ini agora
              </ForgeButton>
            </div>
          </div>
        </ForgeCard>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("source")}>Voltar</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("unreal")}>
          Configurar Unreal
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

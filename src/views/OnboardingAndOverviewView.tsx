import React from "react";
import type {
  BuildHistoryEntry,
  BuildProfile,
  DiskVolumeInfo,
  EngineInstallation,
  GitRepoStatus,
  GlobalSettings,
  IdeInstallation,
  PipelineActionMode,
  ProjectInspection,
} from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeFieldLabel,
  ForgeFooterBar,
  ForgeKeyValue,
  ForgePageHeader,
  ForgeStatusBadge,
  ForgeTextField,
  type ScreenId,
} from "../components/ForgeUI";
import {
  formatBytes,
  formatDurationSecs,
  formatRelativePtBr,
  formatVersionString,
  resolveEngineForProfile,
  resolveTargetBranchDisplay,
  resolveTargetCommitDisplay,
} from "../utils/format";

export const OnboardingView: React.FC<{
  profile: BuildProfile;
  settings: GlobalSettings;
  engines: EngineInstallation[];
  ides: IdeInstallation[];
  inspection: ProjectInspection | null;
  gitStatus: GitRepoStatus | null;
  busy: boolean;
  onChangeProfile: (p: BuildProfile) => void;
  onBrowseUproject: () => void;
  onRescanEnv: () => void;
  onImportProfile: () => void;
  onCompleteOnboarding: () => void;
}> = ({
  profile,
  engines,
  ides,
  inspection,
  gitStatus,
  busy,
  onChangeProfile,
  onBrowseUproject,
  onRescanEnv,
  onImportProfile,
  onCompleteOnboarding,
}) => {
  const activeEngine = resolveEngineForProfile(
    profile,
    engines,
    inspection?.engineAssociation || ""
  );
  const preferredIde =
    ides.find((i) => i.id === profile.preferredIdeId) ?? ides[0] ?? null;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   PRIMEIRO ACESSO"
        rightMeta="CONFIGURAÇÃO INICIAL"
        title="Seu próximo build começa aqui."
        subtitle="Configure seu ambiente uma vez. Troque de projeto sem recomeçar."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[18px]">
        <div className="flex items-center gap-[10px]">
          <ForgeStatusBadge tone="accent">01 &nbsp; Projeto</ForgeStatusBadge>
          <ForgeStatusBadge tone={activeEngine ? "green" : "neutral"}>
            02 &nbsp; Ambiente
          </ForgeStatusBadge>
          <ForgeStatusBadge tone={gitStatus?.isGitRepo ? "green" : "neutral"}>
            03 &nbsp; Integrações
          </ForgeStatusBadge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-[12px] items-start">
          <ForgeCard className="flex flex-col gap-[14px]">
            <div>
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Um perfil. Todas as configurações.
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] mt-[4px]">
                O perfil reúne origem, build e distribuição de um projeto.
              </p>
            </div>

            <ForgeFieldLabel label="Nome do perfil">
              <ForgeTextField
                value={profile.name}
                onChange={(e) =>
                  onChangeProfile({ ...profile, name: e.target.value })
                }
                placeholder="Ex: Orbit / Windows"
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label="Arquivo do projeto (.uproject)"
              hint="O projeto precisa estar disponível localmente."
            >
              <ForgeTextField
                value={profile.uprojectPath}
                onChange={(e) =>
                  onChangeProfile({ ...profile, uprojectPath: e.target.value })
                }
                placeholder="D:\Projects\MeuJogo\MeuJogo.uproject"
                actionLabel="Procurar…"
                onAction={onBrowseUproject}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label="Pasta da engine"
              hint={
                activeEngine
                  ? `Associação: UE ${
                      inspection?.engineAssociation || "—"
                    } · Versão local detectada: ${activeEngine.version}`
                  : "Clique em Detectar instalações ou adicione nas Configurações."
              }
            >
              <ForgeTextField
                value={activeEngine?.installDir || profile.engineIdOverride || ""}
                readOnly
                placeholder="Nenhuma Unreal Engine detectada"
                actionLabel={busy ? "Detectando…" : "Detectar instalações"}
                actionDisabled={busy}
                onAction={onRescanEnv}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Repositório GitHub (detectado pelo Git local)">
              <ForgeTextField
                value={
                  gitStatus?.githubOwnerRepo
                    ? `https://github.com/${gitStatus.githubOwnerRepo}`
                    : gitStatus?.remoteUrl || ""
                }
                readOnly
                placeholder="Será detectado automaticamente ao selecionar o .uproject"
              />
            </ForgeFieldLabel>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Seu computador, seu controle.
            </h2>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              O aplicativo executará as ferramentas instaladas na sua máquina.
            </p>

            <div className="flex flex-col gap-[10px] py-[4px]">
              <ForgeKeyValue
                label="Engine"
                value={activeEngine ? `UE ${activeEngine.version}` : "Não detectada"}
              />
              <ForgeKeyValue
                label="Projeto"
                value={inspection?.displayName || "Aguardando .uproject"}
              />
              <ForgeKeyValue
                label="SDK de plataforma"
                value="Windows SDK"
              />
              <ForgeKeyValue
                label="IDE preferida"
                value={preferredIde?.name || "Detecção automática"}
              />
            </div>

            <div>
              <ForgeStatusBadge tone={activeEngine ? "green" : "neutral"}>
                {activeEngine ? "Ambiente detectado localmente" : "Aguardando inspeção"}
              </ForgeStatusBadge>
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              Perfis, histórico e rascunhos persistem localmente. Credenciais ficam
              protegidas no cofre DPAPI do Windows e nunca acompanham o JSON.
            </p>

            <div className="pt-[2px]">
              <ForgeButton onClick={onImportProfile}>
                Importar perfil JSON
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        <ForgeCallout tone="accent">
          SDK Steam é opcional no primeiro acesso. Você pode configurar a distribuição depois.
        </ForgeCallout>
      </div>

      <ForgeFooterBar
        leftMeta={`${(profile.name || "NOVO PERFIL").toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton
          variant="primary"
          disabled={!profile.uprojectPath.trim()}
          onClick={onCompleteOnboarding}
        >
          Criar perfil e continuar
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const OverviewView: React.FC<{
  profile: BuildProfile;
  engines: EngineInstallation[];
  ides: IdeInstallation[];
  inspection: ProjectInspection | null;
  gitStatus: GitRepoStatus | null;
  history: BuildHistoryEntry[];
  diskInfo: DiskVolumeInfo | null;
  isRunning: boolean;
  onNavigate: (s: ScreenId) => void;
  onOpenUnrealEditor: () => void;
  onOpenIde: (ideId: string) => void;
  onRunPipelineMode: (mode: PipelineActionMode) => void;
  onSelectBuildDetails: (entry: BuildHistoryEntry) => void;
  onOpenReviewWithScope: (scope: "full" | "build" | "upload") => void;
}> = ({
  profile,
  engines,
  ides,
  inspection,
  gitStatus,
  history,
  diskInfo,
  isRunning,
  onNavigate,
  onOpenUnrealEditor,
  onOpenIde,
  onRunPipelineMode,
  onSelectBuildDetails,
  onOpenReviewWithScope,
}) => {
  const activeEngine = resolveEngineForProfile(
    profile,
    engines,
    inspection?.engineAssociation || ""
  );
  const preferredIde =
    ides.find((i) => i.id === profile.preferredIdeId) ?? ides[0] ?? null;

  const profileHistory = history.filter((h) => h.profileId === profile.id);
  const latestBuild = profileHistory[0] ?? null;
  const branch = resolveTargetBranchDisplay(profile, gitStatus);
  const shortSha = resolveTargetCommitDisplay(profile, gitStatus);
  const repoLabel =
    gitStatus?.githubOwnerRepo || inspection?.displayName || profile.name;
  const versionStr = formatVersionString(profile);

  const localBuildsCount = diskInfo?.items.length ?? 0;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   VISÃO GERAL"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Seu centro de entrega."
        subtitle="Um perfil configurado executa o pipeline completo sem abrir editores ou linhas de comando."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        {/* Active Project Hero Card */}
        <ForgeCard highlighted className="flex flex-col gap-[12px]">
          <div className="flex items-start justify-between gap-[12px]">
            <div className="flex flex-col gap-[4px] min-w-0">
              <span className="text-[10px] leading-[13px] text-[var(--profile-ink)] uppercase tracking-[0.04em]">
                PROJETO ATIVO
              </span>
              <h2 className="text-[17px] leading-[22px] font-semibold text-[var(--label-primary)] truncate">
                {profile.name}
              </h2>
            </div>
            <ForgeStatusBadge tone={isRunning ? "cyan" : inspection ? "green" : "yellow"}>
              {isRunning
                ? "Pipeline em execução"
                : inspection
                ? "Pronto para iniciar"
                : "Selecione um .uproject"}
            </ForgeStatusBadge>
          </div>

          <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
            {repoLabel} · {branch} @ {shortSha} &nbsp;·&nbsp; UE{" "}
            {activeEngine?.version || inspection?.engineAssociation || "—"} &nbsp;·&nbsp;{" "}
            {profile.unrealConfig.platform} {profile.unrealConfig.configuration} &nbsp;·&nbsp;{" "}
            {profile.steamConfig.appId
              ? `Steam App ${profile.steamConfig.appId}`
              : "Steam opcional"}
          </p>

          <div className="flex flex-wrap items-center gap-[8px] pt-[2px]">
            <ForgeButton
              disabled={!profile.uprojectPath || !activeEngine}
              onClick={onOpenUnrealEditor}
            >
              Abrir na Unreal
            </ForgeButton>

            {preferredIde ? (
              <ForgeButton
                disabled={!profile.uprojectPath}
                onClick={() => onOpenIde(preferredIde.id)}
              >
                Abrir no {preferredIde.name.replace("JetBrains ", "")}
              </ForgeButton>
            ) : (
              <ForgeButton onClick={() => onNavigate("settings")}>
                Configurar IDE
              </ForgeButton>
            )}

            <ForgeButton
              disabled={isRunning || !profile.uprojectPath || !inspection?.hasCppSource}
              onClick={() => onRunPipelineMode("compile_cpp")}
              title={
                inspection?.hasCppSource
                  ? "Compilar target C++ via Build.bat"
                  : "Projeto sem pasta Source/ C++"
              }
            >
              Compilar C++
            </ForgeButton>

            <ForgeButton
              disabled={isRunning || !profile.uprojectPath}
              onClick={() => onRunPipelineMode("generate_project_files")}
            >
              Gerar arquivos de projeto
            </ForgeButton>
          </div>
        </ForgeCard>

        {/* 3 Indicator Cards */}
        <div className="grid grid-cols-3 gap-[12px]">
          <ForgeCard className="flex flex-col gap-[8px]">
            <span className="text-[10px] leading-[13px] text-[var(--label-secondary)] uppercase">
              ÚLTIMA BUILD
            </span>
            <p className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              {latestBuild ? `#${latestBuild.buildNumber}` : `#${profile.versionConfig.buildNumber}`}
            </p>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate">
              {latestBuild
                ? `${latestBuild.version} · ${formatRelativePtBr(latestBuild.finishedAt)}`
                : `Próxima: ${versionStr} · sem histórico`}
            </p>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[8px]">
            <span className="text-[10px] leading-[13px] text-[var(--label-secondary)] uppercase">
              STATUS
            </span>
            <p
              className={`text-[22px] leading-[26px] font-bold ${
                latestBuild?.status === "failed"
                  ? "text-[var(--red)]"
                  : latestBuild?.status === "cancelled"
                  ? "text-[var(--yellow)]"
                  : "text-[var(--green)]"
              }`}
            >
              {latestBuild
                ? latestBuild.status === "success"
                  ? "Concluída"
                  : latestBuild.status === "failed"
                  ? "Falhou"
                  : "Cancelada"
                : "Configurado"}
            </p>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate">
              {latestBuild
                ? `${latestBuild.steamUploaded ? "Build e upload" : "Build local"} · ${
                    latestBuild.steamBranch || latestBuild.gitBranch
                  }`
                : `Pronto para v${versionStr}`}
            </p>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[8px]">
            <span className="text-[10px] leading-[13px] text-[var(--label-secondary)] uppercase">
              ARMAZENAMENTO
            </span>
            <p className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              {diskInfo ? formatBytes(diskInfo.trackedBuildsBytes) : "—"}
            </p>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate">
              {diskInfo
                ? `${localBuildsCount} ${
                    localBuildsCount === 1 ? "build local" : "builds locais"
                  } · ${formatBytes(diskInfo.freeBytes)} livres`
                : "Calculando espaço do volume…"}
            </p>
          </ForgeCard>
        </div>

        {/* 3 Independent Stages */}
        <div className="grid grid-cols-3 gap-[12px]">
          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[8px]">
              <span className="text-[11px] leading-[14px] font-semibold text-[var(--profile-ink)]">
                01 / ORIGEM
              </span>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                Atualize o repositório sem gerar uma build.
              </p>
            </div>
            <div>
              <ForgeButton
                disabled={isRunning || !gitStatus?.isGitRepo}
                onClick={() => onRunPipelineMode("git_only")}
              >
                Sincronizar GitHub
              </ForgeButton>
            </div>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[8px]">
              <span className="text-[11px] leading-[14px] font-semibold text-[var(--profile-ink)]">
                02 / BUILD
              </span>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                Use o commit selecionado, sem enviar à Steam.
              </p>
            </div>
            <div>
              <ForgeButton
                disabled={!profile.uprojectPath}
                onClick={() => onOpenReviewWithScope("build")}
              >
                Somente gerar build
              </ForgeButton>
            </div>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[8px]">
              <span className="text-[11px] leading-[14px] font-semibold text-[var(--profile-ink)]">
                03 / DISTRIBUIÇÃO
              </span>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                Envie um artefato existente, sem recompilar.
              </p>
            </div>
            <div>
              <ForgeButton
                onClick={() => onOpenReviewWithScope("upload")}
              >
                Somente enviar à Steam
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        {/* Recent Activity */}
        <div className="flex items-center justify-between pt-[4px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            Última atividade
          </h3>
          <button
            type="button"
            onClick={() => onNavigate("history")}
            className="text-[12px] leading-[15px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
          >
            Ver histórico completo →
          </button>
        </div>

        <ForgeCard className="flex items-center justify-between gap-[16px]">
          {latestBuild ? (
            <>
              <div className="flex flex-col gap-[4px] min-w-0">
                <div className="flex items-center gap-[8px]">
                  <span className="text-[13px] font-semibold text-[var(--label-primary)]">
                    #{latestBuild.buildNumber} · {latestBuild.version}
                  </span>
                  <ForgeStatusBadge
                    tone={
                      latestBuild.status === "success"
                        ? "green"
                        : latestBuild.status === "failed"
                        ? "red"
                        : "yellow"
                    }
                  >
                    {latestBuild.status === "success"
                      ? "Concluída"
                      : latestBuild.status === "failed"
                      ? "Falhou"
                      : "Cancelada"}
                  </ForgeStatusBadge>
                </div>
                <p className="text-[12px] text-[var(--label-secondary)] truncate">
                  {latestBuild.gitBranch} @ {latestBuild.gitCommit.slice(0, 7)} ·{" "}
                  {latestBuild.author} · {formatDurationSecs(latestBuild.durationSecs)} ·{" "}
                  {latestBuild.stagesExecuted.join(" → ")}
                </p>
              </div>
              <ForgeButton onClick={() => onSelectBuildDetails(latestBuild)}>
                Abrir detalhes
              </ForgeButton>
            </>
          ) : (
            <div className="flex items-center justify-between w-full">
              <p className="text-[12px] text-[var(--label-secondary)]">
                Nenhuma execução registrada para este perfil ainda.
              </p>
              <ForgeButton onClick={() => onNavigate("source")}>
                Configurar origem
              </ForgeButton>
            </div>
          )}
        </ForgeCard>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("source")}>
          Editar perfil
        </ForgeButton>
        <ForgeButton
          variant="primary"
          onClick={() =>
            isRunning ? onNavigate("run") : onOpenReviewWithScope("full")
          }
        >
          {isRunning ? "Ver execução em andamento" : "Executar pipeline…"}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

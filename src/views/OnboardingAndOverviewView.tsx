import React from "react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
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
  const { t } = useI18n();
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
        breadcrumb={t(
          "WORKSPACE   /   PRIMEIRO ACESSO",
          "WORKSPACE   /   FIRST RUN"
        )}
        rightMeta={t("CONFIGURAÇÃO INICIAL", "INITIAL SETUP")}
        title={t(
          "Seu próximo build começa aqui.",
          "Your next build starts here."
        )}
        subtitle={t(
          "Configure seu ambiente uma vez. Troque de projeto sem recomeçar.",
          "Configure your environment once. Switch projects without starting over."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        <div className="flex items-center gap-[10px]">
          <ForgeStatusBadge tone="accent">
            {t("01 \u00a0 Projeto", "01 \u00a0 Project")}
          </ForgeStatusBadge>
          <ForgeStatusBadge tone={activeEngine ? "green" : "neutral"}>
            {t("02 \u00a0 Ambiente", "02 \u00a0 Environment")}
          </ForgeStatusBadge>
          <ForgeStatusBadge tone={gitStatus?.isGitRepo ? "green" : "neutral"}>
            {t("03 \u00a0 Integrações", "03 \u00a0 Integrations")}
          </ForgeStatusBadge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px] gap-[16px] items-start">
          <ForgeCard className="flex flex-col gap-[14px]">
            <div>
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t(
                  "Um projeto. Configuração pronta pelo repositório.",
                  "One project. Repo-backed configuration."
                )}
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] mt-[4px]">
                {t(
                  "Selecione o arquivo .uproject para carregar automaticamente mapas e padrões de build.",
                  "Select your .uproject file to auto-load maps and repository build defaults."
                )}
              </p>
            </div>

            <ForgeFieldLabel label={t("Nome do projeto", "Project name")}>
              <ForgeTextField
                value={profile.name}
                onChange={(e) =>
                  onChangeProfile({ ...profile, name: e.target.value })
                }
                placeholder={t("Ex: MeuJogo / Windows", "e.g. MyGame / Windows")}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label={t("Arquivo do projeto (.uproject)", "Project file (.uproject)")}
              hint={t(
                "O projeto precisa estar disponível localmente.",
                "The project must be available locally on disk."
              )}
            >
              <ForgeTextField
                value={profile.uprojectPath}
                onChange={(e) =>
                  onChangeProfile({ ...profile, uprojectPath: e.target.value })
                }
                placeholder={t(
                  "D:\\Projects\\MeuJogo\\MeuJogo.uproject",
                  "D:\\Projects\\MyGame\\MyGame.uproject"
                )}
                actionLabel={t("Procurar…", "Browse…")}
                onAction={onBrowseUproject}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label={t("Pasta da engine", "Engine folder")}
              hint={
                activeEngine
                  ? t(
                      `Associação: UE ${
                        inspection?.engineAssociation || "—"
                      } · Versão local detectada: ${activeEngine.version}`,
                      `Association: UE ${
                        inspection?.engineAssociation || "—"
                      } · Detected local version: ${activeEngine.version}`
                    )
                  : t(
                      "Clique em Detectar instalações ou adicione nas Configurações.",
                      "Click Detect installations or add it in Settings."
                    )
              }
            >
              <ForgeTextField
                value={activeEngine?.installDir || profile.engineIdOverride || ""}
                readOnly
                placeholder={t(
                  "Nenhuma Unreal Engine detectada",
                  "No Unreal Engine detected"
                )}
                actionLabel={
                  busy
                    ? t("Detectando…", "Detecting…")
                    : t("Detectar instalações", "Detect installations")
                }
                actionDisabled={busy}
                onAction={onRescanEnv}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label={t(
                "Repositório GitHub (detectado pelo Git local)",
                "GitHub repository (detected from local Git)"
              )}
            >
              <ForgeTextField
                value={
                  gitStatus?.githubOwnerRepo
                    ? `https://github.com/${gitStatus.githubOwnerRepo}`
                    : gitStatus?.remoteUrl || ""
                }
                readOnly
                placeholder={t(
                  "Será detectado automaticamente ao selecionar o .uproject",
                  "Will be detected automatically after selecting .uproject"
                )}
              />
            </ForgeFieldLabel>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Seu computador, seu controle.", "Your machine, your control.")}
            </h2>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "O aplicativo executará as ferramentas instaladas na sua máquina.",
                "The app runs the tools already installed on your workstation."
              )}
            </p>

            <div className="flex flex-col gap-[10px] py-[4px]">
              <ForgeKeyValue
                label="Engine"
                value={
                  activeEngine
                    ? `UE ${activeEngine.version}`
                    : t("Não detectada", "Not detected")
                }
              />
              <ForgeKeyValue
                label={t("Projeto", "Project")}
                value={
                  inspection?.displayName ||
                  t("Aguardando .uproject", "Waiting for .uproject")
                }
              />
              <ForgeKeyValue
                label={t("SDK de plataforma", "Platform SDK")}
                value="Windows SDK"
              />
              <ForgeKeyValue
                label={t("IDE preferida", "Preferred IDE")}
                value={preferredIde?.name || t("Detecção automática", "Auto detect")}
              />
            </div>

            <div>
              <ForgeStatusBadge tone={activeEngine ? "green" : "neutral"}>
                {activeEngine
                  ? t("Ambiente detectado localmente", "Environment detected locally")
                  : t("Aguardando inspeção", "Waiting for inspection")}
              </ForgeStatusBadge>
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "Perfis, histórico e rascunhos persistem localmente. Credenciais ficam protegidas no cofre DPAPI do Windows e nunca acompanham o JSON.",
                "Profiles, history, and drafts are saved locally. Credentials stay encrypted in Windows DPAPI and are never included in JSON exports."
              )}
            </p>

            <div className="pt-[2px]">
              <ForgeButton onClick={onImportProfile}>
                {t("Importar perfil JSON", "Import JSON profile")}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        <ForgeCallout tone="accent">
          {t(
            "SDK Steam é opcional no primeiro acesso. Você pode configurar a distribuição depois.",
            "Steam SDK is optional during initial setup. You can configure Steam distribution later."
          )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${(
          profile.name || t("NOVO PERFIL", "NEW PROFILE")
        ).toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton
          variant="primary"
          disabled={!profile.uprojectPath.trim()}
          onClick={onCompleteOnboarding}
        >
          {t("Criar perfil e continuar", "Create profile and continue")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const OverviewView: React.FC<{
  profile: BuildProfile;
  authorDisplayName?: string;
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
  authorDisplayName,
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
  const { t, lang } = useI18n();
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
        breadcrumb={t(
          "WORKSPACE   /   VISÃO GERAL",
          "WORKSPACE   /   OVERVIEW"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={
          authorDisplayName?.trim()
            ? t(
                `Olá, ${authorDisplayName.trim()}. Seu centro de entrega.`,
                `Hi, ${authorDisplayName.trim()}. Your release hub.`
              )
            : t("Seu centro de entrega.", "Your release hub.")
        }
        subtitle={t(
          "Um perfil configurado executa o pipeline completo sem abrir editores ou linhas de comando.",
          "A configured profile runs the full pipeline without opening editors or command prompts."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        {/* Active Project Hero Card */}
        <ForgeCard highlighted className="flex flex-col gap-[14px]">
          <div className="flex items-start justify-between gap-[12px] flex-wrap">
            <div className="flex flex-col gap-[4px] min-w-0">
              <div className="flex items-center gap-[8px] flex-wrap">
                <span className="text-[11px] leading-[14px] font-semibold text-[var(--profile-ink)] uppercase tracking-[0.04em]">
                  {t("PROJETO ATIVO", "ACTIVE PROJECT")}
                </span>
                {profile.signedBy && (
                  <ForgeStatusBadge tone="neutral">
                    {t(
                      `Assinado por ${profile.signedBy}`,
                      `Signed by ${profile.signedBy}`
                    )}
                  </ForgeStatusBadge>
                )}
              </div>
              <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] truncate">
                {profile.name}
              </h2>
            </div>
            <ForgeStatusBadge tone={isRunning ? "cyan" : inspection ? "green" : "yellow"}>
              {isRunning
                ? t("Pipeline em execução", "Pipeline running")
                : inspection
                ? t("Pronto para iniciar", "Ready to run")
                : t("Selecione um .uproject", "Select a .uproject")}
            </ForgeStatusBadge>
          </div>

          <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] break-words [overflow-wrap:anywhere]">
            {repoLabel} · {branch} @ {shortSha} &nbsp;·&nbsp; UE{" "}
            {activeEngine?.version || inspection?.engineAssociation || "—"} &nbsp;·&nbsp;{" "}
            {profile.unrealConfig.platform} {profile.unrealConfig.configuration} &nbsp;·&nbsp;{" "}
            {profile.steamConfig.appId
              ? `Steam App ${profile.steamConfig.appId}`
              : t("Steam opcional", "Steam optional")}
          </p>

          <div className="flex flex-wrap items-center gap-[8px] pt-[2px]">
            <ForgeButton
              disabled={!profile.uprojectPath || !activeEngine}
              onClick={onOpenUnrealEditor}
            >
              {t("Abrir na Unreal", "Open in Unreal")}
            </ForgeButton>

            {preferredIde ? (
              <ForgeButton
                disabled={!profile.uprojectPath}
                onClick={() => onOpenIde(preferredIde.id)}
              >
                {t("Abrir no", "Open in")}{" "}
                {preferredIde.name.replace("JetBrains ", "")}
              </ForgeButton>
            ) : (
              <ForgeButton onClick={() => onNavigate("settings")}>
                {t("Configurar IDE", "Configure IDE")}
              </ForgeButton>
            )}

            <ForgeButton
              disabled={isRunning || !profile.uprojectPath || !inspection?.hasCppSource}
              onClick={() => onRunPipelineMode("compile_cpp")}
              title={
                inspection?.hasCppSource
                  ? t("Compilar target C++ via Build.bat", "Compile C++ target via Build.bat")
                  : t("Projeto sem pasta Source/ C++", "Project has no C++ Source/ folder")
              }
            >
              {t("Compilar C++", "Compile C++")}
            </ForgeButton>

            <ForgeButton
              disabled={isRunning || !profile.uprojectPath}
              onClick={() => onRunPipelineMode("generate_project_files")}
            >
              {t("Gerar arquivos de projeto", "Generate project files")}
            </ForgeButton>
          </div>
        </ForgeCard>

        {/* 3 Indicator Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-[16px]">
          <ForgeCard className="flex flex-col gap-[8px]">
            <span className="text-[11px] leading-[14px] font-semibold text-[var(--label-secondary)] uppercase tracking-[0.03em]">
              {t("ÚLTIMA BUILD", "LATEST BUILD")}
            </span>
            <p className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              {latestBuild ? `#${latestBuild.buildNumber}` : `#${profile.versionConfig.buildNumber}`}
            </p>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate">
              {latestBuild
                ? `${latestBuild.version} · ${formatRelativePtBr(latestBuild.finishedAt, lang)}`
                : t(
                    `Próxima: ${versionStr} · sem histórico`,
                    `Next: ${versionStr} · no history`
                  )}
            </p>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[8px]">
            <span className="text-[11px] leading-[14px] font-semibold text-[var(--label-secondary)] uppercase tracking-[0.03em]">
              {t("STATUS", "STATUS")}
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
                  ? t("Concluída", "Completed")
                  : latestBuild.status === "failed"
                  ? t("Falhou", "Failed")
                  : t("Cancelada", "Cancelled")
                : t("Configurado", "Configured")}
            </p>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate">
              {latestBuild
                ? `${
                    latestBuild.steamUploaded
                      ? t("Build e upload", "Build & upload")
                      : t("Build local", "Local build")
                  } · ${latestBuild.steamBranch || latestBuild.gitBranch}`
                : t(`Pronto para v${versionStr}`, `Ready for v${versionStr}`)}
            </p>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[8px]">
            <span className="text-[11px] leading-[14px] font-semibold text-[var(--label-secondary)] uppercase tracking-[0.03em]">
              {t("ARMAZENAMENTO", "STORAGE")}
            </span>
            <p className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              {diskInfo ? formatBytes(diskInfo.trackedBuildsBytes, lang) : "—"}
            </p>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate">
              {diskInfo
                ? t(
                    `${localBuildsCount} ${
                      localBuildsCount === 1 ? "build local" : "builds locais"
                    } · ${formatBytes(diskInfo.freeBytes, lang)} livres`,
                    `${localBuildsCount} local ${
                      localBuildsCount === 1 ? "build" : "builds"
                    } · ${formatBytes(diskInfo.freeBytes, lang)} free`
                  )
                : t("Calculando espaço do volume…", "Calculating drive space…")}
            </p>
          </ForgeCard>
        </div>

        {/* 3 Independent Stages */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-[16px]">
          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[8px]">
              <span className="text-[11px] leading-[14px] font-semibold text-[var(--profile-ink)]">
                {t("01 / ORIGEM", "01 / SOURCE")}
              </span>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                {t(
                  "Atualize o repositório sem gerar uma build.",
                  "Update the repository without compiling a build."
                )}
              </p>
            </div>
            <div>
              <ForgeButton
                disabled={isRunning || !gitStatus?.isGitRepo}
                onClick={() => onRunPipelineMode("git_only")}
              >
                {t("Sincronizar GitHub", "Sync GitHub")}
              </ForgeButton>
            </div>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[8px]">
              <span className="text-[11px] leading-[14px] font-semibold text-[var(--profile-ink)]">
                02 / BUILD
              </span>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                {t(
                  "Use o commit selecionado, sem enviar à Steam.",
                  "Build the selected commit without uploading to Steam."
                )}
              </p>
            </div>
            <div>
              <ForgeButton
                disabled={!profile.uprojectPath}
                onClick={() => onOpenReviewWithScope("build")}
              >
                {t("Somente gerar build", "Build only")}
              </ForgeButton>
            </div>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[8px]">
              <span className="text-[11px] leading-[14px] font-semibold text-[var(--profile-ink)]">
                {t("03 / DISTRIBUIÇÃO", "03 / DISTRIBUTION")}
              </span>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                {t(
                  "Envie um artefato existente, sem recompilar.",
                  "Upload an existing build artifact without recompiling."
                )}
              </p>
            </div>
            <div>
              <ForgeButton
                onClick={() => onOpenReviewWithScope("upload")}
              >
                {t("Somente enviar à Steam", "Upload to Steam only")}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        {/* Recent Activity */}
        <div className="flex items-center justify-between pt-[4px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            {t("Última atividade", "Recent activity")}
          </h3>
          <button
            type="button"
            onClick={() => onNavigate("history")}
            className="text-[12px] leading-[15px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
          >
            {t("Ver histórico completo →", "View full history →")}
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
                      ? t("Concluída", "Completed")
                      : latestBuild.status === "failed"
                      ? t("Falhou", "Failed")
                      : t("Cancelada", "Cancelled")}
                  </ForgeStatusBadge>
                </div>
                <p className="text-[12px] text-[var(--label-secondary)] truncate">
                  {latestBuild.gitBranch} @ {latestBuild.gitCommit.slice(0, 7)} ·{" "}
                  {latestBuild.author} · {formatDurationSecs(latestBuild.durationSecs)} ·{" "}
                  {latestBuild.stagesExecuted.join(" → ")}
                </p>
              </div>
              <ForgeButton onClick={() => onSelectBuildDetails(latestBuild)}>
                {t("Abrir detalhes", "Open details")}
              </ForgeButton>
            </>
          ) : (
            <div className="flex items-center justify-between w-full">
              <p className="text-[12px] text-[var(--label-secondary)]">
                {t(
                  "Nenhuma execução registrada para este perfil ainda.",
                  "No runs recorded for this profile yet."
                )}
              </p>
              <ForgeButton onClick={() => onNavigate("source")}>
                {t("Configurar origem", "Configure source")}
              </ForgeButton>
            </div>
          )}
        </ForgeCard>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("source")}>
          {t("Editar perfil", "Edit profile")}
        </ForgeButton>
        <ForgeButton
          variant="primary"
          onClick={() =>
            isRunning ? onNavigate("run") : onOpenReviewWithScope("full")
          }
        >
          {isRunning
            ? t("Ver execução em andamento", "View running pipeline")
            : t("Executar pipeline…", "Run pipeline…")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

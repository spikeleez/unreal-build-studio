import React, { useMemo, useRef, useState } from "react";
import type {
  BuildHistoryEntry,
  BuildProfile,
  DiskVolumeInfo,
  EngineInstallation,
  GitRepoStatus,
  LogLineEvent,
  PipelineProgressEvent,
  ProjectInspection,
  SteamSdkInfo,
} from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeCheckbox,
  ForgeFooterBar,
  ForgeKeyValue,
  ForgeModal,
  ForgePageHeader,
  ForgeSearchField,
  ForgeSelect,
  ForgeStatusBadge,
  type ScreenId,
} from "../components/ForgeUI";
import {
  formatBytes,
  formatDatePtBr,
  formatDurationSecs,
  formatVersionString,
  resolveEngineForProfile,
  resolveTargetBranchDisplay,
  resolveTargetCommitDisplay,
} from "../utils/format";

export type ReviewScope = "full" | "build" | "upload";

export const ReviewView: React.FC<{
  scope: ReviewScope;
  onChangeScope: (s: ReviewScope) => void;
  profile: BuildProfile;
  engines: EngineInstallation[];
  inspection: ProjectInspection | null;
  gitStatus: GitRepoStatus | null;
  sdkInfo: SteamSdkInfo | null;
  diskInfo: DiskVolumeInfo | null;
  previewOutDir: string;
  existingUploadDir: string | null;
  history: BuildHistoryEntry[];
  onPickExistingUploadDir: () => void;
  onStartExecution: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  scope,
  onChangeScope,
  profile,
  engines,
  inspection,
  gitStatus,
  sdkInfo,
  diskInfo,
  previewOutDir,
  existingUploadDir,
  history,
  onPickExistingUploadDir,
  onStartExecution,
  onNavigate,
}) => {
  const [confirmUpload, setConfirmUpload] = useState(true);
  const activeEngine = resolveEngineForProfile(
    profile,
    engines,
    inspection?.engineAssociation || ""
  );
  const branch = resolveTargetBranchDisplay(profile, gitStatus);
  const shortSha = resolveTargetCommitDisplay(profile, gitStatus);
  const versionStr = formatVersionString(profile);
  const enabledDepots = profile.steamConfig.depots.filter((d) => d.enabled);

  const fallbackHistoryArtifact = history.find(
    (h) => h.profileId === profile.id && h.outputPath && h.outputSizeBytes > 0
  );
  const effectiveUploadPath =
    existingUploadDir || fallbackHistoryArtifact?.outputPath || previewOutDir;

  const hasUproject = Boolean(profile.uprojectPath.trim() && inspection);
  const hasEngine = Boolean(activeEngine);
  const hasSteamReady =
    scope === "build" ||
    !profile.steamConfig.enabledInPipeline ||
    (Boolean(sdkInfo?.valid) &&
      Boolean(profile.steamConfig.appId.trim()) &&
      enabledDepots.length > 0);
  const hasSpace = !diskInfo || diskInfo.freeBytes > 5 * 1024 ** 3;
  const canStart =
    (scope === "upload" ? Boolean(effectiveUploadPath) && confirmUpload : hasUproject && hasEngine) &&
    hasSteamReady;

  const heroTitle =
    scope === "build"
      ? "Gere a build. Pare por aqui."
      : scope === "upload"
      ? "Suba o artefato pronto para a Steam."
      : "Uma última conferência.";
  const heroSubtitle =
    scope === "build"
      ? "Esta execução não acessa o SDK Steam e não altera nenhuma branch de distribuição."
      : scope === "upload"
      ? "Envia a pasta selecionada sem recompilar a Unreal Engine."
      : "Revise o escopo antes de reservar a versão e iniciar a execução.";

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={
          scope === "build"
            ? "WORKSPACE   /   REVISÃO SOMENTE BUILD"
            : scope === "upload"
            ? "WORKSPACE   /   REVISÃO SOMENTE UPLOAD"
            : "WORKSPACE   /   REVISÃO DA PIPELINE"
        }
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title={heroTitle}
        subtitle={heroSubtitle}
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        {/* Scope Switcher Cards (09 / 22 / 23) */}
        <div className="grid grid-cols-3 gap-[12px]">
          <button
            type="button"
            onClick={() => onChangeScope("full")}
            className={`text-left rounded-[12px] border px-[20px] py-[16px] cursor-pointer transition-all flex flex-col gap-[6px] ${
              scope === "full"
                ? "bg-[var(--profile-tint)] border-[var(--profile-accent)]/50"
                : "bg-[var(--fill-primary)] border-[var(--divider)] hover:bg-[var(--fill-hover)]"
            }`}
          >
            <span className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {scope === "full" ? "◉" : "○"} &nbsp;Pipeline completa
            </span>
            <span className="text-[12px] text-[var(--label-secondary)]">
              Sincronizar → Build → ZIP → Steam
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeScope("build")}
            className={`text-left rounded-[12px] border px-[20px] py-[16px] cursor-pointer transition-all flex flex-col gap-[6px] ${
              scope === "build"
                ? "bg-[var(--profile-tint)] border-[var(--profile-accent)]/50"
                : "bg-[var(--fill-primary)] border-[var(--divider)] hover:bg-[var(--fill-hover)]"
            }`}
          >
            <span className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {scope === "build" ? "◉" : "○"} &nbsp;Somente build
            </span>
            <span className="text-[12px] text-[var(--label-secondary)]">
              Sincronizar → Build → ZIP
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeScope("upload")}
            className={`text-left rounded-[12px] border px-[20px] py-[16px] cursor-pointer transition-all flex flex-col gap-[6px] ${
              scope === "upload"
                ? "bg-[var(--profile-tint)] border-[var(--profile-accent)]/50"
                : "bg-[var(--fill-primary)] border-[var(--divider)] hover:bg-[var(--fill-hover)]"
            }`}
          >
            <span className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {scope === "upload" ? "◉" : "○"} &nbsp;Somente upload
            </span>
            <span className="text-[12px] text-[var(--label-secondary)]">
              Artefato existente → Steam
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          {/* Card Left */}
          {scope === "upload" ? (
            <ForgeCard className="flex flex-col gap-[12px]">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Origem dos arquivos
              </h2>
              <ForgeKeyValue
                label="Build selecionada"
                value={
                  fallbackHistoryArtifact
                    ? `#${fallbackHistoryArtifact.buildNumber} · ${fallbackHistoryArtifact.version}`
                    : `#${profile.versionConfig.buildNumber} · ${versionStr}`
                }
              />
              <ForgeKeyValue
                label="Origem registrada"
                value={`${branch} @ ${shortSha}`}
              />
              <ForgeKeyValue
                label="Pasta do artefato"
                value={effectiveUploadPath || "Nenhuma selecionada"}
              />
              <ForgeKeyValue label="Pacote" value="Pasta original (sem recompilar)" />
              <div className="pt-[2px]">
                <ForgeButton onClick={onPickExistingUploadDir}>
                  Escolher outra pasta no disco…
                </ForgeButton>
              </div>
            </ForgeCard>
          ) : (
            <ForgeCard className="flex flex-col gap-[12px]">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                01 / Origem e build
              </h2>
              <ForgeKeyValue label="Perfil" value={profile.name} />
              <ForgeKeyValue label="Referência" value={`${branch} @ ${shortSha}`} />
              <ForgeKeyValue
                label="Versão ao iniciar"
                value={`${versionStr} · #${profile.versionConfig.buildNumber}`}
              />
              <ForgeKeyValue
                label="Engine / configuração"
                value={`UE ${activeEngine?.version || "—"} · ${
                  profile.unrealConfig.configuration
                }`}
              />
              <ForgeKeyValue
                label="Destino / mapas"
                value={`${profile.unrealConfig.platform} · ${
                  profile.unrealConfig.selectedMaps.length || "INI padrão"
                }`}
              />
              <ForgeKeyValue
                label="Empacotamento"
                value={[
                  profile.unrealConfig.pak && "Pak",
                  profile.unrealConfig.iostore && "Io Store",
                  profile.unrealConfig.compressed && "Comprimido",
                ]
                  .filter(Boolean)
                  .join(" + ")}
              />
              <div className="pt-[2px]">
                <ForgeButton onClick={() => onNavigate("unreal")}>
                  Editar configuração da build
                </ForgeButton>
              </div>
            </ForgeCard>
          )}

          {/* Card Right */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {scope === "build"
                ? "02 / Saída local e ZIP"
                : scope === "upload"
                ? "Distribuição na Steam"
                : "02 / Saída e distribuição"}
            </h2>
            {scope !== "upload" && (
              <>
                <ForgeKeyValue label="Pasta de destino" value={previewOutDir || "—"} />
                <ForgeKeyValue
                  label="ZIP adicional"
                  value={
                    profile.outputConfig.createZip
                      ? "Sim · Preservar pasta"
                      : "Desativado"
                  }
                />
                <ForgeKeyValue
                  label="Espaço livre"
                  value={diskInfo ? formatBytes(diskInfo.freeBytes) : "—"}
                />
              </>
            )}

            {scope === "build" ? (
              <ForgeKeyValue label="Envio Steam" value="Desativado neste modo" />
            ) : (
              <>
                <ForgeKeyValue
                  label="Steam AppID"
                  value={profile.steamConfig.appId || "Não configurado"}
                />
                <ForgeKeyValue
                  label="Depots"
                  value={enabledDepots.map((d) => d.depotId || d.label).join(", ") || "—"}
                />
                <ForgeKeyValue
                  label="Ativar na branch beta"
                  value={
                    profile.steamConfig.previewOnly
                      ? "Preview dry-run (não envia)"
                      : profile.steamConfig.setLiveBranch || "Não ativar branch"
                  }
                />
              </>
            )}

            <div className="pt-[2px]">
              <ForgeButton
                onClick={() => onNavigate(scope === "build" ? "output" : "steam")}
              >
                {scope === "build" ? "Editar saída / ZIP" : "Editar destino Steam"}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        {/* Pre-flight checks */}
        <ForgeCard className="flex flex-col gap-[12px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            {scope === "upload"
              ? "Somente distribuição"
              : "Verificações antes de executar"}
          </h3>

          <div className="flex flex-wrap items-center gap-[8px]">
            {scope !== "upload" && (
              <>
                <ForgeStatusBadge tone={hasUproject ? "green" : "red"}>
                  {hasUproject ? "✓ Projeto .uproject válido" : "✕ Projeto ausente"}
                </ForgeStatusBadge>
                <ForgeStatusBadge tone={hasEngine ? "green" : "red"}>
                  {hasEngine
                    ? `✓ UE ${activeEngine?.version} compatível`
                    : "✕ Unreal Engine não encontrada"}
                </ForgeStatusBadge>
                <ForgeStatusBadge tone={gitStatus?.isGitRepo ? "green" : "yellow"}>
                  {gitStatus?.isGitRepo
                    ? "✓ Repositório Git acessível"
                    : "! Sem repositório Git (build local)"}
                </ForgeStatusBadge>
                <ForgeStatusBadge tone={hasSpace ? "green" : "yellow"}>
                  {hasSpace ? "✓ Espaço disponível" : "! Pouco espaço livre"}
                </ForgeStatusBadge>
              </>
            )}

            {scope !== "build" && profile.steamConfig.enabledInPipeline && (
              <ForgeStatusBadge tone={hasSteamReady ? "green" : "red"}>
                {hasSteamReady
                  ? "✓ Steam SDK e Depots prontos"
                  : "✕ Configure SDK Steam, AppID e Depots"}
              </ForgeStatusBadge>
            )}
          </div>

          {scope === "upload" && (
            <ForgeCheckbox
              checked={confirmUpload}
              onChange={setConfirmUpload}
              label={`Confirmo o envio e eventual ativação na branch "${
                profile.steamConfig.setLiveBranch || "sem branch"
              }".`}
            />
          )}
        </ForgeCard>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("steam")}>Voltar</ForgeButton>
        <ForgeButton
          variant="primary"
          disabled={!canStart}
          onClick={onStartExecution}
        >
          {scope === "build"
            ? "Iniciar build local"
            : scope === "upload"
            ? "Iniciar upload na Steam"
            : "Iniciar pipeline completo"}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const CancelConfirmModal: React.FC<{
  open: boolean;
  onClose: () => void;
  buildNumber: number;
  onConfirmCancel: () => void;
}> = ({ open, onClose, buildNumber, onConfirmCancel }) => (
  <ForgeModal open={open} onClose={onClose} maxWidth="max-w-[500px]">
    <span className="text-[10px] leading-[13px] text-[var(--yellow)] uppercase">
      EXECUÇÃO #{buildNumber}
    </span>
    <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
      Cancelar esta execução?
    </h2>
    <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
      A árvore de processos ativos (RunUAT / SteamCMD) será encerrada com
      segurança pelo Windows Job Object e os arquivos já gerados permanecem preservados.
    </p>
    <ForgeCard className="flex flex-col gap-[10px]">
      <ForgeKeyValue label={`Versão #${buildNumber}`} value="Não será incrementada" />
      <ForgeKeyValue label="Pasta e ZIP" value="Preservados no disco" />
      <ForgeKeyValue label="Envio incompleto" value="Não ativa a branch beta" />
    </ForgeCard>
    <div className="flex items-center justify-end gap-[10px] pt-[4px]">
      <ForgeButton onClick={onClose}>Continuar execução</ForgeButton>
      <ForgeButton variant="danger" onClick={onConfirmCancel}>
        Cancelar pipeline
      </ForgeButton>
    </div>
  </ForgeModal>
);

export const ExecutionLogsView: React.FC<{
  profile: BuildProfile;
  scope: ReviewScope;
  progress: PipelineProgressEvent | null;
  logs: LogLineEvent[];
  elapsedSecs: number;
  autoScroll: boolean;
  hasSteamGuardPrompt: boolean;
  onToggleAutoScroll: (v: boolean) => void;
  onExportLogs: () => void;
  onRequestCancel: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  scope,
  progress,
  logs,
  elapsedSecs,
  autoScroll,
  hasSteamGuardPrompt,
  onToggleAutoScroll,
  onExportLogs,
  onRequestCancel,
  onNavigate,
}) => {
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (levelFilter !== "all" && l.level !== levelFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          l.text.toLowerCase().includes(q) ||
          l.stage.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [logs, levelFilter, search]);

  const warnCount = logs.filter((l) => l.level === "warn").length;
  const isRunning = Boolean(progress?.running);
  const percent = progress?.percent ?? (isRunning ? 10 : 100);
  const versionStr = formatVersionString(profile);

  const stageNames =
    scope === "build"
      ? ["Checkout", "Compile", "Cook", "Package", "ZIP"]
      : scope === "upload"
      ? ["Validar artefato", "SteamCMD", "Upload SteamPipe"]
      : ["Checkout", "Compile", "Cook", "Package", "ZIP", "SteamPipe"];

  const logLevelColor = (lvl: string) => {
    switch (lvl) {
      case "error":
        return "text-[var(--red)]";
      case "warn":
        return "text-[var(--yellow)]";
      case "success":
        return "text-[var(--green)]";
      case "stage":
      case "cmd":
        return "text-[var(--profile-ink)]";
      default:
        return "text-[var(--label-primary)]";
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={
          scope === "build"
            ? "WORKSPACE   /   EXECUÇÃO SOMENTE BUILD"
            : "WORKSPACE   /   EXECUÇÃO E LOGS"
        }
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Sua entrega, em movimento."
        subtitle="Logs contínuos do Git, Unreal Automation Tool e SteamPipe em tempo real."
      />

      <div className="flex-1 min-h-0 overflow-hidden px-[40px] pb-[20px] flex flex-col gap-[14px]">
        {hasSteamGuardPrompt && (
          <ForgeCallout tone="yellow" className="flex items-center justify-between">
            <span>
              O SteamCMD está aguardando autenticação Steam Guard para prosseguir com o upload.
            </span>
            <ForgeButton size="sm" variant="primary" onClick={() => onNavigate("steam_guard")}>
              Inserir código Steam Guard →
            </ForgeButton>
          </ForgeCallout>
        )}

        {/* Progresso Card */}
        <ForgeCard className="flex flex-col gap-[10px] shrink-0">
          <div className="flex items-start justify-between gap-[12px]">
            <div className="flex flex-col gap-[4px]">
              <h2 className="text-[17px] leading-[22px] text-[var(--label-primary)]">
                {profile.name} &nbsp;/&nbsp; {versionStr} &nbsp;/&nbsp; #
                {profile.versionConfig.buildNumber}
              </h2>
              <p className="text-[12px] text-[var(--label-secondary)]">
                {progress?.message || "Aguardando atualização do processo…"}
              </p>
            </div>
            <ForgeStatusBadge
              tone={
                isRunning
                  ? "cyan"
                  : progress?.status === "success"
                  ? "green"
                  : progress?.status === "failed"
                  ? "red"
                  : "yellow"
              }
            >
              {isRunning
                ? "EM EXECUÇÃO"
                : progress?.status === "success"
                ? "CONCLUÍDA"
                : progress?.status === "failed"
                ? "FALHOU"
                : "FINALIZADA"}
            </ForgeStatusBadge>
          </div>

          <div className="h-[6px] w-full rounded-[3px] bg-[var(--divider)] overflow-hidden">
            <div
              className="h-full rounded-[3px] bg-[var(--profile-accent)] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(4, percent))}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-[8px] text-[11px] font-semibold">
            {stageNames.map((st, idx) => {
              const stepPct = ((idx + 1) / stageNames.length) * 100;
              const done = !isRunning ? progress?.status === "success" : percent >= stepPct;
              const active = isRunning && !done && percent >= (idx / stageNames.length) * 100;
              return (
                <span
                  key={st}
                  className={
                    active
                      ? "text-[var(--profile-ink)]"
                      : done
                      ? "text-[var(--green)]"
                      : "text-[var(--label-secondary)]"
                  }
                >
                  {done ? "✓" : active ? "●" : "○"} {st}
                </span>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-[12px]">
            <ForgeKeyValue
              label="Tempo decorrido"
              value={formatDurationSecs(elapsedSecs)}
            />
            <ForgeKeyValue
              label="Etapa atual"
              value={`${progress?.stage || "Preparando"} (${percent}%)`}
            />
          </div>
        </ForgeCard>

        {/* Live Console */}
        <div className="flex-1 min-h-0 rounded-[12px] border border-[var(--divider)] bg-[var(--surface-code)] px-[18px] py-[14px] flex flex-col gap-[10px]">
          <div className="flex flex-wrap items-center justify-between gap-[10px] shrink-0">
            <span className="text-[11px] font-semibold text-[var(--profile-ink)] uppercase tracking-[0.04em]">
              LOG AO VIVO ({filteredLogs.length})
            </span>

            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeSelect
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value)}
                className="!h-[28px] !text-[11px] !w-[140px]"
              >
                <option value="all">Todos os níveis</option>
                <option value="error">Somente erros</option>
                <option value="warn">Somente avisos ({warnCount})</option>
                <option value="stage">Somente etapas</option>
                <option value="cmd">Comandos</option>
              </ForgeSelect>

              <ForgeSearchField
                value={search}
                onChange={setSearch}
                placeholder="Filtrar logs…"
                className="!h-[28px] !w-[180px]"
              />

              <ForgeButton
                size="sm"
                onClick={() => onToggleAutoScroll(!autoScroll)}
              >
                Rolagem: {autoScroll ? "Ligada" : "Desligada"}
              </ForgeButton>

              <ForgeButton size="sm" onClick={onExportLogs}>
                Exportar .txt
              </ForgeButton>
            </div>
          </div>

          <div
            ref={scrollRef}
            className="flex-1 min-h-0 overflow-y-auto font-mono-code text-[11px] leading-[16px] flex flex-col gap-[2px] pr-[4px]"
          >
            {filteredLogs.map((l, idx) => (
              <div key={idx} className="flex items-start gap-[12px]">
                <span className="text-[var(--label-secondary)] shrink-0 whitespace-nowrap">
                  {l.timestamp} &nbsp;{l.stage.toUpperCase().padEnd(6, " ")}
                </span>
                <span className={`break-all whitespace-pre-wrap ${logLevelColor(l.level)}`}>
                  {l.text}
                </span>
              </div>
            ))}
            {filteredLogs.length === 0 && (
              <p className="text-[var(--label-secondary)] py-[12px]">
                Nenhum evento de log correspondente ao filtro atual.
              </p>
            )}
          </div>
        </div>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${
          isRunning ? "EM EXECUÇÃO" : "FINALIZADA"
        }`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>Voltar ao painel</ForgeButton>
        {isRunning ? (
          <ForgeButton variant="danger" onClick={onRequestCancel}>
            Cancelar execução…
          </ForgeButton>
        ) : (
          <ForgeButton variant="primary" onClick={() => onNavigate("history")}>
            Ver no histórico
          </ForgeButton>
        )}
      </ForgeFooterBar>
    </div>
  );
};

export const CancelledView: React.FC<{
  profile: BuildProfile;
  lastCancelledEntry: BuildHistoryEntry | null;
  onNavigate: (s: ScreenId) => void;
  onOpenReviewUpload: () => void;
}> = ({ profile, lastCancelledEntry, onNavigate, onOpenReviewUpload }) => (
  <div className="flex flex-col h-full min-h-0">
    <ForgePageHeader
      breadcrumb="WORKSPACE   /   EXECUÇÃO CANCELADA"
      rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
      title="Execução encerrada com segurança."
      subtitle="As etapas concluídas e os artefatos locais já gravados foram preservados."
    />

    <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
      <ForgeCard className="flex flex-col gap-[8px]">
        <span className="text-[11px] font-semibold text-[var(--yellow)] uppercase">
          CANCELADA PELO USUÁRIO
        </span>
        <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
          Build #{lastCancelledEntry?.buildNumber || profile.versionConfig.buildNumber} ·
          Encerrada{" "}
          {lastCancelledEntry ? `às ${formatDatePtBr(lastCancelledEntry.finishedAt)}` : ""}
        </h2>
        <p className="text-[12px] text-[var(--label-secondary)]">
          Nenhuma branch de distribuição da Steam foi alterada após o cancelamento.
        </p>
      </ForgeCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px]">
        <ForgeCard className="flex flex-col gap-[10px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            Você não perde o que já ficou pronto.
          </h3>
          <ForgeKeyValue
            label="Pasta de saída"
            value={lastCancelledEntry?.outputPath ? "Preservada" : "Sem artefato final"}
          />
          <ForgeKeyValue
            label="Arquivo ZIP"
            value={lastCancelledEntry?.zipPath ? "Disponível" : "Não gerado"}
          />
          <ForgeKeyValue label="Logs e metadados" value="Preservados no histórico" />
          <ForgeKeyValue
            label="Status"
            value="Registrada como cancelada"
          />
        </ForgeCard>

        <ForgeCard className="flex flex-col gap-[12px] justify-between">
          <div className="flex flex-col gap-[6px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Continue quando fizer sentido.
            </h3>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              Se o pacote local já estiver pronto, você pode enviar apenas o upload para a Steam ou inspecionar os logs completos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-[8px]">
            <ForgeButton variant="primary" onClick={onOpenReviewUpload}>
              Enviar artefato existente
            </ForgeButton>
            <ForgeButton onClick={() => onNavigate("run")}>Ver logs completos</ForgeButton>
          </div>
        </ForgeCard>
      </div>
    </div>

    <ForgeFooterBar leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}>
      <ForgeButton onClick={() => onNavigate("source")}>Preparar nova build</ForgeButton>
      <ForgeButton variant="primary" onClick={() => onNavigate("overview")}>
        Voltar ao painel
      </ForgeButton>
    </ForgeFooterBar>
  </div>
);

export const FailureResumeView: React.FC<{
  profile: BuildProfile;
  errorMessage: string;
  logs: LogLineEvent[];
  lastFailedEntry: BuildHistoryEntry | null;
  onExportLogs: () => void;
  onRetryUploadOnly: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  errorMessage,
  logs,
  lastFailedEntry,
  onExportLogs,
  onRetryUploadOnly,
  onNavigate,
}) => {
  const errorLines = logs
    .filter((l) => l.level === "error" || l.level === "warn")
    .slice(-6);

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb="WORKSPACE   /   FALHA E RETOMADA"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Um problema. Não um recomeço."
        subtitle="Revise a causa registrada e retome ou ajuste apenas a etapa que falhou."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        <div className="rounded-[12px] border border-[var(--red)]/35 bg-[var(--tint-red)] px-[22px] py-[20px] flex flex-col gap-[10px]">
          <div>
            <ForgeStatusBadge tone="red">FALHA NA EXECUÇÃO</ForgeStatusBadge>
          </div>
          <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
            {errorMessage || "A execução encontrou um erro e foi interrompida."}
          </h2>
          <p className="text-[12px] text-[var(--label-secondary)]">
            Seus logs e quaisquer artefatos parciais gerados anteriormente foram preservados.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px]">
          <ForgeCard className="flex flex-col gap-[10px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Build #{lastFailedEntry?.buildNumber || profile.versionConfig.buildNumber} · Checkpoint
            </h3>
            <ForgeKeyValue
              label="Perfil"
              value={lastFailedEntry?.profileName || profile.name}
            />
            <ForgeKeyValue
              label="Etapas executadas"
              value={lastFailedEntry?.stagesExecuted.join(" → ") || "Em andamento"}
            />
            <ForgeKeyValue
              label="Duração até a falha"
              value={
                lastFailedEntry ? formatDurationSecs(lastFailedEntry.durationSecs) : "—"
              }
            />
            <ForgeKeyValue
              label="Branch de destino Steam"
              value="Não alterada"
            />
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              O que fazer agora
            </h3>
            <div className="text-[12px] leading-[18px] text-[var(--label-secondary)] flex flex-col">
              <span>1. Leia as últimas linhas de erro abaixo.</span>
              <span>2. Valide SDKs, Steam Guard ou parâmetros da engine.</span>
              <span>3. Se a build já gerou saída, use &ldquo;Repetir somente upload&rdquo;.</span>
            </div>
            <div className="flex flex-wrap items-center gap-[8px] pt-[4px]">
              <ForgeButton onClick={() => onNavigate("run")}>Ver log completo</ForgeButton>
              <ForgeButton onClick={onExportLogs}>
                Exportar diagnóstico .txt
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        {errorLines.length > 0 && (
          <ForgeCard className="flex flex-col gap-[8px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Últimas linhas relevantes
            </h3>
            <div className="rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px] font-mono-code text-[11px] leading-[16px] flex flex-col gap-[4px]">
              {errorLines.map((l, idx) => (
                <p
                  key={idx}
                  className={
                    l.level === "error" ? "text-[var(--red)]" : "text-[var(--yellow)]"
                  }
                >
                  {l.timestamp} &nbsp;{l.stage.toUpperCase()} &nbsp;{l.text}
                </p>
              ))}
            </div>
          </ForgeCard>
        )}

        <ForgeCallout tone="yellow">
          Credenciais e tokens continuam protegidos no cofre do Windows e nunca entram no arquivo de diagnóstico exportado.
        </ForgeCallout>
      </div>

      <ForgeFooterBar leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}>
        <ForgeButton onClick={() => onNavigate("steam")}>
          Revisar configuração Steam
        </ForgeButton>
        <ForgeButton variant="primary" onClick={onRetryUploadOnly}>
          Tentar novamente / Retomar
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

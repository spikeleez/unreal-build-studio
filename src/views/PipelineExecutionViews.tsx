import React, { useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { ActiveIndicator, ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  BuildHistoryEntry,
  BuildProfile,
  DiskVolumeInfo,
  EngineInstallation,
  GitRepoStatus,
  LogLineEvent,
  PipelineActionMode,
  PipelineProgressEvent,
  ProjectInspection,
  SteamSdkInfo,
} from "../types/models";
import type { ScheduleBuildOverrides } from "../types/automation";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeCheckbox,
  ForgeFieldLabel,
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
  findLocalBranchInfo,
  formatBytes,
  formatDatePtBr,
  formatDurationSecs,
  formatVersionString,
  resolveEngineForProfile,
  resolveTargetBranchDisplay,
  resolveTargetCommitDisplay,
} from "../utils/format";
import { PreflightPanel } from "../components/PreflightPanel";
import {
  ConfigVariantSelect,
  getSelectedConfigVariant,
  withConfigVariant,
} from "../components/ConfigVariants";
import { getAutoLiveBranch } from "../utils/steamBranch";
import { findLatestUploadableBuild, resolveUploadSourceDir } from "../utils/uploadSource";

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
  previewGroupDir: string | null;
  previewOutDir: string;
  previewZipPath: string;
  existingUploadDir: string | null;
  history: BuildHistoryEntry[];
  pullingBranch: string | null;
  onPickExistingUploadDir: () => void;
  onPullBranch: (branch: string) => void;
  onStartExecution: (overrides: ScheduleBuildOverrides) => void;
  onChangeProfile: (p: BuildProfile) => void;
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
  previewGroupDir,
  previewOutDir,
  previewZipPath,
  existingUploadDir,
  history,
  pullingBranch,
  onPickExistingUploadDir,
  onPullBranch,
  onStartExecution,
  onChangeProfile,
  onNavigate,
}) => {
  const { t, lang } = useI18n();
  const [confirmUpload, setConfirmUpload] = useState(true);
  const [preflightBlocked, setPreflightBlocked] = useState(false);
  const [pullBeforeBuild, setPullBeforeBuild] = useState(profile.gitConfig.autoPull);
  const canChoosePull =
    scope !== "upload" &&
    profile.gitConfig.enabledInPipeline &&
    profile.gitConfig.targetMode !== "commit";
  const activeEngine = resolveEngineForProfile(
    profile,
    engines,
    inspection?.engineAssociation || ""
  );
  const branch = resolveTargetBranchDisplay(profile, gitStatus);
  const shortSha = resolveTargetCommitDisplay(profile, gitStatus);
  const targetBranchInfo = findLocalBranchInfo(gitStatus, branch);
  const targetBranchBehind = targetBranchInfo?.behind ?? 0;
  const canPullTargetNow =
    scope !== "upload" &&
    Boolean(gitStatus?.isGitRepo) &&
    profile.gitConfig.targetMode !== "commit" &&
    Boolean(branch) &&
    branch !== "HEAD" &&
    branch !== "default";
  const versionStr = formatVersionString(profile);
  const enabledDepots = profile.steamConfig.depots.filter((d) => d.enabled);
  const configVariants = inspection?.configVariants ?? [];

  const fallbackHistoryArtifact = findLatestUploadableBuild(history, profile.id);
  const effectiveUploadPath =
    resolveUploadSourceDir(existingUploadDir, history, profile.id, previewOutDir) || "";

  const hasUproject = Boolean(profile.uprojectPath.trim() && inspection);
  const hasEngine = Boolean(activeEngine);
  const hasSteamReady =
    scope === "build" ||
    !profile.steamConfig.enabledInPipeline ||
    (Boolean(sdkInfo?.valid) &&
      Boolean(profile.steamConfig.appId.trim()) &&
      enabledDepots.length > 0);
  const preflightMode: PipelineActionMode =
    scope === "build" ? "unreal_only" : scope === "upload" ? "steam_only" : "full_pipeline";
  const canStart =
    (scope === "upload" ? Boolean(effectiveUploadPath) && confirmUpload : hasUproject && hasEngine) &&
    hasSteamReady &&
    !preflightBlocked;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={
          scope === "build"
            ? t(
                "WORKSPACE   /   REVISÃO SOMENTE BUILD",
                "WORKSPACE   /   BUILD-ONLY REVIEW"
              )
            : scope === "upload"
            ? t(
                "WORKSPACE   /   REVISÃO SOMENTE UPLOAD",
                "WORKSPACE   /   UPLOAD-ONLY REVIEW"
              )
            : t(
                "WORKSPACE   /   REVISÃO DA PIPELINE",
                "WORKSPACE   /   PIPELINE REVIEW"
              )
        }
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        {/* Scope Switcher Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-[16px]">
          {(
            [
              {
                id: "full" as const,
                title: t("Pipeline completa", "Full pipeline"),
                desc: t("Sincronizar → Build → ZIP → Steam", "Sync → Build → ZIP → Steam"),
              },
              {
                id: "build" as const,
                title: t("Somente build", "Build only"),
                desc: t("Sincronizar → Build → ZIP", "Sync → Build → ZIP"),
              },
              {
                id: "upload" as const,
                title: t("Somente upload", "Upload only"),
                desc: t("Artefato existente → Steam", "Existing artifact → Steam"),
              },
            ] as const
          ).map((card) => {
            const active = scope === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onChangeScope(card.id)}
                className={`relative text-left rounded-[12px] border px-[20px] py-[16px] cursor-pointer transition-colors flex flex-col gap-[6px] ${
                  active
                    ? "border-[var(--profile-accent)]/50"
                    : "bg-[var(--fill-primary)] border-[var(--divider)] hover:bg-[var(--fill-hover)]"
                }`}
              >
                {active && (
                  <ActiveIndicator
                    layoutId="review-scope-pill"
                    className="absolute inset-0 rounded-[11px] forge-tab-active"
                  />
                )}
                <span
                  className={`relative z-10 text-[15px] leading-[20px] font-semibold ${
                    active ? "text-[var(--profile-ink)]" : "text-[var(--label-primary)]"
                  }`}
                >
                  {active ? "◉" : "○"} &nbsp;{card.title}
                </span>
                <span className="relative z-10 text-[12px] text-[var(--label-secondary)]">
                  {card.desc}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
          {/* Card Left */}
          {scope === "upload" ? (
            <ForgeCard className="flex flex-col gap-[12px]">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Origem dos arquivos", "Artifact source")}
              </h2>
              <ForgeKeyValue
                label={t("Build selecionada", "Selected build")}
                value={
                  fallbackHistoryArtifact
                    ? `#${fallbackHistoryArtifact.buildNumber} · ${fallbackHistoryArtifact.version}`
                    : `#${profile.versionConfig.buildNumber} · ${versionStr}`
                }
              />
              <ForgeKeyValue
                label={t("Origem registrada", "Recorded source")}
                value={`${branch} @ ${shortSha}`}
              />
              <ForgeKeyValue
                label={t("Pasta do artefato", "Artifact folder")}
                value={effectiveUploadPath || t("Nenhuma selecionada", "None selected")}
              />
              <ForgeKeyValue
                label={t("Pacote", "Package")}
                value={t("Pasta original (sem recompilar)", "Existing folder (no recompile)")}
              />
              <div className="pt-[2px]">
                <ForgeButton onClick={onPickExistingUploadDir}>
                  {t("Escolher outra pasta no disco…", "Pick another folder on disk…")}
                </ForgeButton>
              </div>
            </ForgeCard>
          ) : (
            <ForgeCard className="flex flex-col gap-[12px]">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("01 / Origem e build", "01 / Source and build")}
              </h2>
              <ForgeKeyValue label={t("Perfil", "Profile")} value={profile.name} />
              <ForgeKeyValue
                label={t("Referência", "Reference")}
                value={`${branch} @ ${shortSha}`}
              />
              {canPullTargetNow && (
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  {targetBranchBehind > 0 ? (
                    <ForgeStatusBadge tone="yellow">
                      ↓{" "}
                      {t(
                        `${targetBranchBehind} commit(s) atrás do remoto`,
                        `${targetBranchBehind} commit(s) behind remote`
                      )}
                    </ForgeStatusBadge>
                  ) : (
                    <span className="text-[11.5px] text-[var(--label-secondary)]">
                      {t(
                        `Atualizar somente "${branch}" sem alterar a branch padrão.`,
                        `Pull only "${branch}" without touching the default branch.`
                      )}
                    </span>
                  )}
                  <ForgeButton
                    size="sm"
                    disabled={Boolean(pullingBranch)}
                    onClick={() => onPullBranch(branch)}
                  >
                    {pullingBranch
                      ? t(`Puxando "${branch}"…`, `Pulling "${branch}"…`)
                      : targetBranchBehind > 0
                      ? t(
                          `Pull de "${branch}" (↓${targetBranchBehind})`,
                          `Pull "${branch}" (↓${targetBranchBehind})`
                        )
                      : t(`Pull de "${branch}" agora`, `Pull "${branch}" now`)}
                  </ForgeButton>
                </div>
              )}
              {canChoosePull && (
                <ForgeCheckbox
                  checked={pullBeforeBuild}
                  onChange={setPullBeforeBuild}
                  label={t(
                    `Atualizar a branch "${branch}" com o remoto (pull) antes da build`,
                    `Update branch "${branch}" from the remote (pull) before building`
                  )}
                />
              )}
              <ForgeKeyValue
                label={t("Versão ao iniciar", "Version on start")}
                value={`${versionStr} · #${profile.versionConfig.buildNumber}`}
              />
              <ForgeKeyValue
                label={t("Engine / configuração", "Engine / configuration")}
                value={`UE ${activeEngine?.version || "—"} · ${
                  profile.unrealConfig.configuration
                }`}
              />
              <ForgeKeyValue
                label={t("Destino / mapas", "Platform / maps")}
                value={`${profile.unrealConfig.platform} · ${
                  profile.unrealConfig.selectedMaps.length || t("INI padrão", "Default INI")
                }`}
              />
              <ForgeKeyValue
                label={t("Empacotamento", "Packaging")}
                value={[
                  profile.unrealConfig.pak && "Pak",
                  profile.unrealConfig.iostore && "Io Store",
                  profile.unrealConfig.compressed && t("Comprimido", "Compressed"),
                ]
                  .filter(Boolean)
                  .join(" + ")}
              />
              {configVariants.length > 0 && (
                <ForgeFieldLabel label={t("Variant de config", "Config variant")}>
                  <ConfigVariantSelect
                    variants={configVariants}
                    value={getSelectedConfigVariant(profile)}
                    onChange={(name) => onChangeProfile(withConfigVariant(profile, name))}
                  />
                </ForgeFieldLabel>
              )}
              <div className="pt-[2px]">
                <ForgeButton onClick={() => onNavigate("unreal")}>
                  {t("Editar configuração da build", "Edit build settings")}
                </ForgeButton>
              </div>
            </ForgeCard>
          )}

          {/* Card Right */}
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {scope === "build"
                ? t("02 / Saída local e ZIP", "02 / Local output & ZIP")
                : scope === "upload"
                ? t("Distribuição na Steam", "Steam distribution")
                : t("02 / Saída e distribuição", "02 / Output & distribution")}
            </h2>
            {scope !== "upload" && (
              <>
                {profile.outputConfig.organizeBuilds && previewGroupDir && (
                  <ForgeKeyValue
                    label={t("Pasta organizadora", "Organization folder")}
                    value={previewGroupDir}
                  />
                )}
                <ForgeKeyValue
                  label={
                    profile.outputConfig.organizeBuilds
                      ? t("Pasta do projeto", "Project folder")
                      : t("Pasta de destino", "Destination folder")
                  }
                  value={previewOutDir || "—"}
                />
                <ForgeKeyValue
                  label={t("ZIP adicional", "Additional ZIP")}
                  value={
                    profile.outputConfig.createZip
                      ? previewZipPath ||
                        (profile.outputConfig.deleteFolderAfterZip !== false
                          ? t("Sim · Somente .zip", "Yes · .zip only")
                          : t("Sim · Manter pasta e .zip", "Yes · Keep folder and .zip"))
                      : t("Desativado", "Disabled")
                  }
                />
                <ForgeKeyValue
                  label={t("Espaço livre", "Free space")}
                  value={diskInfo ? formatBytes(diskInfo.freeBytes, lang) : "—"}
                />
              </>
            )}

            {scope === "build" ? (
              <ForgeKeyValue
                label={t("Envio Steam", "Steam upload")}
                value={t("Desativado neste modo", "Disabled in this mode")}
              />
            ) : (
              <>
                <ForgeKeyValue
                  label="Steam AppID"
                  value={
                    profile.steamConfig.appId || t("Não configurado", "Not configured")
                  }
                />
                <ForgeKeyValue
                  label="Depots"
                  value={enabledDepots.map((d) => d.depotId || d.label).join(", ") || "—"}
                />
                <ForgeKeyValue
                  label={t("Ativar na branch beta", "Set live on beta branch")}
                  value={
                    profile.steamConfig.previewOnly
                      ? t("Preview dry-run (não envia)", "Preview dry-run (no upload)")
                      : getAutoLiveBranch(profile.steamConfig) ||
                        t("Não ativar branch", "Do not set branch live")
                  }
                />
              </>
            )}

            <div className="pt-[2px]">
              <ForgeButton
                onClick={() => onNavigate(scope === "build" ? "output" : "steam")}
              >
                {scope === "build"
                  ? t("Editar saída / ZIP", "Edit output / ZIP")
                  : t("Editar destino Steam", "Edit Steam target")}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        {/* Pre-flight checks */}
        <ForgeCard className="flex flex-col gap-[12px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            {scope === "upload"
              ? t("Somente distribuição", "Distribution only")
              : t("Verificações antes de executar", "Pre-flight checks")}
          </h3>

          <PreflightPanel
            profile={profile}
            mode={preflightMode}
            uploadPath={scope === "upload" ? effectiveUploadPath || null : null}
            onReport={(report) => setPreflightBlocked(Boolean(report?.hasErrors))}
          />

          {scope === "upload" && (
            <ForgeCheckbox
              checked={confirmUpload}
              onChange={setConfirmUpload}
              label={
                getAutoLiveBranch(profile.steamConfig)
                  ? t(
                      `Confirmo o envio e a ativação na branch "${getAutoLiveBranch(profile.steamConfig)}".`,
                      `I confirm uploading and setting it live on branch "${getAutoLiveBranch(profile.steamConfig)}".`
                    )
                  : t(
                      "Confirmo o envio, sem ativar nenhuma branch.",
                      "I confirm uploading without setting any branch live."
                    )
              }
            />
          )}
        </ForgeCard>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("steam")}>{t("Voltar", "Back")}</ForgeButton>
        <ForgeButton
          variant="primary"
          disabled={!canStart}
          onClick={() =>
            onStartExecution(canChoosePull ? { gitPull: pullBeforeBuild } : {})
          }
        >
          {scope === "build"
            ? t("Iniciar build local", "Start local build")
            : scope === "upload"
            ? t("Iniciar upload na Steam", "Start Steam upload")
            : t("Iniciar pipeline completo", "Start full pipeline")}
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
}> = ({ open, onClose, buildNumber, onConfirmCancel }) => {
  const { t } = useI18n();
  return (
    <ForgeModal open={open} onClose={onClose} maxWidth="max-w-[500px]">
      <span className="text-[10px] leading-[13px] text-[var(--yellow)] uppercase">
        {t("EXECUÇÃO", "EXECUTION")} #{buildNumber}
      </span>
      <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
        {t("Cancelar esta execução?", "Cancel this execution?")}
      </h2>
      <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
        {t(
          "A árvore de processos ativos (RunUAT / SteamCMD) será encerrada com segurança pelo Windows Job Object e os arquivos já gerados permanecem preservados.",
          "The active process tree (RunUAT / SteamCMD) will be safely terminated via Windows Job Object while existing output files remain preserved."
        )}
      </p>
      <ForgeCard className="flex flex-col gap-[10px]">
        <ForgeKeyValue
          label={`${t("Versão", "Version")} #${buildNumber}`}
          value={t("Não será incrementada", "Will not be incremented")}
        />
        <ForgeKeyValue
          label={t("Pasta e ZIP", "Folder & ZIP")}
          value={t("Preservados no disco", "Preserved on disk")}
        />
        <ForgeKeyValue
          label={t("Envio incompleto", "Incomplete upload")}
          value={t("Não ativa a branch beta", "Does not activate beta branch")}
        />
      </ForgeCard>
      <div className="flex items-center justify-end gap-[10px] pt-[4px]">
        <ForgeButton onClick={onClose}>
          {t("Continuar execução", "Continue running")}
        </ForgeButton>
        <ForgeButton variant="danger" onClick={onConfirmCancel}>
          {t("Cancelar pipeline", "Cancel pipeline")}
        </ForgeButton>
      </div>
    </ForgeModal>
  );
};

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
  const { t } = useI18n();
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
      ? [
          t("Validar artefato", "Validate artifact"),
          "SteamCMD",
          "SteamPipe Upload",
        ]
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
            ? t(
                "WORKSPACE   /   EXECUÇÃO SOMENTE BUILD",
                "WORKSPACE   /   BUILD-ONLY EXECUTION"
              )
            : t(
                "WORKSPACE   /   EXECUÇÃO E LOGS",
                "WORKSPACE   /   EXECUTION & LOGS"
              )
        }
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
      />

      <div className="flex-1 min-h-0 overflow-hidden px-[40px] pb-[20px] flex flex-col gap-[14px]">
        {hasSteamGuardPrompt && (
          <ForgeCallout tone="yellow" className="flex flex-wrap items-center justify-between gap-[12px]">
            <span>
              {t(
                "O SteamCMD está aguardando autenticação Steam Guard para prosseguir com o upload.",
                "SteamCMD is waiting for Steam Guard authentication to resume upload."
              )}
            </span>
            <ForgeButton size="sm" variant="primary" onClick={() => onNavigate("steam_guard")}>
              {t("Inserir código Steam Guard →", "Enter Steam Guard code →")}
            </ForgeButton>
          </ForgeCallout>
        )}

        {/* Progress Card */}
        <ForgeCard className="flex flex-col gap-[10px] shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-[12px]">
            <div className="flex flex-col gap-[4px] min-w-0 flex-1">
              <h2 className="text-[17px] leading-[22px] text-[var(--label-primary)]">
                {profile.name} &nbsp;/&nbsp; {versionStr} &nbsp;/&nbsp; #
                {profile.versionConfig.buildNumber}
              </h2>
              <p className="text-[12px] text-[var(--label-secondary)]">
                {progress?.message ||
                  t("Aguardando atualização do processo…", "Waiting for process output…")}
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
                ? t("EM EXECUÇÃO", "RUNNING")
                : progress?.status === "success"
                ? t("CONCLUÍDA", "COMPLETED")
                : progress?.status === "failed"
                ? t("FALHOU", "FAILED")
                : t("FINALIZADA", "FINISHED")}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-[12px]">
            <ForgeKeyValue
              label={t("Tempo decorrido", "Elapsed time")}
              value={formatDurationSecs(elapsedSecs)}
            />
            <ForgeKeyValue
              label={t("Etapa atual", "Current stage")}
              value={`${progress?.stage || t("Preparando", "Preparing")} (${percent}%)`}
            />
          </div>
        </ForgeCard>

        {/* Live Console */}
        <div className="flex-1 min-h-0 rounded-[12px] border border-[var(--divider)] bg-[var(--surface-code)] px-[18px] py-[14px] flex flex-col gap-[10px]">
          <div className="flex flex-wrap items-center justify-between gap-[10px] shrink-0">
            <span className="text-[11px] font-semibold text-[var(--profile-ink)] uppercase tracking-[0.04em]">
              {t("LOG AO VIVO", "LIVE LOG")} ({filteredLogs.length})
            </span>

            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeSelect
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value)}
                className="!h-[28px] !text-[11px] !w-[140px] max-w-full"
              >
                <option value="all">{t("Todos os níveis", "All levels")}</option>
                <option value="error">{t("Somente erros", "Errors only")}</option>
                <option value="warn">
                  {t(`Somente avisos (${warnCount})`, `Warnings only (${warnCount})`)}
                </option>
                <option value="stage">{t("Somente etapas", "Stages only")}</option>
                <option value="cmd">{t("Comandos", "Commands")}</option>
              </ForgeSelect>

              <ForgeSearchField
                value={search}
                onChange={setSearch}
                placeholder={t("Filtrar logs…", "Filter logs…")}
                className="!h-[28px] !w-[180px] max-w-full"
              />

              <ForgeButton
                size="sm"
                onClick={() => onToggleAutoScroll(!autoScroll)}
              >
                {t("Rolagem", "Scroll")}:{" "}
                {autoScroll ? t("Ligada", "On") : t("Desligada", "Off")}
              </ForgeButton>

              <ForgeButton size="sm" onClick={onExportLogs}>
                {t("Exportar .txt", "Export .txt")}
              </ForgeButton>
            </div>
          </div>

          <ElasticScrollArea
            ref={scrollRef}
            wrapperClassName="flex-1 min-h-0"
            className="pr-[4px]"
            contentClassName="font-mono-code text-[11px] leading-[16px] flex flex-col gap-[2px]"
            topFade={false}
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
                {t(
                  "Nenhum evento de log correspondente ao filtro atual.",
                  "No log events match the current filter."
                )}
              </p>
            )}
          </ElasticScrollArea>
        </div>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${
          isRunning ? t("EM EXECUÇÃO", "RUNNING") : t("FINALIZADA", "FINISHED")
        }`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>
          {t("Voltar ao painel", "Back to dashboard")}
        </ForgeButton>
        {isRunning ? (
          <ForgeButton variant="danger" onClick={onRequestCancel}>
            {t("Cancelar execução…", "Cancel execution…")}
          </ForgeButton>
        ) : (
          <ForgeButton variant="primary" onClick={() => onNavigate("history")}>
            {t("Ver no histórico", "View in history")}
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
}> = ({ profile, lastCancelledEntry, onNavigate, onOpenReviewUpload }) => {
  const { t, lang } = useI18n();
  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   EXECUÇÃO CANCELADA",
          "WORKSPACE   /   EXECUTION CANCELLED"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        <ForgeCard className="flex flex-col gap-[8px]">
          <span className="text-[11px] font-semibold text-[var(--yellow)] uppercase">
            {t("CANCELADA PELO USUÁRIO", "CANCELLED BY USER")}
          </span>
          <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)] break-words [overflow-wrap:anywhere]">
            Build #{lastCancelledEntry?.buildNumber || profile.versionConfig.buildNumber} ·{" "}
            {t("Encerrada", "Stopped")}{" "}
            {lastCancelledEntry
              ? `${t("às", "at")} ${formatDatePtBr(lastCancelledEntry.finishedAt, lang)}`
              : ""}
          </h2>
          <p className="text-[12px] text-[var(--label-secondary)]">
            {t(
              "Nenhuma branch de distribuição da Steam foi alterada após o cancelamento.",
              "No Steam distribution branches were touched after cancellation."
            )}
          </p>
        </ForgeCard>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px]">
          <ForgeCard className="flex flex-col gap-[10px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t(
                "Você não perde o que já ficou pronto.",
                "You keep everything already built."
              )}
            </h3>
            <ForgeKeyValue
              label={t("Pasta de saída", "Output directory")}
              value={
                lastCancelledEntry?.outputPath
                  ? t("Preservada", "Preserved")
                  : t("Sem artefato final", "No final artifact")
              }
            />
            <ForgeKeyValue
              label={t("Arquivo ZIP", "ZIP archive")}
              value={
                lastCancelledEntry?.zipPath
                  ? t("Disponível", "Available")
                  : t("Não gerado", "Not generated")
              }
            />
            <ForgeKeyValue
              label={t("Logs e metadados", "Logs & metadata")}
              value={t("Preservados no histórico", "Preserved in history")}
            />
            <ForgeKeyValue
              label={t("Status", "Status")}
              value={t("Registrada como cancelada", "Recorded as cancelled")}
            />
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[12px] justify-between">
            <div className="flex flex-col gap-[6px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Continue quando fizer sentido.", "Resume whenever ready.")}
              </h3>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                {t(
                  "Se o pacote local já estiver pronto, você pode enviar apenas o upload para a Steam ou inspecionar os logs completos.",
                  "If the local package is already complete, you can run a Steam upload only or inspect the full logs."
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeButton variant="primary" onClick={onOpenReviewUpload}>
                {t("Enviar artefato existente", "Upload existing artifact")}
              </ForgeButton>
              <ForgeButton onClick={() => onNavigate("run")}>
                {t("Ver logs completos", "View full logs")}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("source")}>
          {t("Preparar nova build", "Prepare new build")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("overview")}>
          {t("Voltar ao painel", "Back to dashboard")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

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
  const { t } = useI18n();
  const errorLines = logs
    .filter((l) => l.level === "error" || l.level === "warn")
    .slice(-6);

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   FALHA E RETOMADA",
          "WORKSPACE   /   FAILURE & RESUME"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        <div className="rounded-[12px] border border-[var(--red)]/35 bg-[var(--tint-red)] px-[22px] py-[20px] flex flex-col gap-[10px]">
          <div>
            <ForgeStatusBadge tone="red">
              {t("FALHA NA EXECUÇÃO", "EXECUTION FAILED")}
            </ForgeStatusBadge>
          </div>
          <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)] break-words [overflow-wrap:anywhere]">
            {errorMessage ||
              t(
                "A execução encontrou um erro e foi interrompida.",
                "Execution encountered an error and stopped."
              )}
          </h2>
          <p className="text-[12px] text-[var(--label-secondary)]">
            {t(
              "Seus logs e quaisquer artefatos parciais gerados anteriormente foram preservados.",
              "Your logs and any previously produced local artifacts were preserved."
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px]">
          <ForgeCard className="flex flex-col gap-[10px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Build #{lastFailedEntry?.buildNumber || profile.versionConfig.buildNumber} · Checkpoint
            </h3>
            <ForgeKeyValue
              label={t("Perfil", "Profile")}
              value={lastFailedEntry?.profileName || profile.name}
            />
            <ForgeKeyValue
              label={t("Etapas executadas", "Executed stages")}
              value={
                lastFailedEntry?.stagesExecuted.join(" → ") ||
                t("Em andamento", "In progress")
              }
            />
            <ForgeKeyValue
              label={t("Duração até a falha", "Duration before failure")}
              value={
                lastFailedEntry ? formatDurationSecs(lastFailedEntry.durationSecs) : "—"
              }
            />
            <ForgeKeyValue
              label={t("Branch de destino Steam", "Steam target branch")}
              value={t("Não alterada", "Unchanged")}
            />
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("O que fazer agora", "What to do next")}
            </h3>
            <div className="text-[12px] leading-[18px] text-[var(--label-secondary)] flex flex-col">
              <span>
                {t(
                  "1. Leia as últimas linhas de erro abaixo.",
                  "1. Check the latest error lines below."
                )}
              </span>
              <span>
                {t(
                  "2. Valide SDKs, Steam Guard ou parâmetros da engine.",
                  "2. Verify SDK paths, Steam Guard session, or engine flags."
                )}
              </span>
              <span>
                {t(
                  "3. Se a build já gerou saída, use “Repetir somente upload”.",
                  "3. If a build folder already exists, use “Retry upload only”."
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-[8px] pt-[4px]">
              <ForgeButton onClick={() => onNavigate("run")}>
                {t("Ver log completo", "View full log")}
              </ForgeButton>
              <ForgeButton onClick={onExportLogs}>
                {t("Exportar diagnóstico .txt", "Export diagnostic .txt")}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        {errorLines.length > 0 && (
          <ForgeCard className="flex flex-col gap-[8px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Últimas linhas relevantes", "Latest relevant lines")}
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
          {t(
            "Credenciais e tokens continuam protegidos no cofre do Windows e nunca entram no arquivo de diagnóstico exportado.",
            "Credentials and tokens stay encrypted in Windows DPAPI and are never written to exported log files."
          )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("steam")}>
          {t("Revisar configuração Steam", "Review Steam settings")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={onRetryUploadOnly}>
          {t("Tentar novamente / Retomar", "Retry / Resume")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

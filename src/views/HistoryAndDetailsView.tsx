import React, { useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  BuildHistoryEntry,
  BuildProfile,
  DiskVolumeInfo,
} from "../types/models";
import {
  ForgeButton,
  ForgeCard,
  ForgeFieldLabel,
  ForgeFooterBar,
  ForgeKeyValue,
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
} from "../utils/format";
import { api } from "../api/tauri";
import { BuildLogSummaryCard } from "../components/BuildLogSummaryCard";
import { buildTriggerLabel } from "../utils/automationLabels";

export const HistoryView: React.FC<{
  profile: BuildProfile;
  profiles: BuildProfile[];
  history: BuildHistoryEntry[];
  diskInfo: DiskVolumeInfo | null;
  onSelectEntry: (e: BuildHistoryEntry) => void;
  onExportCsv: () => void;
  onOpenCleanupModal: () => void;
  onClearHistory: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profile,
  profiles,
  history,
  diskInfo,
  onSelectEntry,
  onExportCsv,
  onOpenCleanupModal,
  onClearHistory,
  onNavigate,
}) => {
  const { t, lang } = useI18n();
  const [search, setSearch] = useState("");
  const [resultFilter, setResultFilter] = useState<"all" | "success" | "failed" | "cancelled">(
    "all"
  );
  const [periodFilter, setPeriodFilter] = useState<"all" | "7" | "30" | "90">("all");
  const [projectFilter, setProjectFilter] = useState<string>("all");

  const filtered = useMemo(() => {
    const now = Date.now();
    return history.filter((h) => {
      if (resultFilter !== "all" && h.status !== resultFilter) return false;
      if (projectFilter !== "all" && h.profileId !== projectFilter) return false;
      if (periodFilter !== "all") {
        const days = Number(periodFilter);
        const dt = new Date(h.startedAt).getTime();
        if (Number.isFinite(dt) && now - dt > days * 86400_000) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          h.version.toLowerCase().includes(q) ||
          h.gitCommit.toLowerCase().includes(q) ||
          h.gitBranch.toLowerCase().includes(q) ||
          h.author.toLowerCase().includes(q) ||
          `#${h.buildNumber}`.includes(q) ||
          h.profileName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [history, resultFilter, periodFilter, projectFilter, search]);

  const pinnedCount = history.filter((h) => h.pinned).length;
  const localBuildsCount = diskInfo?.items.length ?? 0;
  const latestEntry = history[0] ?? null;

  const renderStatusText = (h: BuildHistoryEntry) => {
    if (h.status === "success") {
      return h.steamUploaded
        ? t("Concluída →", "Completed →")
        : t("Somente build →", "Build only →");
    }
    if (h.status === "failed") return t("Falha →", "Failed →");
    return t("Cancelada →", "Cancelled →");
  };

  const renderStatusColor = (h: BuildHistoryEntry) => {
    if (h.status === "success") {
      return h.steamUploaded ? "text-[var(--green)]" : "text-[var(--profile-ink)]";
    }
    if (h.status === "failed") return "text-[var(--red)]";
    return "text-[var(--yellow)]";
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   HISTÓRICO DE BUILDS",
          "WORKSPACE   /   BUILD HISTORY"
        )}
        rightMeta={`${profile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={t(
          "Cada entrega conta uma história.",
          "Every delivery tells a story."
        )}
        subtitle={t(
          "Filtre, compare e encontre a versão exata, o commit e os logs que precisa.",
          "Filter, compare, and locate the exact version, commit, and logs you need."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        {/* 4 Filters */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-[16px]">
          <ForgeFieldLabel label={t("Buscar", "Search")}>
            <ForgeSearchField
              value={search}
              onChange={setSearch}
              placeholder={t("Versão, commit ou autor…", "Version, commit, or author…")}
            />
          </ForgeFieldLabel>

          <ForgeFieldLabel label={t("Resultado", "Result")}>
            <ForgeSelect
              value={resultFilter}
              onChange={(e) =>
                setResultFilter(
                  e.target.value as "all" | "success" | "failed" | "cancelled"
                )
              }
            >
              <option value="all">{t("Todos os resultados", "All results")}</option>
              <option value="success">{t("Concluídas", "Succeeded")}</option>
              <option value="failed">{t("Com falha", "Failed")}</option>
              <option value="cancelled">{t("Canceladas", "Cancelled")}</option>
            </ForgeSelect>
          </ForgeFieldLabel>

          <ForgeFieldLabel label={t("Período", "Period")}>
            <ForgeSelect
              value={periodFilter}
              onChange={(e) =>
                setPeriodFilter(e.target.value as "all" | "7" | "30" | "90")
              }
            >
              <option value="all">{t("Todo o período", "All time")}</option>
              <option value="7">{t("Últimos 7 dias", "Last 7 days")}</option>
              <option value="30">{t("Últimos 30 dias", "Last 30 days")}</option>
              <option value="90">{t("Últimos 90 dias", "Last 90 days")}</option>
            </ForgeSelect>
          </ForgeFieldLabel>

          <ForgeFieldLabel label={t("Projeto", "Project")}>
            <ForgeSelect
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
            >
              <option value="all">{t("Todos os perfis", "All profiles")}</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </ForgeSelect>
          </ForgeFieldLabel>
        </div>

        {/* History Table */}
        <ForgeCard className="px-[20px] py-[8px]">
          <div className="grid grid-cols-[minmax(120px,1.05fr)_minmax(130px,1.15fr)_minmax(110px,1.2fr)_78px_minmax(115px,auto)] gap-[14px] py-[12px] border-b border-[var(--divider)] text-[11px] leading-[14px] font-semibold text-[var(--label-secondary)] uppercase">
            <span>{t("BUILD / VERSÃO", "BUILD / VERSION")}</span>
            <span>{t("ORIGEM", "SOURCE")}</span>
            <span>{t("AUTOR / DATA", "AUTHOR / DATE")}</span>
            <span>{t("DURAÇÃO", "DURATION")}</span>
            <span>{t("RESULTADO", "RESULT")}</span>
          </div>

          <div className="max-h-[320px] overflow-y-auto divide-y divide-[var(--divider)]">
            {filtered.map((h) => (
              <div
                key={h.id}
                onClick={() => onSelectEntry(h)}
                className="grid grid-cols-[minmax(120px,1.05fr)_minmax(130px,1.15fr)_minmax(110px,1.2fr)_78px_minmax(115px,auto)] gap-[14px] items-center py-[14px] text-[13px] cursor-pointer hover:bg-[var(--fill-tertiary)] -mx-[8px] px-[8px] rounded-[10px] transition-colors"
              >
                <span className="font-medium text-[var(--label-primary)] truncate">
                  #{h.buildNumber} · {h.version}
                  {h.pinned ? " 📌" : ""}
                </span>
                <span className="text-[var(--label-primary)] truncate">
                  {h.gitBranch || "local"} / {h.gitCommit?.slice(0, 7) || "HEAD"}
                </span>
                <span className="text-[var(--label-secondary)] truncate">
                  {h.author} · {formatDatePtBr(h.startedAt, lang)}
                </span>
                <span className="text-[var(--label-primary)]">
                  {formatDurationSecs(h.durationSecs)}
                </span>
                <span className={`font-medium ${renderStatusColor(h)}`}>
                  {renderStatusText(h)}
                </span>
              </div>
            ))}

            {filtered.length === 0 && (
              <p className="py-[18px] text-[12px] text-[var(--label-secondary)]">
                {t(
                  "Nenhum registro encontrado para os filtros aplicados.",
                  "No entries match the current filters."
                )}
              </p>
            )}
          </div>
        </ForgeCard>

        {/* Bottom 2 storage & history preservation cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[6px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Armazenamento controlado", "Controlled storage")}
              </h3>
              <p className="text-[12px] text-[var(--label-secondary)]">
                {t(
                  `${localBuildsCount} build(s) local(is) no disco (${
                    diskInfo ? formatBytes(diskInfo.trackedBuildsBytes, lang) : "—"
                  }) · ${pinnedCount} fixada(s) · ${
                    diskInfo ? formatBytes(diskInfo.freeBytes, lang) : "—"
                  } livres no volume`,
                  `${localBuildsCount} local build(s) on disk (${
                    diskInfo ? formatBytes(diskInfo.trackedBuildsBytes, lang) : "—"
                  }) · ${pinnedCount} pinned · ${
                    diskInfo ? formatBytes(diskInfo.freeBytes, lang) : "—"
                  } free on drive`
                )}
              </p>
            </div>
            <div className="flex items-center gap-[8px]">
              <ForgeButton onClick={onOpenCleanupModal}>
                {t("Revisar limpeza…", "Review cleanup…")}
              </ForgeButton>
              {history.length > 0 && (
                <ForgeButton onClick={onClearHistory}>
                  {t("Limpar registros", "Clear history")}
                </ForgeButton>
              )}
            </div>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[6px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t(
                  "Sem arquivos não significa sem registro",
                  "Cleaned files don't erase records"
                )}
              </h3>
              <p className="text-[12px] text-[var(--label-secondary)]">
                {t(
                  "Registros, SHA, autor, logs e BuildID Steam permanecem disponíveis após a limpeza dos artefatos.",
                  "Records, commit SHA, author, logs, and Steam BuildID stay intact even after deleting local build artifacts."
                )}
              </p>
            </div>
            <div>
              {latestEntry && (
                <ForgeButton onClick={() => onSelectEntry(latestEntry)}>
                  {t(
                    `Abrir build #${latestEntry.buildNumber}`,
                    `Open build #${latestEntry.buildNumber}`
                  )}
                </ForgeButton>
              )}
            </div>
          </ForgeCard>
        </div>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton disabled={filtered.length === 0} onClick={onExportCsv}>
          {t("Exportar histórico CSV", "Export CSV history")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("source")}>
          {t("Preparar nova build", "Prepare new build")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const BuildDetailsView: React.FC<{
  entry: BuildHistoryEntry;
  profile: BuildProfile;
  onTogglePin: (entry: BuildHistoryEntry) => void;
  onRepeatUploadForEntry: (entry: BuildHistoryEntry) => void;
  onBuildFromCommit: (commitSha: string, branch: string) => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  entry,
  profile,
  onTogglePin,
  onRepeatUploadForEntry,
  onBuildFromCommit,
  onNavigate,
}) => {
  const { t, lang } = useI18n();
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logText, setLogText] = useState<string>("");

  const handleViewOrExportLog = async (exportToFile: boolean) => {
    try {
      const content = await api.readBuildLogFile(entry.logFilePath);
      if (exportToFile) {
        const target = await api.saveJsonFile(
          `build-${entry.buildNumber}-${entry.version}.log.txt`
        );
        if (target) {
          await api.writeTextFile(target.replace(/\.json$/i, ".txt"), content);
        }
      } else {
        setLogText(content);
        setLogModalOpen(true);
      }
    } catch (e) {
      setLogText(
        t(
          `Não foi possível abrir o log (${entry.logFilePath}): ${String(e)}`,
          `Unable to open log (${entry.logFilePath}): ${String(e)}`
        )
      );
      setLogModalOpen(true);
    }
  };

  const isLocalOnlySuccess = entry.status === "success" && !entry.steamUploaded;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={
          isLocalOnlySuccess
            ? t(
                "WORKSPACE   /   HISTÓRICO   /   RESULTADO SOMENTE BUILD",
                "WORKSPACE   /   HISTORY   /   BUILD-ONLY RESULT"
              )
            : t(
                "WORKSPACE   /   HISTÓRICO   /   DETALHES DA BUILD",
                "WORKSPACE   /   HISTORY   /   BUILD DETAILS"
              )
        }
        rightMeta={`${entry.profileName}     ·     ${t(
          "Registro imutável",
          "Immutable record"
        )}`}
        title={
          entry.status === "success"
            ? isLocalOnlySuccess
              ? t(
                  `Build #${entry.buildNumber} pronta para distribuir.`,
                  `Build #${entry.buildNumber} ready to distribute.`
                )
              : t(
                  `Build #${entry.buildNumber} concluída.`,
                  `Build #${entry.buildNumber} completed.`
                )
            : entry.status === "failed"
            ? t(`Build #${entry.buildNumber} falhou.`, `Build #${entry.buildNumber} failed.`)
            : t(
                `Build #${entry.buildNumber} cancelada.`,
                `Build #${entry.buildNumber} cancelled.`
              )
        }
        subtitle={
          isLocalOnlySuccess
            ? t(
                "Pacote disponível localmente. Nenhuma ação foi executada na Steam.",
                "Package ready locally. No Steam action was run."
              )
            : t(
                "Artefatos, origem e distribuição reunidos em um registro permanente.",
                "Artifacts, source, and distribution gathered in a permanent record."
              )
        }
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        {/* Hero Status Banner */}
        <div
          className={`rounded-[12px] border px-[22px] py-[20px] flex items-start justify-between gap-[12px] ${
            entry.status === "success"
              ? "bg-[var(--tint-green)] border-[var(--green)]/30"
              : entry.status === "failed"
              ? "bg-[var(--tint-red)] border-[var(--red)]/30"
              : "bg-[var(--tint-yellow)] border-[var(--yellow)]/30"
          }`}
        >
          <div className="flex flex-col gap-[6px]">
            <span
              className={`text-[11px] font-semibold uppercase ${
                entry.status === "success"
                  ? "text-[var(--green)]"
                  : entry.status === "failed"
                  ? "text-[var(--red)]"
                  : "text-[var(--yellow)]"
              }`}
            >
              {entry.status === "success"
                ? t("✓  PIPELINE CONCLUÍDA", "✓  PIPELINE COMPLETED")
                : entry.status === "failed"
                ? t("✕  EXECUÇÃO INTERROMPIDA COM ERRO", "✕  EXECUTION FAILED")
                : t("■  EXECUÇÃO CANCELADA", "■  EXECUTION CANCELLED")}
            </span>
            <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              {entry.steamUploaded && entry.steamBranch
                ? t(
                    `${entry.version} está na ${entry.steamBranch}.`,
                    `${entry.version} is live on ${entry.steamBranch}.`
                  )
                : entry.status === "success"
                ? t(
                    `${entry.version} está pronta na sua máquina.`,
                    `${entry.version} is ready on your machine.`
                  )
                : entry.errorMessage ||
                  t("Execução encerrada antes do término.", "Execution ended early.")}
            </h2>
            <p className="text-[12px] text-[var(--label-secondary)]">
              {t("Etapas executadas", "Executed stages")}:{" "}
              {entry.stagesExecuted.join(" → ") || "—"}
            </p>
          </div>
          <ForgeStatusBadge tone="accent">
            {formatDurationSecs(entry.durationSecs)}
          </ForgeStatusBadge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          {/* Card Left */}
          <ForgeCard className="flex flex-col gap-[10px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Identidade imutável", "Immutable identity")}
            </h3>
            <ForgeKeyValue
              label={t("Execução", "Execution")}
              value={`#${entry.buildNumber} · ${entry.author}`}
            />
            <ForgeKeyValue
              label={t("Data", "Date")}
              value={formatDatePtBr(entry.startedAt, lang)}
            />
            <ForgeKeyValue
              label={t("Origem", "Trigger")}
              value={buildTriggerLabel(entry.trigger, t)}
            />
            <ForgeKeyValue
              label="Commit"
              value={`${entry.gitBranch || "—"} @ ${entry.gitCommit.slice(0, 7) || "—"}`}
            />
            <ForgeKeyValue
              label={t("Engine / configuração", "Engine / config")}
              value={`UE ${entry.engineVersion || "—"} · ${entry.platform} ${entry.configuration}`}
            />
            <ForgeKeyValue
              label={t("Variant de config", "Config variant")}
              value={entry.configVariant || t("Padrão do projeto", "Project default")}
            />
            <ForgeKeyValue
              label={t("Mapas", "Maps")}
              value={
                entry.mapsUsed && entry.mapsUsed.length > 0
                  ? entry.mapsUsed.map((m) => m.split("/").pop()).join(", ")
                  : t("Padrão / Cook All", "Default / Cook All")
              }
            />
          </ForgeCard>

          {/* Card Right */}
          {entry.steamUploaded ? (
            <ForgeCard className="flex flex-col gap-[10px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Distribuição Steam", "Steam distribution")}
              </h3>
              <ForgeKeyValue label="AppID" value={entry.steamAppId || "—"} />
              <ForgeKeyValue
                label={t("BuildID Steam", "Steam BuildID")}
                value={
                  entry.steamBuildId ||
                  t("Registrado no SteamPipe", "Recorded in SteamPipe")
                }
              />
              <ForgeKeyValue
                label={t("Branch ativa", "Active branch")}
                value={
                  entry.steamPreview
                    ? t("Preview dry-run (sem upload)", "Dry-run preview (no upload)")
                    : entry.steamBranch || t("Sem branch ativa", "No active branch")
                }
              />
              <ForgeKeyValue
                label={t("Publicação na loja", "Store release")}
                value={t("Não alterada", "Unchanged")}
              />
              <div className="pt-[2px]">
                <ForgeButton
                  onClick={() => {
                    const url = entry.steamAppId
                      ? `https://partner.steamgames.com/apps/builds/${entry.steamAppId}`
                      : "https://partner.steamgames.com/";
                    void openUrl(url);
                  }}
                >
                  {t("Abrir Steamworks Partner ↗", "Open Steamworks Partner ↗")}
                </ForgeButton>
              </div>
            </ForgeCard>
          ) : (
            <ForgeCard className="flex flex-col gap-[10px] justify-between">
              <div className="flex flex-col gap-[8px]">
                <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                  {t("Distribuição não executada", "Distribution not run")}
                </h3>
                <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                  {t(
                    "Esta execução não enviou artefatos para o SteamPipe. Nenhum depot ou branch foi alterado.",
                    "This run did not upload artifacts to SteamPipe. No depots or branches were changed."
                  )}
                </p>
              </div>
              {entry.outputPath && (
                <div>
                  <ForgeButton
                    variant="primary"
                    onClick={() => onRepeatUploadForEntry(entry)}
                  >
                    {t("Enviar esta build à Steam", "Upload this build to Steam")}
                  </ForgeButton>
                </div>
              )}
            </ForgeCard>
          )}
        </div>

        <BuildLogSummaryCard logPath={entry.logFilePath} />

        {/* Artefatos */}
        <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
          {t("Artefatos desta execução", "Run artifacts")}
        </h3>

        <ForgeCard className="px-[16px] py-[6px]">
          <div className="grid grid-cols-[minmax(160px,1fr)_88px_minmax(125px,auto)_110px] gap-[12px] py-[10px] border-b border-[var(--divider)] text-[10px] text-[var(--label-secondary)] uppercase">
            <span>{t("ARQUIVO / PASTA", "FILE / FOLDER")}</span>
            <span>{t("TAMANHO", "SIZE")}</span>
            <span>{t("ESTADO", "STATE")}</span>
            <span>{t("AÇÃO", "ACTION")}</span>
          </div>

          <div className="divide-y divide-[var(--divider)] text-[12px]">
            {entry.outputPath && (
              <div className="grid grid-cols-[minmax(160px,1fr)_88px_minmax(125px,auto)_110px] gap-[12px] items-center py-[12px]">
                <span className="font-mono-code text-[var(--label-primary)] truncate">
                  {entry.outputPath}
                </span>
                <span className="text-[var(--label-primary)]">
                  {entry.outputSizeBytes > 0
                    ? formatBytes(entry.outputSizeBytes, lang)
                    : t("Removida", "Removed")}
                </span>
                <span className="text-[var(--label-secondary)]">
                  {entry.outputSizeBytes > 0
                    ? entry.pinned
                      ? t("Disponível · Fixada 📌", "Available · Pinned 📌")
                      : t("Disponível localmente", "Available locally")
                    : t("Limpa do disco", "Removed from disk")}
                </span>
                <button
                  type="button"
                  disabled={!entry.outputSizeBytes}
                  onClick={() => void api.openFolderInExplorer(entry.outputPath)}
                  className="text-left font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer disabled:opacity-40"
                >
                  {t("Abrir pasta", "Open folder")}
                </button>
              </div>
            )}

            {entry.zipPath && (
              <div className="grid grid-cols-[minmax(160px,1fr)_88px_minmax(125px,auto)_110px] gap-[12px] items-center py-[12px]">
                <span className="font-mono-code text-[var(--label-primary)] truncate">
                  {entry.zipPath}
                </span>
                <span className="text-[var(--label-primary)]">
                  {t("Arquivo .zip", ".zip archive")}
                </span>
                <span className="text-[var(--label-secondary)]">
                  {t("Arquivo adicional", "Additional archive")}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const parent =
                      entry.zipPath!.replace(/[\\/][^\\/]+$/, "") || entry.outputPath;
                    void api.openFolderInExplorer(parent);
                  }}
                  className="text-left font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
                >
                  {t("Abrir pasta ZIP", "Open ZIP folder")}
                </button>
              </div>
            )}

            <div className="grid grid-cols-[minmax(160px,1fr)_88px_minmax(125px,auto)_110px] gap-[12px] items-center py-[12px]">
              <span className="font-mono-code text-[var(--label-primary)] truncate">
                {entry.logFilePath}
              </span>
              <span className="text-[var(--label-primary)]">
                {t("Log completo", "Full log")}
              </span>
              <span className="text-[var(--label-secondary)]">
                {t("Preservado no histórico", "Preserved in history")}
              </span>
              <div className="flex items-center gap-[10px]">
                <button
                  type="button"
                  onClick={() => void handleViewOrExportLog(false)}
                  className="font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
                >
                  {t("Ler log", "Read log")}
                </button>
                <button
                  type="button"
                  onClick={() => void handleViewOrExportLog(true)}
                  className="font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
                >
                  {t("Exportar", "Export")}
                </button>
              </div>
            </div>
          </div>
        </ForgeCard>

        <div className="flex flex-wrap items-center gap-[10px]">
          {entry.outputPath && (
            <ForgeButton onClick={() => onRepeatUploadForEntry(entry)}>
              {t("Repetir somente upload", "Retry upload only")}
            </ForgeButton>
          )}
          {entry.gitCommit && (
            <ForgeButton
              onClick={() => onBuildFromCommit(entry.gitCommit, entry.gitBranch)}
            >
              {t("Nova build deste commit", "New build from this commit")}
            </ForgeButton>
          )}
          <ForgeButton onClick={() => onTogglePin(entry)}>
            {entry.pinned
              ? t("Desafixar artefatos da limpeza", "Unpin artifacts from cleanup")
              : t("Fixar artefatos contra limpeza", "Pin artifacts from cleanup")}
          </ForgeButton>
        </div>

        {logModalOpen && (
          <ForgeCard className="flex flex-col gap-[8px]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[var(--profile-ink)]">
                {t("LOG GRAVADO", "SAVED LOG")} — #{entry.buildNumber}
              </span>
              <ForgeButton size="sm" onClick={() => setLogModalOpen(false)}>
                {t("Fechar log", "Close log")}
              </ForgeButton>
            </div>
            <pre className="max-h-[260px] overflow-y-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px] font-mono-code text-[11px] leading-[16px] text-[var(--label-primary)] whitespace-pre-wrap break-all">
              {logText}
            </pre>
          </ForgeCard>
        )}
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton onClick={() => onNavigate("history")}>
          {t("Ver histórico", "View history")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("overview")}>
          {t("Voltar ao painel", "Back to dashboard")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

import React, { useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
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
      return h.steamUploaded ? "Concluída →" : "Somente build →";
    }
    if (h.status === "failed") return "Falha →";
    return "Cancelada →";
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
        breadcrumb="WORKSPACE   /   HISTÓRICO DE BUILDS"
        rightMeta={`${profile.name}     ·     Alterações salvas localmente`}
        title="Cada entrega conta uma história."
        subtitle="Filtre, compare e encontre a versão exata, o commit e os logs que precisa."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        {/* 4 Filters */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-[12px]">
          <ForgeFieldLabel label="Buscar">
            <ForgeSearchField
              value={search}
              onChange={setSearch}
              placeholder="Versão, commit ou autor…"
            />
          </ForgeFieldLabel>

          <ForgeFieldLabel label="Resultado">
            <ForgeSelect
              value={resultFilter}
              onChange={(e) =>
                setResultFilter(
                  e.target.value as "all" | "success" | "failed" | "cancelled"
                )
              }
            >
              <option value="all">Todos os resultados</option>
              <option value="success">Concluídas</option>
              <option value="failed">Com falha</option>
              <option value="cancelled">Canceladas</option>
            </ForgeSelect>
          </ForgeFieldLabel>

          <ForgeFieldLabel label="Período">
            <ForgeSelect
              value={periodFilter}
              onChange={(e) =>
                setPeriodFilter(e.target.value as "all" | "7" | "30" | "90")
              }
            >
              <option value="all">Todo o período</option>
              <option value="7">Últimos 7 dias</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
            </ForgeSelect>
          </ForgeFieldLabel>

          <ForgeFieldLabel label="Projeto">
            <ForgeSelect
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
            >
              <option value="all">Todos os perfis</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </ForgeSelect>
          </ForgeFieldLabel>
        </div>

        {/* History Table */}
        <ForgeCard className="px-[16px] py-[6px]">
          <div className="grid grid-cols-[190px_200px_1fr_100px_140px] gap-[12px] py-[10px] border-b border-[var(--divider)] text-[10px] leading-[13px] text-[var(--label-secondary)] uppercase">
            <span>BUILD / VERSÃO</span>
            <span>ORIGEM</span>
            <span>AUTOR / DATA</span>
            <span>DURAÇÃO</span>
            <span>RESULTADO</span>
          </div>

          <div className="max-h-[300px] overflow-y-auto divide-y divide-[var(--divider)]">
            {filtered.map((h) => (
              <div
                key={h.id}
                onClick={() => onSelectEntry(h)}
                className="grid grid-cols-[190px_200px_1fr_100px_140px] gap-[12px] items-center py-[12px] text-[12px] cursor-pointer hover:bg-[var(--fill-tertiary)] -mx-[8px] px-[8px] rounded-[6px] transition-colors"
              >
                <span className="font-medium text-[var(--label-primary)] truncate">
                  #{h.buildNumber} · {h.version}
                  {h.pinned ? " 📌" : ""}
                </span>
                <span className="text-[var(--label-primary)] truncate">
                  {h.gitBranch || "local"} / {h.gitCommit?.slice(0, 7) || "HEAD"}
                </span>
                <span className="text-[var(--label-secondary)] truncate">
                  {h.author} · {formatDatePtBr(h.startedAt)}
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
                Nenhum registro encontrado para os filtros aplicados.
              </p>
            )}
          </div>
        </ForgeCard>

        {/* Bottom 2 storage & history preservation cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px]">
          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[6px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Armazenamento controlado
              </h3>
              <p className="text-[12px] text-[var(--label-secondary)]">
                {localBuildsCount} build(s) local(is) no disco ({diskInfo ? formatBytes(diskInfo.trackedBuildsBytes) : "—"}) ·{" "}
                {pinnedCount} fixada(s) · {diskInfo ? formatBytes(diskInfo.freeBytes) : "—"} livres no volume
              </p>
            </div>
            <div className="flex items-center gap-[8px]">
              <ForgeButton onClick={onOpenCleanupModal}>
                Revisar limpeza…
              </ForgeButton>
              {history.length > 0 && (
                <ForgeButton onClick={onClearHistory}>Limpar registros</ForgeButton>
              )}
            </div>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px] justify-between">
            <div className="flex flex-col gap-[6px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Sem arquivos não significa sem registro
              </h3>
              <p className="text-[12px] text-[var(--label-secondary)]">
                Registros, SHA, autor, logs e BuildID Steam permanecem disponíveis após a limpeza dos artefatos.
              </p>
            </div>
            <div>
              {latestEntry && (
                <ForgeButton onClick={() => onSelectEntry(latestEntry)}>
                  Abrir build #{latestEntry.buildNumber}
                </ForgeButton>
              )}
            </div>
          </ForgeCard>
        </div>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton disabled={filtered.length === 0} onClick={onExportCsv}>
          Exportar histórico CSV
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("source")}>
          Preparar nova build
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
      setLogText(`Não foi possível abrir o log (${entry.logFilePath}): ${String(e)}`);
      setLogModalOpen(true);
    }
  };

  const isLocalOnlySuccess = entry.status === "success" && !entry.steamUploaded;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={
          isLocalOnlySuccess
            ? "WORKSPACE   /   HISTÓRICO   /   RESULTADO SOMENTE BUILD"
            : "WORKSPACE   /   HISTÓRICO   /   DETALHES DA BUILD"
        }
        rightMeta={`${entry.profileName}     ·     Registro imutável`}
        title={
          entry.status === "success"
            ? isLocalOnlySuccess
              ? `Build #${entry.buildNumber} pronta para distribuir.`
              : `Build #${entry.buildNumber} concluída.`
            : entry.status === "failed"
            ? `Build #${entry.buildNumber} falhou.`
            : `Build #${entry.buildNumber} cancelada.`
        }
        subtitle={
          isLocalOnlySuccess
            ? "Pacote disponível localmente. Nenhuma ação foi executada na Steam."
            : "Artefatos, origem e distribuição reunidos em um registro permanente."
        }
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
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
                ? "✓  PIPELINE CONCLUÍDA"
                : entry.status === "failed"
                ? "✕  EXECUÇÃO INTERROMPIDA COM ERRO"
                : "■  EXECUÇÃO CANCELADA"}
            </span>
            <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              {entry.steamUploaded && entry.steamBranch
                ? `${entry.version} está na ${entry.steamBranch}.`
                : entry.status === "success"
                ? `${entry.version} está pronta na sua máquina.`
                : entry.errorMessage || "Execução encerrada antes do término."}
            </h2>
            <p className="text-[12px] text-[var(--label-secondary)]">
              Etapas executadas: {entry.stagesExecuted.join(" → ") || "—"}
            </p>
          </div>
          <ForgeStatusBadge tone="accent">
            {formatDurationSecs(entry.durationSecs)}
          </ForgeStatusBadge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          {/* Card Left: Identidade */}
          <ForgeCard className="flex flex-col gap-[10px]">
            <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              Identidade imutável
            </h3>
            <ForgeKeyValue
              label="Execução"
              value={`#${entry.buildNumber} · ${entry.author}`}
            />
            <ForgeKeyValue label="Data" value={formatDatePtBr(entry.startedAt)} />
            <ForgeKeyValue
              label="Commit"
              value={`${entry.gitBranch || "—"} @ ${entry.gitCommit.slice(0, 7) || "—"}`}
            />
            <ForgeKeyValue
              label="Engine / configuração"
              value={`UE ${entry.engineVersion || "—"} · ${entry.platform} ${entry.configuration}`}
            />
            <ForgeKeyValue
              label="Mapas"
              value={
                entry.mapsUsed && entry.mapsUsed.length > 0
                  ? entry.mapsUsed.map((m) => m.split("/").pop()).join(", ")
                  : "Padrão / Cook All"
              }
            />
          </ForgeCard>

          {/* Card Right: Steam or Local Only (screen 12 vs screen 25) */}
          {entry.steamUploaded ? (
            <ForgeCard className="flex flex-col gap-[10px]">
              <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Distribuição Steam
              </h3>
              <ForgeKeyValue label="AppID" value={entry.steamAppId || "—"} />
              <ForgeKeyValue
                label="BuildID Steam"
                value={entry.steamBuildId || "Registrado no SteamPipe"}
              />
              <ForgeKeyValue
                label="Branch ativa"
                value={
                  entry.steamPreview
                    ? "Preview dry-run (sem upload)"
                    : entry.steamBranch || "Sem branch ativa"
                }
              />
              <ForgeKeyValue label="Publicação na loja" value="Não alterada" />
              <div className="pt-[2px]">
                <ForgeButton
                  onClick={() => {
                    const url = entry.steamAppId
                      ? `https://partner.steamgames.com/apps/builds/${entry.steamAppId}`
                      : "https://partner.steamgames.com/";
                    void openUrl(url);
                  }}
                >
                  Abrir Steamworks Partner ↗
                </ForgeButton>
              </div>
            </ForgeCard>
          ) : (
            <ForgeCard className="flex flex-col gap-[10px] justify-between">
              <div className="flex flex-col gap-[8px]">
                <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                  Distribuição não executada
                </h3>
                <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                  Esta execução não enviou artefatos para o SteamPipe. Nenhum depot ou branch foi alterado.
                </p>
              </div>
              {entry.outputPath && (
                <div>
                  <ForgeButton
                    variant="primary"
                    onClick={() => onRepeatUploadForEntry(entry)}
                  >
                    Enviar esta build à Steam
                  </ForgeButton>
                </div>
              )}
            </ForgeCard>
          )}
        </div>

        {/* Artefatos */}
        <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
          Artefatos desta execução
        </h3>

        <ForgeCard className="px-[16px] py-[6px]">
          <div className="grid grid-cols-[1fr_110px_190px_130px] gap-[12px] py-[10px] border-b border-[var(--divider)] text-[10px] text-[var(--label-secondary)] uppercase">
            <span>ARQUIVO / PASTA</span>
            <span>TAMANHO</span>
            <span>ESTADO</span>
            <span>AÇÃO</span>
          </div>

          <div className="divide-y divide-[var(--divider)] text-[12px]">
            {entry.outputPath && (
              <div className="grid grid-cols-[1fr_110px_190px_130px] gap-[12px] items-center py-[12px]">
                <span className="font-mono-code text-[var(--label-primary)] truncate">
                  {entry.outputPath}
                </span>
                <span className="text-[var(--label-primary)]">
                  {entry.outputSizeBytes > 0 ? formatBytes(entry.outputSizeBytes) : "Removida"}
                </span>
                <span className="text-[var(--label-secondary)]">
                  {entry.outputSizeBytes > 0
                    ? entry.pinned
                      ? "Disponível · Fixada 📌"
                      : "Disponível localmente"
                    : "Limpa do disco"}
                </span>
                <button
                  type="button"
                  disabled={!entry.outputSizeBytes}
                  onClick={() => void api.openFolderInExplorer(entry.outputPath)}
                  className="text-left font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer disabled:opacity-40"
                >
                  Abrir pasta
                </button>
              </div>
            )}

            {entry.zipPath && (
              <div className="grid grid-cols-[1fr_110px_190px_130px] gap-[12px] items-center py-[12px]">
                <span className="font-mono-code text-[var(--label-primary)] truncate">
                  {entry.zipPath}
                </span>
                <span className="text-[var(--label-primary)]">Arquivo .zip</span>
                <span className="text-[var(--label-secondary)]">Arquivo adicional</span>
                <button
                  type="button"
                  onClick={() => {
                    const parent =
                      entry.zipPath!.replace(/[\\/][^\\/]+$/, "") || entry.outputPath;
                    void api.openFolderInExplorer(parent);
                  }}
                  className="text-left font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
                >
                  Abrir pasta ZIP
                </button>
              </div>
            )}

            <div className="grid grid-cols-[1fr_110px_190px_130px] gap-[12px] items-center py-[12px]">
              <span className="font-mono-code text-[var(--label-primary)] truncate">
                {entry.logFilePath}
              </span>
              <span className="text-[var(--label-primary)]">Log completo</span>
              <span className="text-[var(--label-secondary)]">Preservado no histórico</span>
              <div className="flex items-center gap-[10px]">
                <button
                  type="button"
                  onClick={() => void handleViewOrExportLog(false)}
                  className="font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
                >
                  Ler log
                </button>
                <button
                  type="button"
                  onClick={() => void handleViewOrExportLog(true)}
                  className="font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
                >
                  Exportar
                </button>
              </div>
            </div>
          </div>
        </ForgeCard>

        <div className="flex flex-wrap items-center gap-[10px]">
          {entry.outputPath && (
            <ForgeButton onClick={() => onRepeatUploadForEntry(entry)}>
              Repetir somente upload
            </ForgeButton>
          )}
          {entry.gitCommit && (
            <ForgeButton
              onClick={() => onBuildFromCommit(entry.gitCommit, entry.gitBranch)}
            >
              Nova build deste commit
            </ForgeButton>
          )}
          <ForgeButton onClick={() => onTogglePin(entry)}>
            {entry.pinned
              ? "Desafixar artefatos da limpeza"
              : "Fixar artefatos contra limpeza"}
          </ForgeButton>
        </div>

        {logModalOpen && (
          <ForgeCard className="flex flex-col gap-[8px]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[var(--profile-ink)]">
                LOG GRAVADO — #{entry.buildNumber}
              </span>
              <ForgeButton size="sm" onClick={() => setLogModalOpen(false)}>
                Fechar log
              </ForgeButton>
            </div>
            <pre className="max-h-[260px] overflow-y-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[12px] font-mono-code text-[11px] leading-[16px] text-[var(--label-primary)] whitespace-pre-wrap break-all">
              {logText}
            </pre>
          </ForgeCard>
        )}
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton onClick={() => onNavigate("history")}>Ver histórico</ForgeButton>
        <ForgeButton variant="primary" onClick={() => onNavigate("overview")}>
          Voltar ao painel
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

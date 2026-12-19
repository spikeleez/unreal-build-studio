import React, { useMemo } from "react";
import { Download, FolderOpen, History, RotateCcw, Save, Terminal, Upload } from "lucide-react";
import { api } from "../../api/tauri";
import { ForgeButton, ForgeKeyValue, ForgeStatusBadge } from "../ForgeUI";
import { useI18n } from "../../i18n";
import type {
  BuildHistoryEntry,
  BuildProfile,
  EngineInstallation,
  GitRepoStatus,
  ProjectInspection,
  SteamSdkInfo,
} from "../../types/models";
import {
  formatBytes,
  formatDatePtBr,
  formatDurationSecs,
  resolveEngineForProfile,
  resolveTargetBranchDisplay,
  resolveTargetCommitDisplay,
} from "../../utils/format";
import {
  formatConfigurationsLabel,
  getSelectedConfigurations,
} from "../../utils/buildConfigurations";
import { computeSmartVersionSummary } from "../../utils/smartVersioning";

export interface ProjectInfoPanelProps {
  profile: BuildProfile;
  engines: EngineInstallation[];
  inspection: ProjectInspection | null;
  gitStatus: GitRepoStatus | null;
  sdkInfo: SteamSdkInfo | null;
  history: BuildHistoryEntry[];
  onOpenBuildDetails: (entry: BuildHistoryEntry) => void;
  onOpenHistoryScreen: () => void;
  onExportConfig: (profile: BuildProfile) => void;
  onImportConfig: () => Promise<void>;
  onSaveToRepo: (profile: BuildProfile) => Promise<void>;
  onResetToRepo: (profile: BuildProfile) => Promise<void>;
  onShowToast: (msg: string) => void;
}

export const ProjectInfoPanel: React.FC<ProjectInfoPanelProps> = ({
  profile,
  engines,
  inspection,
  gitStatus,
  sdkInfo,
  history,
  onOpenBuildDetails,
  onOpenHistoryScreen,
  onExportConfig,
  onImportConfig,
  onSaveToRepo,
  onResetToRepo,
  onShowToast,
}) => {
  const { t, lang } = useI18n();
  const matchedEngine = useMemo(
    () => resolveEngineForProfile(profile, engines, inspection?.engineAssociation || ""),
    [profile, engines, inspection?.engineAssociation]
  );
  const summary = useMemo(
    () => computeSmartVersionSummary(profile, history),
    [profile, history]
  );
  const lastBuild = summary.recentProfileBuilds[0] ?? null;
  const activeBranch = resolveTargetBranchDisplay(profile, gitStatus);
  const shortSha = resolveTargetCommitDisplay(profile, gitStatus);

  const handleOpenBuildArtifact = async (outputPath: string, zipPath?: string | null) => {
    const primary = outputPath.trim();
    const fallbackZip = zipPath?.trim() || "";
    if (!primary && !fallbackZip) return;
    try {
      await api.openFolderInExplorer(primary || fallbackZip);
    } catch (e) {
      if (fallbackZip && fallbackZip !== primary) {
        try {
          await api.openFolderInExplorer(fallbackZip);
          return;
        } catch (zipErr) {
          onShowToast(String(zipErr));
          return;
        }
      }
      onShowToast(String(e));
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px] items-start">
      {/* Left: Last Build Information */}
      <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[12px]">
        <div className="flex items-center justify-between gap-[8px]">
          <h3 className="text-[14px] font-semibold text-[var(--label-primary)] m-0">
            {t("Informações da Última Build", "Last Build Information")}
          </h3>
          {lastBuild ? (
            <ForgeStatusBadge
              tone={
                lastBuild.status === "success"
                  ? "green"
                  : lastBuild.status === "failed"
                  ? "red"
                  : "yellow"
              }
              className="font-mono-code"
            >
              ● #{lastBuild.buildNumber}{" "}
              {lastBuild.status === "success"
                ? t("Sucesso", "Success")
                : lastBuild.status === "failed"
                ? t("Falha", "Failed")
                : t("Cancelada", "Cancelled")}
            </ForgeStatusBadge>
          ) : (
            <ForgeStatusBadge tone="neutral">
              {t("Nenhuma build ainda", "No builds yet")}
            </ForgeStatusBadge>
          )}
        </div>

        {lastBuild ? (
          <>
            <div className="flex flex-col gap-[6px]">
              <ForgeKeyValue
                label={t("Versão gerada", "Generated version")}
                value={`v${lastBuild.version} (#${lastBuild.buildNumber})`}
                valueClassName="font-mono-code text-[var(--profile-ink)]"
              />
              <ForgeKeyValue
                label={t("Plataforma / Config", "Platform / Config")}
                value={`${lastBuild.platform} · ${lastBuild.configuration}`}
              />
              <ForgeKeyValue
                label={t("Branch / Commit", "Branch / Commit")}
                value={`${lastBuild.gitBranch || "—"} @ ${
                  lastBuild.gitCommit ? lastBuild.gitCommit.slice(0, 7) : "local"
                }`}
                valueClassName="font-mono-code text-[var(--label-primary)]"
              />
              <ForgeKeyValue
                label={t("Duração / Tamanho", "Duration / Size")}
                value={`${formatDurationSecs(lastBuild.durationSecs)} · ${formatBytes(
                  lastBuild.outputSizeBytes,
                  lang
                )}`}
                valueClassName="font-mono-code text-[var(--label-primary)]"
              />
              <ForgeKeyValue
                label="Steam BuildID"
                value={
                  lastBuild.steamUploaded
                    ? `${lastBuild.steamBuildId || "OK"}${
                        lastBuild.steamBranch ? ` (${lastBuild.steamBranch})` : ""
                      }`
                    : t("Build local (sem envio Steam)", "Local build (no Steam upload)")
                }
                valueClassName={
                  lastBuild.steamUploaded
                    ? "font-mono-code text-[var(--green)]"
                    : "text-[var(--label-secondary)]"
                }
              />
              <ForgeKeyValue
                label={t("Responsável / Data", "Author / Date")}
                value={`${lastBuild.author || "—"} · ${formatDatePtBr(lastBuild.startedAt, lang)}`}
                valueClassName="text-[var(--label-secondary)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-[8px] pt-[6px] border-t border-[var(--divider)]">
              {(lastBuild.outputPath || lastBuild.zipPath) && (
                <ForgeButton
                  size="sm"
                  onClick={() => void handleOpenBuildArtifact(lastBuild.outputPath, lastBuild.zipPath)}
                >
                  <FolderOpen className="w-[13.5px] h-[13.5px]" />
                  {t("Abrir Pasta", "Open Folder")}
                </ForgeButton>
              )}
              <ForgeButton size="sm" onClick={() => onOpenBuildDetails(lastBuild)}>
                <Terminal className="w-[13.5px] h-[13.5px]" />
                {t("Ver Log & Detalhes", "View Log & Details")}
              </ForgeButton>
              <ForgeButton size="sm" onClick={onOpenHistoryScreen}>
                <History className="w-[13.5px] h-[13.5px]" />
                {t("Histórico", "History")}
              </ForgeButton>
            </div>
          </>
        ) : (
          <p className="text-[12px] leading-[18px] text-[var(--label-secondary)] m-0">
            {t(
              "Clique em Windows, Android ou Linux no Hub para iniciar a primeira build deste projeto. Assim que concluir, os detalhes completos e logs aparecerão aqui.",
              "Click Windows, Android, or Linux on the Hub to launch the first build for this project. Full details and logs will appear here."
            )}
          </p>
        )}
      </div>

      {/* Right: Pipeline Readiness + Profile Portability */}
      <div className="flex flex-col gap-[12px]">
        <div className="rounded-[13px] border border-[var(--profile-accent)]/30 bg-[var(--profile-tint)]/55 p-[16px] flex flex-col gap-[8px]">
          <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--profile-ink)]">
            {t("AO CLICAR NO ÍCONE DA PLATAFORMA NO HUB", "WHEN CLICKING A PLATFORM ICON ON THE HUB")}
          </span>
          <div className="font-mono-code text-[11.5px] leading-[18px] text-[var(--label-primary)] flex flex-col gap-[3px]">
            <span>
              1. Git Sync ({activeBranch} @ {shortSha})
            </span>
            <span>
              2. {t("Versão", "Version")} v{summary.nextVersion} (#{summary.nextBuildNumber})
            </span>
            <span>
              3. UAT {profile.unrealConfig.platform}{" "}
              {(() => {
                const cfgs = getSelectedConfigurations(profile.unrealConfig);
                const label = formatConfigurationsLabel(cfgs);
                return cfgs.length > 1
                  ? `${label} (${t(`${cfgs.length} em fila`, `${cfgs.length} queued`)})`
                  : label;
              })()}
              {matchedEngine ? ` (UE ${matchedEngine.version})` : ""}
            </span>
            <span>
              4.{" "}
              {profile.outputConfig.createZip ? "ZIP + " : ""}
              {profile.steamConfig.enabledInPipeline
                ? `Steam App ${profile.steamConfig.appId || "—"} (${
                    profile.steamConfig.setLiveBranch || "upload"
                  })`
                : t("Saída local apenas", "Local output only")}
            </span>
          </div>

          <div className="flex flex-wrap gap-[6px] pt-[4px]">
            <ForgeStatusBadge tone={matchedEngine ? "green" : "red"}>
              {matchedEngine ? `● UE ${matchedEngine.version}` : t("● Engine ausente", "● Missing Engine")}
            </ForgeStatusBadge>
            <ForgeStatusBadge
              tone={
                !profile.steamConfig.enabledInPipeline || sdkInfo?.valid ? "green" : "yellow"
              }
            >
              {!profile.steamConfig.enabledInPipeline
                ? t("● Build local", "● Local build")
                : sdkInfo?.valid
                ? t("● Steam SDK OK", "● Steam SDK OK")
                : t("● Validar Steam SDK", "● Check Steam SDK")}
            </ForgeStatusBadge>
          </div>
        </div>

        {/* Profile Portability & Repo Sync */}
        <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[10px]">
          <h3 className="text-[13.5px] font-semibold text-[var(--label-primary)] m-0">
            {t("Perfil Portátil & Repositório", "Portable Profile & Repository")}
          </h3>
          <p className="text-[11.5px] leading-[16px] text-[var(--label-secondary)] m-0">
            {t(
              "Exporte ou salve o padrão no repositório com o estado do versionamento embutido para a equipe continuar na sequência exata.",
              "Export or save repository defaults with the versioning anchor embedded so your team continues in exact sequence."
            )}
          </p>
          <div className="flex flex-wrap items-center gap-[8px]">
            <ForgeButton size="sm" onClick={() => onExportConfig(profile)}>
              <Download className="w-[13.5px] h-[13.5px]" />
              {t("Exportar (.json)", "Export (.json)")}
            </ForgeButton>
            <ForgeButton size="sm" onClick={() => void onImportConfig()}>
              <Upload className="w-[13.5px] h-[13.5px]" />
              {t("Importar (.json)", "Import (.json)")}
            </ForgeButton>
            <ForgeButton size="sm" onClick={() => void onSaveToRepo(profile)}>
              <Save className="w-[13.5px] h-[13.5px]" />
              {t("Salvar no Repo", "Save to Repo")}
            </ForgeButton>
            <ForgeButton size="sm" onClick={() => void onResetToRepo(profile)}>
              <RotateCcw className="w-[13.5px] h-[13.5px]" />
              {t("Restaurar do Repo", "Reset from Repo")}
            </ForgeButton>
          </div>
        </div>
      </div>
    </div>
  );
};

import React from "react";
import { AlertTriangle, FileText, Hammer, Play, Square, Upload } from "lucide-react";
import { useI18n } from "../../i18n";
import type { TrayProfileSummary, TraySnapshot } from "../../types/models";
import type { TrayConfirmAction, TrayRunAction } from "./trayActions";
import { isRunActionAvailable } from "./trayActions";
import { formatDurationClock } from "./trayFormatting";
import { TrayButton } from "./TrayPrimitives";

export const TrayIdleActions: React.FC<{
  snapshot: TraySnapshot | null;
  pendingAction: TrayRunAction | null;
  onAction: (action: TrayRunAction) => void;
}> = ({ snapshot, pendingAction, onAction }) => {
  const { t } = useI18n();
  const busy = pendingAction !== null;
  const canRun = (action: TrayRunAction) => !busy && isRunActionAvailable(action, snapshot);

  return (
    <div className="flex flex-col gap-[6px]">
      <TrayButton
        variant="primary"
        icon={<Play className="w-[12px] h-[12px]" />}
        label={
          pendingAction === "full"
            ? t("Iniciando…", "Starting…")
            : t("Executar pipeline", "Run pipeline")
        }
        disabled={!canRun("full")}
        onClick={() => onAction("full")}
        className="w-full"
      />
      <div className="grid grid-cols-2 gap-[6px]">
        <TrayButton
          icon={<Hammer className="w-[12px] h-[12px]" />}
          label={pendingAction === "build" ? t("Iniciando…", "Starting…") : t("Só build", "Build only")}
          title={t("Gera a build local sem publicar na Steam", "Creates a local build without Steam publish")}
          disabled={!canRun("build")}
          onClick={() => onAction("build")}
        />
        <TrayButton
          icon={<Upload className="w-[12px] h-[12px]" />}
          label={pendingAction === "upload" ? t("Iniciando…", "Starting…") : t("Enviar à Steam", "Send to Steam")}
          title={
            isRunActionAvailable("upload", snapshot)
              ? t("Envia a última build sem recompilar", "Uploads the latest build without recompiling")
              : t("Configure o AppID ou gere uma build primeiro", "Configure AppID or generate a build first")
          }
          disabled={!canRun("upload")}
          onClick={() => onAction("upload")}
        />
      </div>
    </div>
  );
};

export const TrayFailureBanner: React.FC<{
  snapshot: TraySnapshot;
  onViewLog: () => void;
}> = ({ snapshot, onViewLog }) => {
  const { t } = useI18n();
  const buildNumber = snapshot.latestBuildNumber ?? snapshot.activeProfile?.buildNumber ?? 1;
  const stage = snapshot.lastErrorStage ? ` · ${snapshot.lastErrorStage}` : "";

  return (
    <button
      type="button"
      onClick={onViewLog}
      title={snapshot.lastError ?? undefined}
      className="w-full flex items-start gap-[8px] rounded-[9px] bg-[var(--tint-red)] border border-[var(--red)]/20 px-[10px] py-[7px] text-left cursor-pointer hover:brightness-110 transition-all"
    >
      <AlertTriangle className="w-[13px] h-[13px] text-[var(--red)] shrink-0 mt-[1px]" />
      <span className="flex-1 min-w-0 flex flex-col gap-[2px]">
        <span className="text-[12px] leading-[14px] font-semibold text-[var(--red)] truncate">
          {t(`Build #${buildNumber} falhou${stage}`, `Build #${buildNumber} failed${stage}`)}
        </span>
        <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] line-clamp-2">
          {snapshot.lastError}
        </span>
      </span>
      <FileText className="w-[12px] h-[12px] text-[var(--label-secondary)] shrink-0 mt-[1px]" />
    </button>
  );
};

export const TrayRunningPanel: React.FC<{
  snapshot: TraySnapshot;
  elapsedSecs: number;
  onViewLog: () => void;
  onCancel: () => void;
}> = ({ snapshot, elapsedSecs, onViewLog, onCancel }) => {
  const { t } = useI18n();
  const percent = Math.max(0, Math.min(100, Math.round(snapshot.percent ?? 0)));
  const totalStages = Math.max(1, snapshot.totalStages || 1);
  const stageNumber = Math.min(totalStages, Math.max(1, (snapshot.stageIndex ?? 0) + 1));

  return (
    <div className="flex flex-col gap-[8px]">
      <div className="rounded-[9px] bg-[var(--fill-primary)] border border-[var(--divider)] px-[10px] py-[8px] flex flex-col gap-[6px]">
        <div className="flex items-center justify-between gap-[8px]">
          <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-primary)] truncate">
            {snapshot.stage || t("Executando", "Running")}
          </span>
          <span className="text-[11px] leading-[14px] font-mono-code tabular-nums text-[var(--label-secondary)] shrink-0">
            {formatDurationClock(elapsedSecs)}
          </span>
        </div>
        <div className="h-[4px] w-full rounded-full bg-[var(--fill-tertiary)] overflow-hidden">
          <div
            className="h-full rounded-full forge-progress-gradient transition-[width] duration-300"
            style={{ width: `${Math.max(4, percent)}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-[8px] text-[11px] leading-[13px] text-[var(--label-secondary)]">
          <span className="truncate">
            {t(`Etapa ${stageNumber} de ${totalStages}`, `Step ${stageNumber} of ${totalStages}`)}
            {snapshot.message ? ` · ${snapshot.message}` : ""}
          </span>
          <span className="text-[var(--profile-ink)] font-medium tabular-nums shrink-0">{percent}%</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-[6px]">
        <TrayButton
          icon={<FileText className="w-[12px] h-[12px]" />}
          label={t("Ver log", "View log")}
          onClick={onViewLog}
        />
        <TrayButton
          variant="danger"
          icon={<Square className="w-[10px] h-[10px]" />}
          label={t("Cancelar", "Cancel")}
          onClick={onCancel}
        />
      </div>
    </div>
  );
};

interface ConfirmCopy {
  title: string;
  confirmLabel: string;
  variant: "primary" | "danger";
  details: Array<[string, string]>;
  warning: string | null;
}

function useConfirmCopy(
  action: TrayConfirmAction,
  snapshot: TraySnapshot | null,
  profile: TrayProfileSummary | null
): ConfirmCopy {
  const { t } = useI18n();
  const steamBranch = profile?.steamBranchLabel?.trim() || "default";
  const isPublicBranch = steamBranch.toLowerCase() === "default";
  const steamWarning = isPublicBranch
    ? t("Destino: branch pública (default) da Steam.", "Target: Steam public (default) branch.")
    : null;
  const profileName = profile?.name || t("Perfil ativo", "Active profile");

  if (action === "cancel") {
    return {
      title: t("Cancelar a execução atual?", "Cancel the current run?"),
      confirmLabel: t("Cancelar execução", "Cancel run"),
      variant: "danger",
      details: [
        [t("Perfil", "Profile"), profileName],
        [t("Etapa", "Step"), snapshot?.stage || "—"],
      ],
      warning: null,
    };
  }

  if (action === "upload") {
    const build = snapshot?.latestBuildNumber ?? profile?.buildNumber ?? 1;
    const version = snapshot?.latestBuildVersion || profile?.versionLabel || "v1.0.0";
    return {
      title: t("Enviar a última build para a Steam?", "Upload the latest build to Steam?"),
      confirmLabel: t(`Enviar para ${steamBranch}`, `Upload to ${steamBranch}`),
      variant: "primary",
      details: [
        [t("Perfil", "Profile"), profileName],
        [t("Artefato", "Artifact"), `#${build} · ${version}`],
        ["Steam", steamBranch],
      ],
      warning: steamWarning,
    };
  }

  return {
    title: t("Executar a pipeline completa?", "Run the full pipeline?"),
    confirmLabel: t("Executar", "Run"),
    variant: "primary",
    details: [
      [t("Perfil", "Profile"), profileName],
      [t("Versão", "Version"), `#${profile?.buildNumber ?? 1} · ${profile?.versionLabel || "v1.0.0"}`],
      ["Steam", steamBranch],
    ],
    warning: steamWarning,
  };
}

export const TrayConfirmPanel: React.FC<{
  action: TrayConfirmAction;
  snapshot: TraySnapshot | null;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ action, snapshot, onCancel, onConfirm }) => {
  const { t } = useI18n();
  const copy = useConfirmCopy(action, snapshot, snapshot?.activeProfile ?? null);

  return (
    <div className="rounded-[9px] bg-[var(--fill-primary)] border border-[var(--divider)] p-[10px] flex flex-col gap-[8px]">
      <p className="m-0 text-[12px] leading-[15px] font-semibold text-[var(--label-primary)]">{copy.title}</p>
      <dl className="m-0 flex flex-col gap-[3px] text-[11px] leading-[14px]">
        {copy.details.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-[10px]">
            <dt className="text-[var(--label-secondary)] shrink-0">{label}</dt>
            <dd className="m-0 font-medium text-[var(--label-primary)] truncate text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {copy.warning && (
        <p className="m-0 text-[11px] leading-[14px] text-[var(--yellow)]">{copy.warning}</p>
      )}
      <div className="grid grid-cols-2 gap-[6px]">
        <TrayButton label={t("Voltar", "Back")} onClick={onCancel} />
        <TrayButton variant={copy.variant} label={copy.confirmLabel} onClick={onConfirm} />
      </div>
    </div>
  );
};

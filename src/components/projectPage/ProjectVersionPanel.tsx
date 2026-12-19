import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Download, Package, Save, XCircle } from "lucide-react";
import { api } from "../../api/tauri";
import {
  ForgeButton,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeTextField,
} from "../ForgeUI";
import { useI18n } from "../../i18n";
import type {
  BuildHistoryEntry,
  BuildProfile,
  GitRepoStatus,
  SmartIncrementMode,
} from "../../types/models";
import {
  formatDateShortDay,
  resolveTargetBranchDisplay,
  resolveTargetCommitDisplay,
} from "../../utils/format";
import {
  advanceSemverTriplet,
  computeSmartVersionSummary,
  formatVersionFromParts,
} from "../../utils/smartVersioning";

export interface ProjectVersionPanelProps {
  profile: BuildProfile;
  gitStatus: GitRepoStatus | null;
  history: BuildHistoryEntry[];
  onChangeProfile: (updated: BuildProfile) => void;
  onExportConfig: (profile: BuildProfile) => void;
  onSaveToRepo: (profile: BuildProfile) => Promise<void>;
  onShowToast: (msg: string) => void;
}

export const ProjectVersionPanel: React.FC<ProjectVersionPanelProps> = ({
  profile,
  gitStatus,
  history,
  onChangeProfile,
  onExportConfig,
  onSaveToRepo,
  onShowToast,
}) => {
  const { t, lang } = useI18n();
  const vc = profile.versionConfig;
  const [savingRepo, setSavingRepo] = useState(false);
  const [syncingIni, setSyncingIni] = useState(false);

  const summary = useMemo(
    () => computeSmartVersionSummary(profile, history),
    [profile, history]
  );

  // Immutable fallback anchor for brand-new profiles with no build history yet,
  // preventing repeated mode switches from accumulating on top of mutated inputs.
  const initialBaseRef = useRef({
    profileId: profile.id,
    major: vc.major,
    minor: vc.minor,
    patch: vc.patch,
    buildNumber: vc.buildNumber,
  });

  useEffect(() => {
    if (initialBaseRef.current.profileId !== profile.id) {
      initialBaseRef.current = {
        profileId: profile.id,
        major: vc.major,
        minor: vc.minor,
        patch: vc.patch,
        buildNumber: vc.buildNumber,
      };
    }
  }, [profile.id, vc.major, vc.minor, vc.patch, vc.buildNumber]);

  const anchorMajor = summary.lastMajor ?? initialBaseRef.current.major;
  const anchorMinor = summary.lastMinor ?? initialBaseRef.current.minor;
  const anchorPatch = summary.lastPatch ?? initialBaseRef.current.patch;
  const anchorNextBuild =
    summary.lastBuildNumber !== null
      ? summary.lastBuildNumber + 1
      : initialBaseRef.current.buildNumber;

  const activeBranch = resolveTargetBranchDisplay(profile, gitStatus);
  const shortSha = resolveTargetCommitDisplay(profile, gitStatus);
  const fullId = `${summary.nextVersion}+build.${summary.nextBuildNumber}.${shortSha}`;

  const patchVc = (partial: Partial<BuildProfile["versionConfig"]>) => {
    onChangeProfile({
      ...profile,
      versionConfig: { ...vc, ...partial },
    });
  };

  const patchManualField = (partial: Partial<BuildProfile["versionConfig"]>) => {
    if (summary.lastMajor === null) {
      initialBaseRef.current = {
        profileId: profile.id,
        major: partial.major ?? vc.major,
        minor: partial.minor ?? vc.minor,
        patch: partial.patch ?? vc.patch,
        buildNumber: partial.buildNumber ?? vc.buildNumber,
      };
    }
    patchVc(partial);
  };

  const handleSelectMode = (nextMode: SmartIncrementMode) => {
    if (nextMode === "manual") {
      patchVc({
        smartIncrementMode: "manual",
        autoIncrementBuild: false,
        major: anchorMajor,
        minor: anchorMinor,
        patch: anchorPatch,
        buildNumber: anchorNextBuild,
      });
      return;
    }

    const [nm, nmi, np] = advanceSemverTriplet(
      anchorMajor,
      anchorMinor,
      anchorPatch,
      nextMode
    );
    patchVc({
      smartIncrementMode: nextMode,
      autoIncrementBuild: true,
      major: nm,
      minor: nmi,
      patch: np,
      buildNumber: anchorNextBuild,
    });
  };

  const handleSyncIniNow = async () => {
    if (!profile.uprojectPath.trim()) return;
    setSyncingIni(true);
    try {
      const ok = await api.syncVersionIniNow(profile.uprojectPath, summary.nextVersion);
      onShowToast(
        ok
          ? t(
              `DefaultGame.ini atualizado: ProjectVersion=${summary.nextVersion}`,
              `DefaultGame.ini updated: ProjectVersion=${summary.nextVersion}`
            )
          : t(
              "Config/DefaultGame.ini não encontrado neste projeto.",
              "Config/DefaultGame.ini not found in this project."
            )
      );
    } catch (e) {
      onShowToast(String(e));
    } finally {
      setSyncingIni(false);
    }
  };

  const handleSaveRepoNow = async () => {
    setSavingRepo(true);
    try {
      await onSaveToRepo(profile);
    } finally {
      setSavingRepo(false);
    }
  };

  const modeCards: { id: SmartIncrementMode; title: string; preview: string; tooltip: string }[] =
    useMemo(() => {
      const pPatch = advanceSemverTriplet(anchorMajor, anchorMinor, anchorPatch, "auto_patch");
      const pMinor = advanceSemverTriplet(anchorMajor, anchorMinor, anchorPatch, "auto_minor");
      const pMajor = advanceSemverTriplet(anchorMajor, anchorMinor, anchorPatch, "auto_major");

      const fullPatch = formatVersionFromParts(vc, pPatch[0], pPatch[1], pPatch[2], anchorNextBuild);
      const fullMinor = formatVersionFromParts(vc, pMinor[0], pMinor[1], pMinor[2], anchorNextBuild);
      const fullMajor = formatVersionFromParts(vc, pMajor[0], pMajor[1], pMajor[2], anchorNextBuild);
      const fullBuildOnly = formatVersionFromParts(
        vc,
        anchorMajor,
        anchorMinor,
        anchorPatch,
        anchorNextBuild
      );

      return [
        {
          id: "auto_patch",
          title: t("Auto Patch", "Auto Patch"),
          preview: `v${pPatch[0]}.${pPatch[1]}.${pPatch[2]}`,
          tooltip: `v${fullPatch} (#${anchorNextBuild})`,
        },
        {
          id: "auto_minor",
          title: t("Auto Minor", "Auto Minor"),
          preview: `v${pMinor[0]}.${pMinor[1]}.${pMinor[2]}`,
          tooltip: `v${fullMinor} (#${anchorNextBuild})`,
        },
        {
          id: "auto_major",
          title: t("Auto Major", "Auto Major"),
          preview: `v${pMajor[0]}.${pMajor[1]}.${pMajor[2]}`,
          tooltip: `v${fullMajor} (#${anchorNextBuild})`,
        },
        {
          id: "build_only",
          title: t("Só Build #", "Build # Only"),
          preview: `v${anchorMajor}.${anchorMinor}.${anchorPatch} #${anchorNextBuild}`,
          tooltip: `v${fullBuildOnly} (#${anchorNextBuild})`,
        },
        {
          id: "manual",
          title: t("Manual", "Manual"),
          preview: t("Fixo", "Manual"),
          tooltip: t("Controle manual de Major, Minor, Patch e Build #", "Manual control of Major, Minor, Patch and Build #"),
        },
      ];
    }, [vc, anchorMajor, anchorMinor, anchorPatch, anchorNextBuild, t]);

  return (
    <div className="flex flex-col gap-[16px]">
      {/* Top Smart Flow Strip: Last Build -> Arrow -> Next Auto Build */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-[12px] items-stretch">
        <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[6px]">
          <div className="flex items-center justify-between gap-[8px]">
            <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--label-tertiary)]">
              {t("ÚLTIMA BUILD REGISTRADA", "LAST RECORDED BUILD")}
            </span>
            <ForgeStatusBadge tone={summary.lastBuildNumber !== null ? "green" : "neutral"}>
              {summary.lastBuildNumber !== null
                ? summary.lastFromImportedLedger
                  ? t("● Perfil importado", "● Imported profile")
                  : t("● Sucesso", "● Success")
                : t("Primeira build", "First build")}
            </ForgeStatusBadge>
          </div>

          <div className="flex items-center gap-[10px] flex-wrap">
            <span className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              {summary.lastVersion ? `v${summary.lastVersion}` : "—"}
            </span>
            {summary.lastBuildNumber !== null && (
              <ForgeStatusBadge tone="neutral" className="font-mono-code">
                Build #{summary.lastBuildNumber}
              </ForgeStatusBadge>
            )}
          </div>

          <p className="text-[11.5px] leading-[16px] text-[var(--label-secondary)] m-0 truncate">
            {summary.lastBuildNumber !== null
              ? [
                  summary.lastPlatform && summary.lastConfiguration
                    ? `${summary.lastPlatform} ${summary.lastConfiguration}`
                    : null,
                  summary.lastCommitSha ? `@ ${summary.lastCommitSha}` : null,
                  summary.lastAuthor || null,
                  summary.lastBuildAtIso ? formatDateShortDay(summary.lastBuildAtIso, lang) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : t(
                  "Nenhuma build concluída ainda — a próxima definirá a âncora inicial.",
                  "No completed builds yet — the next build sets the initial anchor."
                )}
          </p>
        </div>

        <div className="hidden lg:flex flex-col items-center justify-center px-[10px] rounded-[11px] border border-[var(--divider)] bg-[var(--fill-tertiary)] gap-[3px] shrink-0">
          <ArrowRight className="w-[16px] h-[16px] text-[var(--profile-ink)]" />
          <span className="text-[10px] font-semibold text-[var(--profile-ink)] whitespace-nowrap">
            {summary.mode === "auto_patch"
              ? "Auto Patch"
              : summary.mode === "auto_minor"
              ? "Auto Minor"
              : summary.mode === "auto_major"
              ? "Auto Major"
              : summary.mode === "build_only"
              ? "Build #"
              : "Manual"}
          </span>
        </div>

        <div className="rounded-[12px] border border-[var(--profile-accent)]/45 forge-card-highlighted p-[16px] flex flex-col gap-[6px]">
          <div className="flex items-center justify-between gap-[8px]">
            <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--profile-ink)]">
              {t("PRÓXIMA BUILD (AUTO-CALCULADA)", "NEXT BUILD (AUTO-CALCULATED)")}
            </span>
            <ForgeStatusBadge tone="accent">
              {t("Reservada ao iniciar", "Reserved on start")}
            </ForgeStatusBadge>
          </div>

          <div className="flex items-center gap-[10px] flex-wrap">
            <span className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)]">
              v{summary.nextVersion}
            </span>
            <ForgeStatusBadge tone="accent" className="font-mono-code">
              Build #{summary.nextBuildNumber}
            </ForgeStatusBadge>
          </div>

          <p className="text-[11px] leading-[15px] font-mono-code text-[var(--profile-ink)] m-0 truncate">
            {fullId} · {activeBranch}
          </p>
        </div>
      </div>

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-[16px] items-start">
        {/* Left: Increment rules + Portability */}
        <div className="flex flex-col gap-[14px] min-w-0">
          <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[12px]">
            <div className="flex items-center justify-between gap-[8px]">
              <h3 className="text-[13.5px] font-semibold text-[var(--label-primary)] m-0">
                {t("Regra de incremento automático", "Automatic increment rule")}
              </h3>
              <ForgeStatusBadge tone="green">
                {t("Baseado no histórico", "History-driven")}
              </ForgeStatusBadge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-[7px]">
              {modeCards.map((m) => {
                const active = summary.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    title={m.tooltip}
                    onClick={() => handleSelectMode(m.id)}
                    className={`rounded-[9px] border px-[9px] py-[8px] text-left flex flex-col gap-[2px] cursor-pointer transition-colors ${
                      active
                        ? "forge-tab-active"
                        : "border-[var(--divider)] bg-[var(--surface-control)] hover:bg-[var(--surface-control-hover)]"
                    }`}
                  >
                    <span
                      className={`text-[11.5px] font-semibold truncate ${
                        active ? "text-[var(--profile-ink)]" : "text-[var(--label-primary)]"
                      }`}
                    >
                      {m.title}
                    </span>
                    <span className="text-[10px] font-mono-code text-[var(--label-secondary)] truncate">
                      {m.preview}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Numeric SemVer + Build Number fields */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-[8px]">
              <ForgeFieldLabel label="Major">
                <ForgeTextField
                  type="number"
                  min={0}
                  value={vc.major}
                  onChange={(e) =>
                    patchManualField({ major: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </ForgeFieldLabel>
              <ForgeFieldLabel label="Minor">
                <ForgeTextField
                  type="number"
                  min={0}
                  value={vc.minor}
                  onChange={(e) =>
                    patchManualField({ minor: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </ForgeFieldLabel>
              <ForgeFieldLabel label="Patch">
                <ForgeTextField
                  type="number"
                  min={0}
                  value={vc.patch}
                  onChange={(e) =>
                    patchManualField({ patch: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </ForgeFieldLabel>
              <ForgeFieldLabel label={t("Próxima Build #", "Next Build #")}>
                <ForgeTextField
                  type="number"
                  min={1}
                  value={vc.buildNumber}
                  onChange={(e) =>
                    patchManualField({ buildNumber: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
              </ForgeFieldLabel>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
              <ForgeFieldLabel label={t("Canal / pré-lançamento", "Channel / pre-release")}>
                <ForgeSelect
                  value={
                    ["", "dev", "alpha", "beta", "rc.1", "rc.2"].includes(vc.preRelease)
                      ? vc.preRelease
                      : "__custom"
                  }
                  onChange={(e) => {
                    if (e.target.value !== "__custom") patchVc({ preRelease: e.target.value });
                  }}
                >
                  <option value="">{t("Release (sem sufixo)", "Release (no suffix)")}</option>
                  <option value="dev">dev</option>
                  <option value="alpha">alpha</option>
                  <option value="beta">beta</option>
                  <option value="rc.1">rc.1</option>
                  <option value="rc.2">rc.2</option>
                  {!["", "dev", "alpha", "beta", "rc.1", "rc.2"].includes(vc.preRelease) && (
                    <option value="__custom">{vc.preRelease}</option>
                  )}
                </ForgeSelect>
              </ForgeFieldLabel>

              <ForgeFieldLabel label={t("Formato do identificador", "Identifier template")}>
                <ForgeTextField
                  value={vc.versionTemplate}
                  onChange={(e) => patchVc({ versionTemplate: e.target.value })}
                  placeholder="{major}.{minor}.{patch}"
                />
              </ForgeFieldLabel>
            </div>

            <div className="flex flex-col gap-[8px] pt-[2px]">
              <ForgeCheckbox
                checked={vc.skipFailedBuilds !== false}
                onChange={(v) => patchVc({ skipFailedBuilds: v })}
                label={t(
                  "Ignorar builds com falha ou canceladas na sequência de versão",
                  "Skip failed or cancelled builds in the version sequence"
                )}
              />
              <ForgeCheckbox
                checked={vc.syncToDefaultGameIni}
                onChange={(v) => patchVc({ syncToDefaultGameIni: v })}
                label={t(
                  "Sincronizar ProjectVersion no DefaultGame.ini ao iniciar build",
                  "Write ProjectVersion to DefaultGame.ini when starting a build"
                )}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[10px]">
              <ForgeFieldLabel label={t("Descrição SteamPipe", "SteamPipe description")}>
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
                  placeholder={t("Ex.: Ajustes de streaming e localização", "e.g. Streaming and localization fixes")}
                />
              </ForgeFieldLabel>
            </div>
          </div>

          {/* Team Portability Card (versionLedger) */}
          <div className="rounded-[13px] border border-[var(--green)]/30 bg-[var(--tint-green)]/45 p-[16px] flex flex-col gap-[10px]">
            <div className="flex items-center justify-between gap-[8px] flex-wrap">
              <div className="flex items-center gap-[8px]">
                <Package className="w-[15px] h-[15px] text-[var(--green)] shrink-0" />
                <span className="text-[13px] font-bold text-[var(--label-primary)]">
                  {t("Portabilidade em Equipe (Gravado no Perfil)", "Team Portability (Saved in Profile)")}
                </span>
              </div>
              <ForgeStatusBadge tone="green">
                {t("● versionLedger ativo", "● versionLedger active")}
              </ForgeStatusBadge>
            </div>

            <p className="text-[11.5px] leading-[16px] text-[var(--label-secondary)] m-0">
              {t(
                "Ao exportar o perfil (.json) ou salvar no repositório, a âncora da última build vai gravada junto. Quando outra pessoa importar, o app continua exatamente na próxima build sem reiniciar ou colidir.",
                "When exporting the profile (.json) or saving to the repository, the last build anchor is embedded automatically so teammates continue in exact sequence without collisions."
              )}
            </p>

            <div className="rounded-[9px] border border-[var(--divider)] bg-[var(--surface-code)] px-[12px] py-[9px] font-mono-code text-[11px] flex flex-col gap-[2px]">
              <span className="text-[var(--label-tertiary)]">
                {t("Âncora portátil (versionLedger):", "Portable anchor (versionLedger):")}
              </span>
              <span className="text-[var(--green)] break-all">
                {summary.lastBuildNumber !== null
                  ? `lastBuild: #${summary.lastBuildNumber} (v${summary.lastVersion}) · next: #${summary.nextBuildNumber} (v${summary.nextVersion})${
                      summary.lastCommitSha ? ` · sha: ${summary.lastCommitSha}` : ""
                    }`
                  : `next: #${summary.nextBuildNumber} (v${summary.nextVersion}) · ${t(
                      "aguardando 1ª build",
                      "awaiting 1st build"
                    )}`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-[8px]">
              <ForgeButton size="sm" onClick={() => onExportConfig(profile)}>
                <Download className="w-[13.5px] h-[13.5px]" />
                {t("Exportar Perfil (.json com histórico)", "Export Profile (.json with ledger)")}
              </ForgeButton>
              <ForgeButton
                size="sm"
                disabled={savingRepo || !profile.uprojectPath.trim()}
                onClick={() => void handleSaveRepoNow()}
              >
                <Save className="w-[13.5px] h-[13.5px]" />
                {savingRepo
                  ? t("Salvando…", "Saving…")
                  : t("Atualizar Repo JSON", "Update Repo JSON")}
              </ForgeButton>
              <ForgeButton
                size="sm"
                disabled={syncingIni || !profile.uprojectPath.trim()}
                onClick={() => void handleSyncIniNow()}
              >
                {t("Gravar no DefaultGame.ini", "Write DefaultGame.ini")}
              </ForgeButton>
            </div>
          </div>
        </div>

        {/* Right: Recent Sequence Ledger */}
        <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--modal-panel)] p-[16px] flex flex-col gap-[10px] min-w-0">
          <div className="flex items-center justify-between gap-[8px]">
            <h3 className="text-[13.5px] font-semibold text-[var(--label-primary)] m-0">
              {t("Sequência recente do perfil", "Recent profile sequence")}
            </h3>
            <ForgeStatusBadge tone="neutral">
              {t(
                `${summary.recentProfileBuilds.length} registros`,
                `${summary.recentProfileBuilds.length} records`
              )}
            </ForgeStatusBadge>
          </div>

          {/* Next build dashed preview */}
          <div className="rounded-[10px] border border-dashed border-[var(--profile-accent)]/55 bg-[var(--profile-tint)] px-[12px] py-[10px] flex flex-col gap-[3px]">
            <div className="flex items-center justify-between gap-[8px]">
              <span className="font-mono-code text-[12px] font-bold text-[var(--profile-ink)]">
                ◎ #{summary.nextBuildNumber} · v{summary.nextVersion}
              </span>
              <span className="text-[10.5px] font-semibold text-[var(--profile-ink)]">
                {t("Próxima", "Next")}
              </span>
            </div>
            <span className="text-[11px] text-[var(--label-secondary)]">
              {t(
                "Reservada automaticamente ao clicar no ícone da plataforma no Hub",
                "Automatically reserved when clicking a platform icon on the Hub"
              )}
            </span>
          </div>

          {/* Imported anchor row if ahead of local history */}
          {summary.lastFromImportedLedger && summary.lastBuildNumber !== null && (
            <div className="rounded-[10px] border border-[var(--cyan)]/35 bg-[var(--tint-cyan)] px-[12px] py-[9px] flex flex-col gap-[2px]">
              <div className="flex items-center justify-between gap-[8px]">
                <span className="font-mono-code text-[12px] font-bold text-[var(--label-primary)]">
                  ✓ #{summary.lastBuildNumber} · v{summary.lastVersion}
                </span>
                <span className="text-[10.5px] font-semibold text-[var(--cyan)]">
                  {t("Importada", "Imported")}
                </span>
              </div>
              <span className="text-[11px] text-[var(--label-secondary)]">
                {t(
                  "Herdada do versionLedger do perfil/repositório",
                  "Inherited from profile/repo versionLedger"
                )}
                {summary.lastAuthor ? ` · ${summary.lastAuthor}` : ""}
              </span>
            </div>
          )}

          {/* Local history rows */}
          <div className="flex flex-col gap-[7px]">
            {summary.recentProfileBuilds.map((entry) => {
              const ok = entry.status === "success";
              const skipped = !ok && summary.skipFailed;
              return (
                <div
                  key={entry.id}
                  className={`rounded-[10px] border px-[12px] py-[9px] flex flex-col gap-[2px] ${
                    ok
                      ? "border-[var(--divider)] bg-[var(--surface-control)]/70"
                      : "border-[var(--red)]/25 bg-[var(--tint-red)]/45"
                  }`}
                >
                  <div className="flex items-center justify-between gap-[8px]">
                    <span className="inline-flex items-center gap-[6px] font-mono-code text-[12px] font-bold text-[var(--label-primary)]">
                      {ok ? (
                        <CheckCircle2 className="w-[13px] h-[13px] text-[var(--green)] shrink-0" />
                      ) : (
                        <XCircle className="w-[13px] h-[13px] text-[var(--red)] shrink-0" />
                      )}
                      #{entry.buildNumber} · v{entry.version}
                    </span>
                    <span
                      className={`text-[10.5px] font-semibold ${
                        ok ? "text-[var(--green)]" : "text-[var(--red)]"
                      }`}
                    >
                      {ok
                        ? formatDateShortDay(entry.startedAt, lang)
                        : skipped
                        ? t("Ignorada", "Skipped")
                        : t("Falha", "Failed")}
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--label-secondary)] truncate">
                    {entry.platform} {entry.configuration}
                    {entry.author ? ` · ${entry.author}` : ""}
                    {entry.gitCommit ? ` · ${entry.gitCommit.slice(0, 7)}` : ""}
                  </span>
                  {entry.steamBuildId && (
                    <span className="text-[10.5px] font-mono-code text-[var(--label-tertiary)]">
                      Steam BuildID {entry.steamBuildId}
                      {entry.steamBranch ? ` (${entry.steamBranch})` : ""}
                    </span>
                  )}
                </div>
              );
            })}

            {summary.recentProfileBuilds.length === 0 && !summary.lastFromImportedLedger && (
              <div className="rounded-[10px] border border-dashed border-[var(--divider)] p-[14px] text-center text-[11.5px] text-[var(--label-secondary)]">
                {t(
                  "O histórico de builds deste projeto aparecerá aqui automaticamente.",
                  "This project's build sequence will appear here automatically."
                )}
              </div>
            )}
          </div>

          <div className="rounded-[9px] border border-[var(--profile-accent)]/25 bg-[var(--profile-tint)] px-[12px] py-[9px] flex flex-col gap-[2px]">
            <span className="text-[11px] font-semibold text-[var(--profile-ink)]">
              {t("Proteção anti-colisão em equipe", "Team anti-collision protection")}
            </span>
            <span className="text-[11px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "Ao importar um perfil, o app compara o histórico local com o versionLedger importado e continua sempre do maior número.",
                "When importing a profile, the app compares local history with the imported versionLedger and always continues from the highest number."
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

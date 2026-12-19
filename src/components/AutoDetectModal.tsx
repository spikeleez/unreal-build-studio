import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Code2,
  Cpu,
  FolderSearch,
  GitBranch,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { BrandIconUnreal } from "./BrandIcons";
import { ForgeButton, ForgeModal, ForgeStatusBadge } from "./ForgeUI";
import { useI18n } from "../i18n";
import type {
  BuildProfile,
  DiscoveredUnrealProject,
  EngineInstallation,
  GlobalSettings,
} from "../types/models";

import { normalizePathKey } from "../utils/paths";

export interface AutoDetectModalProps {
  open: boolean;
  isFirstRun: boolean;
  scanning: boolean;
  applying: boolean;
  engines: EngineInstallation[];
  discoveredProjects: DiscoveredUnrealProject[];
  existingProfiles: BuildProfile[];
  settings: GlobalSettings;
  onRescan: () => void;
  onClose: () => void;
  onApply: (
    selectedEngineDirs: string[],
    selectedProjects: DiscoveredUnrealProject[]
  ) => Promise<void>;
}

export const AutoDetectModal: React.FC<AutoDetectModalProps> = ({
  open,
  isFirstRun,
  scanning,
  applying,
  engines,
  discoveredProjects,
  existingProfiles,
  settings,
  onRescan,
  onClose,
  onApply,
}) => {
  const { t } = useI18n();

  const hiddenEngineKeys = useMemo(
    () => new Set((settings.hiddenEngines || []).map(normalizePathKey)),
    [settings.hiddenEngines]
  );

  const existingProjectKeys = useMemo(
    () =>
      new Set(
        existingProfiles
          .map((p) => p.uprojectPath.trim())
          .filter(Boolean)
          .map(normalizePathKey)
      ),
    [existingProfiles]
  );

  const addableEngines = useMemo(
    () => engines.filter((e) => hiddenEngineKeys.has(normalizePathKey(e.installDir))),
    [engines, hiddenEngineKeys]
  );

  const addableProjects = useMemo(
    () =>
      discoveredProjects.filter(
        (p) => !existingProjectKeys.has(normalizePathKey(p.uprojectPath))
      ),
    [discoveredProjects, existingProjectKeys]
  );

  const [selectedEngines, setSelectedEngines] = useState<Set<string>>(new Set());
  const [selectedProjects, setSelectedProjects] = useState<Set<string>>(new Set());

  const defaultProjectKeys = useMemo(
    () =>
      addableProjects
        .filter((p) => p.engineKind === "launcher")
        .map((p) => normalizePathKey(p.uprojectPath)),
    [addableProjects]
  );

  // Source-engine projects start unchecked: they are not tied to a launcher install.
  useEffect(() => {
    if (!open || scanning) return;
    setSelectedEngines(new Set(addableEngines.map((e) => normalizePathKey(e.installDir))));
    setSelectedProjects(new Set(defaultProjectKeys));
  }, [open, scanning, addableEngines, defaultProjectKeys]);

  const toggleEngine = (dir: string) => {
    const key = normalizePathKey(dir);
    setSelectedEngines((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleProject = (uprojectPath: string) => {
    const key = normalizePathKey(uprojectPath);
    setSelectedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const totalSelected = selectedEngines.size + selectedProjects.size;

  const handleConfirm = async () => {
    const pickedEngineDirs = addableEngines
      .filter((e) => selectedEngines.has(normalizePathKey(e.installDir)))
      .map((e) => e.installDir);
    const pickedProjects = addableProjects.filter((p) =>
      selectedProjects.has(normalizePathKey(p.uprojectPath))
    );
    await onApply(pickedEngineDirs, pickedProjects);
  };

  return (
    <ForgeModal
      open={open}
      onClose={onClose}
      dismissible={!applying}
      maxWidth="max-w-[760px]"
      footer={
        <div className="w-full flex items-center justify-between gap-[12px]">
          <span className="text-[12px] text-[var(--label-secondary)] min-w-0 truncate">
            {totalSelected > 0
              ? t(
                  `${totalSelected} item(ns) pronto(s) para adicionar ao Hub`,
                  `${totalSelected} item(s) ready to add to Hub`
                )
              : t(
                  "Todos os itens detectados já estão no Hub ou desmarcados.",
                  "All detected items are already in Hub or unchecked."
                )}
          </span>
          <div className="flex items-center gap-[8px] shrink-0">
            <ForgeButton variant="secondary" onClick={onClose} disabled={applying}>
              {isFirstRun ? t("Agora não", "Not now") : t("Fechar", "Close")}
            </ForgeButton>
            <ForgeButton
              variant="primary"
              disabled={scanning || applying || totalSelected === 0}
              onClick={() => void handleConfirm()}
            >
              {applying && <Loader2 className="w-[14px] h-[14px] animate-spin" />}
              {t(`Adicionar ao Hub (${totalSelected})`, `Add to Hub (${totalSelected})`)}
            </ForgeButton>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-[16px]">
        {/* Header */}
        <div className="flex items-start justify-between gap-[12px]">
          <div className="flex items-start gap-[12px] min-w-0">
            <span className="h-[40px] w-[40px] rounded-[12px] forge-tab-active flex items-center justify-center text-[var(--profile-ink)] shrink-0">
              {isFirstRun ? (
                <Sparkles className="w-[19px] h-[19px]" />
              ) : (
                <FolderSearch className="w-[19px] h-[19px]" />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="text-[16px] leading-[21px] font-bold text-[var(--label-primary)] m-0">
                {isFirstRun
                  ? t(
                      "Engines e Projetos detectados no seu PC",
                      "Engines & Projects detected on your PC"
                    )
                  : t(
                      "Detecção automática no PC",
                      "Automatic PC Detection"
                    )}
              </h3>
              <p className="text-[12.5px] leading-[18px] text-[var(--label-secondary)] m-0 pt-[3px]">
                {t(
                  "Selecione quais Unreal Engines e projetos (.uproject) encontrados você deseja adicionar ao Unreal Build Studio agora.",
                  "Choose which detected Unreal Engines and projects (.uproject) you want to add to Unreal Build Studio now."
                )}
              </p>
            </div>
          </div>

          <ForgeButton
            size="sm"
            variant="secondary"
            disabled={scanning || applying}
            onClick={onRescan}
          >
            <RefreshCw className={`w-[13px] h-[13px] ${scanning ? "animate-spin" : ""}`} />
            {t("Reescanear", "Rescan")}
          </ForgeButton>
        </div>

        {scanning ? (
          <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-secondary)] py-[36px] flex flex-col items-center justify-center gap-[10px] text-[var(--label-secondary)]">
            <Loader2 className="w-[22px] h-[22px] animate-spin text-[var(--profile-ink)]" />
            <span className="text-[13px] font-medium text-[var(--label-primary)]">
              {t(
                "Buscando instalações da Unreal Engine e projetos .uproject…",
                "Scanning Unreal Engine installs and .uproject files…"
              )}
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-[14px]">
            {/* Section 1: Engines */}
            <div className="flex flex-col gap-[8px]">
              <div className="flex items-center justify-between gap-[8px]">
                <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--label-secondary)]">
                  {t(
                    `Unreal Engines encontradas (${engines.length})`,
                    `Detected Unreal Engines (${engines.length})`
                  )}
                </span>
                {addableEngines.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedEngines(
                        selectedEngines.size === addableEngines.length
                          ? new Set()
                          : new Set(addableEngines.map((e) => normalizePathKey(e.installDir)))
                      )
                    }
                    className="text-[11.5px] font-medium text-[var(--profile-ink)] hover:underline cursor-pointer"
                  >
                    {selectedEngines.size === addableEngines.length
                      ? t("Desmarcar novas", "Unselect new")
                      : t("Selecionar todas", "Select all")}
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-[6px]">
                {engines.length === 0 ? (
                  <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[14px] py-[12px] text-[12.5px] text-[var(--label-secondary)]">
                    {t(
                      "Nenhuma Unreal Engine encontrada automaticamente. Você pode adicionar uma pasta manualmente pelo botão '+ Adicionar Engine'.",
                      "No Unreal Engine installs were found automatically. You can add one manually with '+ Add Engine'."
                    )}
                  </div>
                ) : (
                  engines.map((eng) => {
                    const key = normalizePathKey(eng.installDir);
                    const alreadyVisible = !hiddenEngineKeys.has(key);
                    const checked = alreadyVisible || selectedEngines.has(key);
                    return (
                      <button
                        key={eng.installDir}
                        type="button"
                        disabled={alreadyVisible}
                        onClick={() => toggleEngine(eng.installDir)}
                        className={`w-full rounded-[11px] border px-[12px] py-[9px] flex items-center justify-between gap-[10px] text-left transition-colors ${
                          alreadyVisible
                            ? "border-[var(--divider)] bg-[var(--fill-tertiary)]/65 opacity-80 cursor-default"
                            : checked
                            ? "border-[var(--profile-accent)]/55 bg-[var(--profile-tint)]/55 cursor-pointer"
                            : "border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)] cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-[10px] min-w-0">
                          <span
                            className={`h-[18px] w-[18px] rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                              checked
                                ? "bg-[var(--profile-accent)] border-[var(--profile-accent)] text-[var(--profile-on-accent)]"
                                : "border-[var(--divider-strong)] bg-[var(--surface-input)]"
                            }`}
                          >
                            {checked && <Check className="w-[12px] h-[12px] stroke-[3]" />}
                          </span>
                          <BrandIconUnreal className="w-[16px] h-[16px] text-[var(--label-primary)] shrink-0" />
                          <div className="flex flex-col min-w-0">
                            <span className="text-[12.5px] font-semibold text-[var(--label-primary)] truncate">
                              {eng.name}
                            </span>
                            <span className="text-[11px] font-mono text-[var(--label-secondary)] truncate">
                              {eng.installDir}
                            </span>
                          </div>
                        </div>
                        {alreadyVisible ? (
                          <ForgeStatusBadge tone="green">
                            {t("Já no Hub", "In Hub")}
                          </ForgeStatusBadge>
                        ) : (
                          <ForgeStatusBadge tone="accent">
                            {t("Restaurar", "Add")}
                          </ForgeStatusBadge>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Section 2: Projects */}
            <div className="flex flex-col gap-[8px]">
              <div className="flex items-center justify-between gap-[8px]">
                <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--label-secondary)]">
                  {t(
                    `Projetos Unreal encontrados (${discoveredProjects.length})`,
                    `Detected Unreal Projects (${discoveredProjects.length})`
                  )}
                </span>
                {addableProjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedProjects(
                        selectedProjects.size === addableProjects.length
                          ? new Set()
                          : new Set(addableProjects.map((p) => normalizePathKey(p.uprojectPath)))
                      )
                    }
                    className="text-[11.5px] font-medium text-[var(--profile-ink)] hover:underline cursor-pointer"
                  >
                    {selectedProjects.size === addableProjects.length
                      ? t("Desmarcar todos", "Unselect all")
                      : t("Selecionar todos", "Select all")}
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-[6px]">
                {discoveredProjects.length === 0 ? (
                  <div className="rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] px-[14px] py-[12px] text-[12.5px] text-[var(--label-secondary)]">
                    {t(
                      "Nenhum arquivo .uproject foi encontrado nas pastas recentes da Unreal. Você pode adicionar qualquer projeto manualmente dentro de cada Engine.",
                      "No .uproject files were found in recent Unreal folders. You can add any project manually inside each Engine."
                    )}
                  </div>
                ) : (
                  discoveredProjects.map((proj) => {
                    const key = normalizePathKey(proj.uprojectPath);
                    const alreadyAdded = existingProjectKeys.has(key);
                    const checked = alreadyAdded || selectedProjects.has(key);
                    return (
                      <button
                        key={proj.uprojectPath}
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => toggleProject(proj.uprojectPath)}
                        className={`w-full rounded-[11px] border px-[12px] py-[9px] flex items-center justify-between gap-[10px] text-left transition-colors ${
                          alreadyAdded
                            ? "border-[var(--divider)] bg-[var(--fill-tertiary)]/65 opacity-80 cursor-default"
                            : checked
                            ? "border-[var(--profile-accent)]/55 bg-[var(--profile-tint)]/55 cursor-pointer"
                            : "border-[var(--divider)] bg-[var(--fill-secondary)] hover:bg-[var(--fill-hover)] cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-[10px] min-w-0">
                          <span
                            className={`h-[18px] w-[18px] rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                              checked
                                ? "bg-[var(--profile-accent)] border-[var(--profile-accent)] text-[var(--profile-on-accent)]"
                                : "border-[var(--divider-strong)] bg-[var(--surface-input)]"
                            }`}
                          >
                            {checked && <Check className="w-[12px] h-[12px] stroke-[3]" />}
                          </span>
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-[6px] flex-wrap">
                              <span className="text-[12.5px] font-semibold text-[var(--label-primary)] truncate">
                                {proj.displayName}
                              </span>
                              {proj.engineKind === "launcher" ? (
                                <span className="px-[6px] py-[1px] rounded-[5px] bg-[var(--fill-primary)] border border-[var(--divider)] text-[10px] font-mono text-[var(--label-secondary)]">
                                  UE {proj.engineAssociation}
                                </span>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-[3px] px-[6px] py-[1px] rounded-[5px] bg-[var(--tint-yellow)] text-[10px] font-semibold text-[var(--yellow)]"
                                  title={t(
                                    "Projeto de engine compilada da Source (GitHub). Ele não está ligado a uma versão da Epic Launcher; escolha a engine depois de adicionar.",
                                    "Project from a source-built engine (GitHub). It is not tied to an Epic Launcher version; pick the engine after adding it."
                                  )}
                                >
                                  <GitBranch className="w-[10px] h-[10px]" />
                                  {t("Source · sem engine específica", "Source · no specific engine")}
                                </span>
                              )}
                              {proj.hasCppSource && (
                                <span className="inline-flex items-center gap-[3px] px-[6px] py-[1px] rounded-[5px] bg-[var(--tint-cyan)] text-[10px] font-semibold text-[var(--cyan)]">
                                  <Cpu className="w-[10px] h-[10px]" />
                                  C++
                                </span>
                              )}
                              {proj.hasRepoConfig && (
                                <span className="inline-flex items-center gap-[3px] px-[6px] py-[1px] rounded-[5px] bg-[var(--tint-green)] text-[10px] font-semibold text-[var(--green)]">
                                  <Code2 className="w-[10px] h-[10px]" />
                                  Repo Config
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-mono text-[var(--label-secondary)] truncate">
                              {proj.uprojectPath}
                            </span>
                          </div>
                        </div>

                        {alreadyAdded ? (
                          <ForgeStatusBadge tone="green">
                            {t("Já no Hub", "In Hub")}
                          </ForgeStatusBadge>
                        ) : (
                          <ForgeStatusBadge tone={checked ? "accent" : "neutral"}>
                            {checked ? t("Selecionado", "Selected") : t("Ignorar", "Skip")}
                          </ForgeStatusBadge>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ForgeModal>
  );
};

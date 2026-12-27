import React, { useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { useI18n } from "../../i18n";
import type {
  BuildProfile,
  DiscoveredUnrealProject,
  EngineInstallation,
} from "../../types/models";
import {
  groupDetectedItems,
  type DetectedEngine,
  type DetectedProject,
} from "../../utils/detectedItems";
import { engineTitle } from "../../utils/format";
import { describeMissingEngine } from "../../utils/missingEngine";
import { BrandIconUnreal } from "../BrandIcons";
import { ForgeCheckRow } from "../ForgeCheckRow";
import { ForgeButton, ForgeModal } from "../ForgeUI";
import { SurfaceRows, SurfaceSection } from "../surface/ForgeSurface";

/** Starts checked, unless its engine is unknown or was removed from the Hub on purpose. */
function isSuggested(item: DetectedProject): boolean {
  return !item.inHub && Boolean(item.engine?.inHub);
}

export interface DetectOnPcModalProps {
  open: boolean;
  scanning: boolean;
  applying: boolean;
  engines: EngineInstallation[];
  hiddenEngines: string[];
  discoveredProjects: DiscoveredUnrealProject[];
  profiles: BuildProfile[];
  onRescan: () => void;
  onClose: () => void;
  onApply: (engineDirs: string[], projects: DiscoveredUnrealProject[]) => Promise<void>;
}

/** Projects and engines found on the PC. What the Hub already has is listed but cannot be picked. */
export const DetectOnPcModal: React.FC<DetectOnPcModalProps> = ({
  open,
  scanning,
  applying,
  engines,
  hiddenEngines,
  discoveredProjects,
  profiles,
  onRescan,
  onClose,
  onApply,
}) => {
  const { t } = useI18n();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const items = useMemo(
    () => groupDetectedItems(engines, hiddenEngines, discoveredProjects, profiles),
    [engines, hiddenEngines, discoveredProjects, profiles]
  );
  const allProjects = useMemo(
    () => [...items.projects, ...items.projectsWithoutEngine],
    [items]
  );
  const addableCount = [...items.engines, ...allProjects].filter((item) => !item.inHub).length;
  const isEmpty = items.engines.length === 0 && allProjects.length === 0;

  useEffect(() => {
    if (!open || scanning) return;
    setSelected(new Set(items.projects.filter(isSuggested).map((item) => item.key)));
  }, [open, scanning, items]);

  const select = (changed: readonly (DetectedEngine | DetectedProject)[], checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      for (const item of changed) {
        if (item.inHub) continue;
        if (!checked) {
          next.delete(item.key);
          continue;
        }
        next.add(item.key);
        // Without its engine the project would land in the Hub unable to build.
        if ("project" in item && item.engine && !item.engine.inHub) next.add(item.engine.key);
      }
      return next;
    });

  const confirm = () =>
    void onApply(
      items.engines
        .filter((item) => selected.has(item.key))
        .map((item) => item.engine.installDir),
      allProjects.filter((item) => selected.has(item.key)).map((item) => item.project)
    );

  const inHubTag = t("Já no Hub", "In the Hub");

  const projectTag = ({ project, engine, inHub }: DetectedProject): string => {
    if (inHub) return inHubTag;
    if (engine) return engineTitle(engine.engine);
    const missing = describeMissingEngine(project.engineAssociation, null);
    return missing.kind === "not_installed"
      ? t(`Pede UE ${missing.version}`, `Needs UE ${missing.version}`)
      : t("Engine compilada", "Source engine");
  };

  const renderSection = <T extends DetectedEngine | DetectedProject>(
    title: string,
    sectionItems: T[],
    renderRow: (item: T) => React.ReactNode,
    hint?: string
  ) => {
    if (sectionItems.length === 0) return null;
    const addable = sectionItems.filter((item) => !item.inHub);
    const allSelected = addable.every((item) => selected.has(item.key));
    return (
      <SurfaceSection
        title={`${title} (${sectionItems.length})`}
        hint={hint}
        action={
          addable.length > 1 && (
            <ForgeButton
              size="sm"
              variant="ghost"
              aria-label={
                allSelected ? t(`Limpar ${title}`, `Clear ${title}`) : t(`Selecionar todos: ${title}`, `Select all: ${title}`)
              }
              onClick={() => select(addable, !allSelected)}
            >
              {allSelected ? t("Limpar", "Clear") : t("Selecionar todos", "Select all")}
            </ForgeButton>
          )
        }
      >
        <SurfaceRows>{sectionItems.map(renderRow)}</SurfaceRows>
      </SurfaceSection>
    );
  };

  const renderEngine = (item: DetectedEngine) => (
    <ForgeCheckRow
      key={item.key}
      title={engineTitle(item.engine)}
      detail={item.engine.installDir}
      tag={item.inHub ? inHubTag : undefined}
      icon={<BrandIconUnreal className="w-[15px] h-[15px]" />}
      checked={item.inHub || selected.has(item.key)}
      disabled={item.inHub || applying}
      onChange={(checked) => select([item], checked)}
    />
  );

  const renderProject = (item: DetectedProject) => (
    <ForgeCheckRow
      key={item.key}
      title={item.project.displayName}
      detail={item.project.uprojectPath}
      tag={projectTag(item)}
      checked={item.inHub || selected.has(item.key)}
      disabled={item.inHub || applying}
      onChange={(checked) => select([item], checked)}
    />
  );

  const title = t("Encontrados neste PC", "Found on this PC");

  return (
    <ForgeModal
      open={open}
      onClose={onClose}
      dismissible={!applying}
      label={title}
      maxWidth="max-w-[640px]"
      footer={
        <>
          <ForgeButton variant="ghost" onClick={onClose} disabled={applying}>
            {t("Fechar", "Close")}
          </ForgeButton>
          {addableCount > 0 && (
            <ForgeButton
              variant="primary"
              disabled={scanning || applying || selected.size === 0}
              onClick={confirm}
            >
              {applying && <Loader2 className="w-[14px] h-[14px] animate-spin" />}
              {t(`Adicionar ${selected.size}`, `Add ${selected.size}`)}
            </ForgeButton>
          )}
        </>
      }
    >
      <div className="flex items-center justify-between gap-[12px]">
        <h2 className="m-0 min-w-0 truncate text-[16px] leading-[21px] font-bold text-[var(--label-primary)]">
          {title}
        </h2>
        <ForgeButton
          size="sm"
          variant="ghost"
          disabled={scanning || applying}
          title={t("Procurar de novo", "Search again")}
          aria-label={t("Procurar de novo", "Search again")}
          onClick={onRescan}
        >
          <RefreshCw className={`w-[14px] h-[14px] ${scanning ? "animate-spin" : ""}`} />
        </ForgeButton>
      </div>

      {isEmpty && (
        <p className="m-0 py-[26px] text-center text-[13px] leading-[18px] text-[var(--label-secondary)]">
          {scanning
            ? t("Procurando engines e projetos…", "Looking for engines and projects…")
            : t("Nenhuma engine ou projeto encontrado.", "No engine or project found.")}
        </p>
      )}
      {renderSection("Engines", items.engines, renderEngine)}
      {renderSection(t("Projetos", "Projects"), items.projects, renderProject)}
      {renderSection(
        t("Projetos sem engine", "Projects without an engine"),
        items.projectsWithoutEngine,
        renderProject,
        t(
          "A engine deles não foi encontrada neste PC. Dá para escolher outra no card.",
          "Their engine was not found on this PC. You can choose another one on the card."
        )
      )}
    </ForgeModal>
  );
};

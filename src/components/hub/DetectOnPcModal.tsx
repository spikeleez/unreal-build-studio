import React, { useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { useI18n } from "../../i18n";
import type {
  BuildProfile,
  DiscoveredUnrealProject,
  EngineInstallation,
} from "../../types/models";
import { enginesNotInHub, projectsNotInHub } from "../../utils/detectedItems";
import { getEngineFolderLabel } from "../../utils/format";
import { normalizePathKey } from "../../utils/paths";
import { countOf } from "../../utils/plural";
import { ForgeButton, ForgeCheckboxMark, ForgeModal } from "../ForgeUI";

interface DetectedItem {
  key: string;
  title: string;
  tag: string;
  path: string;
  /** Starts checked. Not for engines, which were removed on purpose, nor projects without a known engine. */
  suggested: boolean;
}

const DetectedRow: React.FC<{
  item: DetectedItem;
  checked: boolean;
  onToggle: () => void;
}> = ({ item, checked, onToggle }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    onClick={onToggle}
    className="w-full min-h-[52px] px-[14px] py-[8px] flex items-center gap-[12px] text-left cursor-pointer first:rounded-t-[12px] last:rounded-b-[12px] hover:bg-[var(--fill-primary)] transition-colors group"
  >
    <ForgeCheckboxMark checked={checked} />
    <span className="min-w-0 flex-1 flex flex-col gap-[2px]">
      <span className="truncate text-[13px] leading-[17px] font-medium text-[var(--label-primary)]">
        {item.title}
      </span>
      <span
        title={item.path}
        className="truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]"
      >
        {item.path}
      </span>
    </span>
    <span className="shrink-0 text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
      {item.tag}
    </span>
  </button>
);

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

/** Projects and engines found on the PC that are not in the Hub, to add several at once. */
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

  const newProjects = useMemo(
    () => projectsNotInHub(discoveredProjects, profiles),
    [discoveredProjects, profiles]
  );
  const newEngines = useMemo(
    () => enginesNotInHub(engines, hiddenEngines),
    [engines, hiddenEngines]
  );
  const items = useMemo<DetectedItem[]>(
    () => [
      ...newProjects.map((project) => ({
        key: normalizePathKey(project.uprojectPath),
        title: project.displayName,
        tag:
          project.engineKind === "launcher"
            ? `UE ${project.engineAssociation}`
            : t("Engine compilada", "Source engine"),
        path: project.uprojectPath,
        suggested: project.engineKind === "launcher",
      })),
      ...newEngines.map((engine) => ({
        key: normalizePathKey(engine.installDir),
        title: getEngineFolderLabel(engine).replace("_", " "),
        tag: "Engine",
        path: engine.installDir,
        suggested: false,
      })),
    ],
    [newProjects, newEngines, t]
  );

  useEffect(() => {
    if (!open || scanning) return;
    setSelected(new Set(items.filter((item) => item.suggested).map((item) => item.key)));
  }, [open, scanning, items]);

  const toggle = (key: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const confirm = () =>
    void onApply(
      newEngines
        .map((engine) => engine.installDir)
        .filter((dir) => selected.has(normalizePathKey(dir))),
      newProjects.filter((project) => selected.has(normalizePathKey(project.uprojectPath)))
    );

  const alreadyInHub = discoveredProjects.length - newProjects.length;
  const title = t("Encontrados neste PC", "Found on this PC");

  return (
    <ForgeModal
      open={open}
      onClose={onClose}
      dismissible={!applying}
      label={title}
      maxWidth="max-w-[600px]"
      footer={
        <>
          <ForgeButton variant="ghost" onClick={onClose} disabled={applying}>
            {t("Fechar", "Close")}
          </ForgeButton>
          {items.length > 0 && (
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

      {items.length > 0 ? (
        <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] divide-y divide-[var(--divider)]">
          {items.map((item) => (
            <DetectedRow
              key={item.key}
              item={item}
              checked={selected.has(item.key)}
              onToggle={() => toggle(item.key)}
            />
          ))}
        </div>
      ) : (
        <p className="m-0 py-[26px] text-center text-[13px] leading-[18px] text-[var(--label-secondary)]">
          {scanning
            ? t("Procurando engines e projetos…", "Looking for engines and projects…")
            : t("Nada novo para adicionar.", "Nothing new to add.")}
        </p>
      )}

      {!scanning && alreadyInHub > 0 && (
        <p className="m-0 text-[12px] leading-[16px] text-[var(--label-secondary)]">
          {t(
            `${countOf(alreadyInHub, "projeto já está", "projetos já estão")} no Hub.`,
            `${countOf(alreadyInHub, "project is", "projects are")} already in the Hub.`
          )}
        </p>
      )}
    </ForgeModal>
  );
};

import React, { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useProjectName } from "../../app/hooks/useProjectName";
import { ForgeButton, ForgeModal, ForgeSelect } from "../ForgeUI";
import { useI18n } from "../../i18n";
import type { BuildProfile, EngineInstallation } from "../../types/models";
import { configuredProjects } from "../../utils/configuredProjects";
import { getEngineFolderLabel } from "../../utils/format";
import {
  auditHubProjects,
  type ProjectFix,
  type ProjectIssue,
} from "../../utils/projectAudit";

export interface ProjectFixRequest {
  profile: BuildProfile;
  fix: ProjectFix;
}

interface ProjectAuditModalProps {
  open: boolean;
  profiles: readonly BuildProfile[];
  engines: readonly EngineInstallation[];
  onClose: () => void;
  onApply: (requests: ProjectFixRequest[]) => Promise<void>;
}

function encodeFix(fix: ProjectFix): string {
  return fix.kind === "link" ? `link:${fix.engineId}` : fix.kind;
}

function decodeFix(value: string): ProjectFix {
  if (value.startsWith("link:")) return { kind: "link", engineId: value.slice("link:".length) };
  if (value === "remove" || value === "unlink") return { kind: value };
  return { kind: "keep" };
}

async function readAssociations(
  profiles: readonly BuildProfile[]
): Promise<Map<string, string | null>> {
  const entries = await Promise.all(
    configuredProjects(profiles).map(async (p) => {
      try {
        const info = await api.inspectHubProjectQuick(p.uprojectPath);
        return [p.id, info.engineAssociation] as const;
      } catch {
        return [p.id, null] as const;
      }
    })
  );
  return new Map(entries);
}

export const ProjectAuditModal: React.FC<ProjectAuditModalProps> = ({
  open,
  profiles,
  engines,
  onClose,
  onApply,
}) => {
  const { t } = useI18n();
  const projectName = useProjectName();
  const [scanning, setScanning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [issues, setIssues] = useState<ProjectIssue[]>([]);
  const [choices, setChoices] = useState<Record<string, ProjectFix>>({});

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setScanning(true);
    setIssues([]);
    void readAssociations(profiles).then((associations) => {
      if (cancelled) return;
      const found = auditHubProjects({ profiles, engines, associations });
      setIssues(found);
      setChoices(
        Object.fromEntries(found.map((issue) => [issue.profile.id, issue.recommendedFix]))
      );
      setScanning(false);
    });
    return () => {
      cancelled = true;
    };
    // Scans once per opening; edits made while the dialog is open are applied on top of this snapshot.
  }, [open]);

  const requests = useMemo<ProjectFixRequest[]>(
    () =>
      issues
        .map((issue) => ({ profile: issue.profile, fix: choices[issue.profile.id] }))
        .filter((r): r is ProjectFixRequest => Boolean(r.fix) && r.fix.kind !== "keep"),
    [issues, choices]
  );

  const describeIssue = (issue: ProjectIssue): string => {
    const assoc = issue.association || t("vazio", "empty");
    switch (issue.kind) {
      case "missing_file":
        return t(
          "O arquivo foi movido ou apagado, então não dá mais para gerar builds.",
          "The file was moved or deleted, so it can no longer build."
        );
      case "duplicate":
        return t(
          "O mesmo projeto já está no Hub em outro card.",
          "The same project is already in the Hub on another card."
        );
      case "wrong_engine":
        return t(
          `O projeto usa a engine ${assoc}, mas está vinculado a ${
            issue.currentEngine ? getEngineFolderLabel(issue.currentEngine) : "?"
          }.`,
          `The project uses engine ${assoc} but is linked to ${
            issue.currentEngine ? getEngineFolderLabel(issue.currentEngine) : "?"
          }.`
        );
      case "broken_engine_link":
        return t(
          "A engine escolhida para este projeto foi removida do Hub ou desinstalada.",
          "The engine chosen for this project was removed from the Hub or uninstalled."
        );
      case "source_without_engine":
        return t(
          `Projeto de engine compilada da Source (${assoc}) sem engine correspondente no Hub.`,
          `Source-built engine project (${assoc}) with no matching engine in the Hub.`
        );
      case "engine_not_installed":
        return t(
          `O projeto pede a Unreal ${assoc}, que não está no Hub.`,
          `The project asks for Unreal ${assoc}, which is not in the Hub.`
        );
    }
  };

  const fixOptions = (issue: ProjectIssue): { value: string; label: string }[] => {
    const options = [
      { value: "keep", label: t("Manter como está", "Keep as is") },
      { value: "remove", label: t("Remover do Hub", "Remove from Hub") },
    ];
    if (issue.kind !== "missing_file" && issue.kind !== "duplicate") {
      for (const engine of engines) {
        options.push({
          value: `link:${engine.id}`,
          label: t(
            `Mover para ${getEngineFolderLabel(engine)}`,
            `Move to ${getEngineFolderLabel(engine)}`
          ),
        });
      }
      if (issue.profile.engineIdOverride?.trim()) {
        options.push({
          value: "unlink",
          label: t("Usar a engine do .uproject", "Use the .uproject engine"),
        });
      }
    }
    return options;
  };

  const handleApply = async () => {
    setApplying(true);
    try {
      await onApply(requests);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  const title = t("Verificar projetos", "Check projects");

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
          {issues.length > 0 && (
            <ForgeButton
              variant="primary"
              disabled={applying || requests.length === 0}
              onClick={() => void handleApply()}
            >
              {applying && <Loader2 className="w-[14px] h-[14px] animate-spin" />}
              {t(`Corrigir ${requests.length}`, `Fix ${requests.length}`)}
            </ForgeButton>
          )}
        </>
      }
    >
      <h2 className="m-0 text-[16px] leading-[21px] font-bold text-[var(--label-primary)]">
        {title}
      </h2>
      {issues.length === 0 ? (
        <p className="m-0 py-[26px] text-center text-[13px] leading-[18px] text-[var(--label-secondary)]">
          {scanning
            ? t("Lendo os projetos…", "Reading the projects…")
            : t(
                "Tudo certo: cada projeto existe no disco e está na engine correta.",
                "All good: every project exists on disk and is under the right engine."
              )}
        </p>
      ) : (
        <ul className="m-0 p-0 list-none rounded-[13px] border border-[var(--divider)] bg-[var(--fill-tertiary)] divide-y divide-[var(--divider)]">
          {issues.map((issue) => (
            <li
              key={issue.profile.id}
              className="px-[14px] py-[11px] flex flex-wrap items-center gap-x-[14px] gap-y-[8px]"
            >
              <div className="min-w-[220px] flex-1 flex flex-col gap-[2px]">
                <span className="truncate text-[13px] leading-[17px] font-medium text-[var(--label-primary)]">
                  {projectName(issue.profile.id, issue.profile.name)}
                </span>
                <span
                  title={issue.profile.uprojectPath}
                  className="text-[12px] leading-[16px] text-[var(--label-secondary)]"
                >
                  {describeIssue(issue)}
                </span>
              </div>
              <div className="shrink-0 w-[210px]">
                <ForgeSelect
                  aria-label={t(
                    `O que fazer com ${projectName(issue.profile.id, issue.profile.name)}`,
                    `What to do with ${projectName(issue.profile.id, issue.profile.name)}`
                  )}
                  value={encodeFix(choices[issue.profile.id] ?? issue.recommendedFix)}
                  onChange={(e) =>
                    setChoices((prev) => ({
                      ...prev,
                      [issue.profile.id]: decodeFix(e.target.value),
                    }))
                  }
                >
                  {fixOptions(issue).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </ForgeSelect>
              </div>
            </li>
          ))}
        </ul>
      )}
      {issues.length > 0 && (
        <p className="m-0 text-[12px] leading-[17px] text-[var(--label-secondary)]">
          {t(
            "Remover do Hub não apaga nenhum arquivo do projeto.",
            "Removing from the Hub deletes no project files."
          )}
        </p>
      )}
    </ForgeModal>
  );
};

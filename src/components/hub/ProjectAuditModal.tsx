import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, ScanSearch } from "lucide-react";
import { api } from "../../api/tauri";
import { ForgeButton, ForgeModal, ForgeSelect, ForgeStatusBadge } from "../ForgeUI";
import { useI18n } from "../../i18n";
import type { BuildProfile, EngineInstallation } from "../../types/models";
import { getEngineFolderLabel } from "../../utils/format";
import { countOf } from "../../utils/plural";
import {
  auditHubProjects,
  isSameFix,
  type ProjectFix,
  type ProjectIssue,
  type ProjectIssueKind,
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

interface IssueCopy {
  labelPt: string;
  labelEn: string;
  tone: "red" | "yellow" | "neutral";
}

const ISSUE_COPY: Record<ProjectIssueKind, IssueCopy> = {
  missing_file: { labelPt: ".uproject não encontrado", labelEn: ".uproject not found", tone: "red" },
  duplicate: { labelPt: "Duplicado", labelEn: "Duplicate", tone: "red" },
  wrong_engine: { labelPt: "Engine errada", labelEn: "Wrong engine", tone: "yellow" },
  broken_engine_link: {
    labelPt: "Engine vinculada não existe mais",
    labelEn: "Linked engine no longer exists",
    tone: "yellow",
  },
  source_without_engine: {
    labelPt: "Source sem engine",
    labelEn: "Source without engine",
    tone: "yellow",
  },
  engine_not_installed: {
    labelPt: "Versão da engine não instalada",
    labelEn: "Engine version not installed",
    tone: "neutral",
  },
};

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
    profiles
      .filter((p) => p.uprojectPath.trim())
      .map(async (p) => {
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
          "O arquivo foi movido ou apagado. O perfil não consegue mais compilar.",
          "The file was moved or deleted. The profile can no longer build."
        );
      case "duplicate":
        return t(
          "Outro perfil mais antigo já aponta para o mesmo .uproject.",
          "An older profile already points to the same .uproject."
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

  return (
    <ForgeModal
      open={open}
      onClose={onClose}
      dismissible={!applying}
      maxWidth="max-w-[780px]"
      footer={
        <div className="w-full flex items-center justify-between gap-[12px]">
          <span className="text-[12px] text-[var(--label-secondary)] min-w-0 truncate">
            {scanning
              ? t("Lendo os arquivos .uproject…", "Reading .uproject files…")
              : t(
                  countOf(requests.length, "correção selecionada", "correções selecionadas"),
                  `${countOf(requests.length, "fix", "fixes")} selected`
                )}
          </span>
          <div className="flex items-center gap-[8px] shrink-0">
            <ForgeButton variant="secondary" onClick={onClose} disabled={applying}>
              {t("Fechar", "Close")}
            </ForgeButton>
            <ForgeButton
              variant="primary"
              disabled={scanning || applying || requests.length === 0}
              onClick={() => void handleApply()}
            >
              {applying && <Loader2 className="w-[14px] h-[14px] animate-spin" />}
              {t(`Aplicar correções (${requests.length})`, `Apply fixes (${requests.length})`)}
            </ForgeButton>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-[16px]">
        <div className="flex items-start gap-[12px]">
          <span className="h-[40px] w-[40px] rounded-[12px] forge-tab-active flex items-center justify-center text-[var(--profile-ink)] shrink-0">
            <ScanSearch className="w-[19px] h-[19px]" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[16px] leading-[21px] font-bold text-[var(--label-primary)] m-0">
              {t("Verificar projetos do Hub", "Check Hub projects")}
            </h3>
            <p className="text-[12.5px] leading-[18px] text-[var(--label-secondary)] m-0 pt-[3px]">
              {t(
                "Relê cada .uproject e aponta projetos duplicados, apagados do disco ou na engine errada. Remover do Hub não apaga nenhum arquivo do projeto.",
                "Re-reads every .uproject and flags projects that are duplicated, deleted from disk or under the wrong engine. Removing from the Hub deletes no project files."
              )}
            </p>
          </div>
        </div>

        {scanning ? (
          <div className="flex items-center gap-[8px] text-[12.5px] text-[var(--label-secondary)] py-[18px] justify-center">
            <Loader2 className="w-[15px] h-[15px] animate-spin" />
            {t("Verificando…", "Checking…")}
          </div>
        ) : issues.length === 0 ? (
          <div className="flex items-center gap-[8px] text-[13px] text-[var(--green)] py-[18px] justify-center">
            <CheckCircle2 className="w-[16px] h-[16px]" />
            {t(
              "Tudo certo: cada projeto está na engine correta e aparece uma vez só.",
              "All good: every project is under the right engine and listed once."
            )}
          </div>
        ) : (
          <ul className="flex flex-col gap-[8px] m-0 p-0 list-none">
            {issues.map((issue) => {
              const copy = ISSUE_COPY[issue.kind];
              const choice = choices[issue.profile.id] ?? issue.recommendedFix;
              return (
                <li
                  key={issue.profile.id}
                  className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-secondary)] px-[12px] py-[10px] flex items-center gap-[12px] flex-wrap"
                >
                  <div className="flex flex-col gap-[3px] min-w-[240px] flex-1">
                    <div className="flex items-center gap-[8px] flex-wrap">
                      <span className="text-[13px] font-semibold text-[var(--label-primary)] truncate max-w-[300px]">
                        {issue.profile.name}
                      </span>
                      <ForgeStatusBadge tone={copy.tone}>{t(copy.labelPt, copy.labelEn)}</ForgeStatusBadge>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--label-tertiary)] truncate">
                      {issue.profile.uprojectPath}
                    </span>
                    <span className="text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
                      {describeIssue(issue)}
                    </span>
                  </div>
                  <ForgeSelect
                    aria-label={t("Ação", "Action")}
                    value={encodeFix(choice)}
                    onChange={(e) =>
                      setChoices((prev) => ({
                        ...prev,
                        [issue.profile.id]: decodeFix(e.target.value),
                      }))
                    }
                    className={`w-[230px] shrink-0 ${
                      isSameFix(choice, issue.recommendedFix) ? "" : "border-[var(--profile-border)]"
                    }`}
                  >
                    {fixOptions(issue).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </ForgeSelect>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ForgeModal>
  );
};

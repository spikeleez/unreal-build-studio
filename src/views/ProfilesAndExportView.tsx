import React, { useState } from "react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type { BuildProfile } from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeFieldLabel,
  ForgeFooterBar,
  ForgeKeyValue,
  ForgePageHeader,
  ForgeStatusBadge,
  ForgeTextField,
  type ScreenId,
} from "../components/ForgeUI";

export const ExportConfigView: React.FC<{
  profile: BuildProfile;
  exportedJson: string;
  onSaveToFile: (fileName: string) => void;
  onSaveToRepo?: () => void;
  onNavigate: (s: ScreenId) => void;
}> = ({ profile, exportedJson, onSaveToFile, onSaveToRepo, onNavigate }) => {
  const { t } = useI18n();
  const defaultFileName = `${
    profile.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "project"
  }.unreal-build.json`;
  const [fileName, setFileName] = useState(defaultFileName);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportedJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "PROJETO   /   EXPORTAR CONFIGURAÇÃO",
          "PROJECT   /   EXPORT CONFIGURATION"
        )}
        rightMeta={`${profile.name}     ·     ${t("JSON portátil", "Portable JSON")}`}
        title={t("Exportar configuração de build.", "Export build configuration.")}
        subtitle={t(
          "Salve no repositório (unreal-build.config.json) para sincronizar o time pelo Git ou exporte um arquivo JSON portátil.",
          "Save to the repository (unreal-build.config.json) to sync via Git or export a standalone portable JSON file."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
              {profile.name}
            </h2>

            <ForgeFieldLabel label={t("Nome sugerido do arquivo", "Suggested filename")}>
              <ForgeTextField
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
              />
            </ForgeFieldLabel>

            <span className="text-[11px] leading-[14px] font-semibold text-[var(--label-secondary)] uppercase pt-[4px]">
              {t("INCLUÍDO NA EXPORTAÇÃO", "INCLUDED IN EXPORT")}
            </span>
            <ForgeKeyValue
              label={t("Origem & Git", "Source & Git")}
              value={t(
                "Branch alvo, estratégia Git e políticas de pull",
                "Target branch, Git sync strategy, and pull policies"
              )}
            />
            <ForgeKeyValue
              label="Unreal Engine"
              value={t(
                "Plataforma, Shipping/Development, mapas e flags UAT/UBT",
                "Platform, Shipping/Development, maps, and UAT/UBT flags"
              )}
            />
            <ForgeKeyValue
              label={t("Saída", "Output")}
              value={t(
                "Padrão de pasta, retenção e opção de ZIP",
                "Folder pattern, retention, and ZIP option"
              )}
            />
            <ForgeKeyValue
              label="Steam"
              value={t(
                "AppID, depots, mapeamentos e branch Set Live",
                "AppID, depots, mappings, and Set Live branch"
              )}
            />

            <ForgeCallout tone="accent">
              {t(
                "Recomendado: salve como unreal-build.config.json dentro do repositório do projeto para que todo o time carregue essa config automaticamente ao abrir o .uproject.",
                "Recommended: save as unreal-build.config.json inside the project repository so everyone auto-loads these settings when scanning the .uproject."
              )}
            </ForgeCallout>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px]">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                {t("Prévia do JSON", "JSON preview")}
              </h2>
              <ForgeButton size="sm" onClick={() => void handleCopy()}>
                {copied ? t("Copiado ✓", "Copied ✓") : t("Copiar JSON", "Copy JSON")}
              </ForgeButton>
            </div>
            <pre className="max-h-[300px] overflow-y-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[16px] font-mono-code text-[11px] leading-[15px] text-[var(--profile-ink)] whitespace-pre-wrap break-all">
              {exportedJson || t("Gerando prévia…", "Generating preview…")}
            </pre>
          </ForgeCard>
        </div>

        <ForgeCard className="flex flex-col gap-[10px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
            {t("Nunca incluído por segurança", "Never included for security")}
          </h3>
          <div className="flex flex-wrap gap-[8px]">
            <ForgeStatusBadge tone="neutral">
              {t("Token GitHub (PAT)", "GitHub Token (PAT)")}
            </ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">
              {t("Usuário & Senha Steam", "Steam Username & Password")}
            </ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">
              {t("Sessão / config.vdf", "Session / config.vdf")}
            </ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">Steam Guard</ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">
              {t("Senha Pak Sign & Caminhos Locais", "Pak Sign Password & Machine Paths")}
            </ForgeStatusBadge>
          </div>
          <p className="text-[12px] text-[var(--label-secondary)] m-0">
            {t(
              "Credenciais permanecem isoladas no cofre DPAPI desta máquina e caminhos locais (como SDK e pasta de builds) não são sobrescritos nos colegas.",
              "Credentials remain isolated in the local DPAPI vault and local paths (SDK/output root) are never overwritten for teammates."
            )}
          </p>
        </ForgeCard>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("EXPORTAÇÃO SEGURA", "SAFE EXPORT")}`}
      >
        <ForgeButton onClick={() => onNavigate("overview")}>
          {t("Voltar ao Hub", "Back to Hub")}
        </ForgeButton>
        {onSaveToRepo && profile.uprojectPath.trim() && (
          <ForgeButton variant="secondary" onClick={onSaveToRepo}>
            {t("Salvar no repositório (unreal-build.config.json)", "Save to repo (unreal-build.config.json)")}
          </ForgeButton>
        )}
        <ForgeButton variant="primary" onClick={() => onSaveToFile(fileName)}>
          {t("Exportar arquivo .json…", "Export .json file…")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

import React, { useMemo, useState } from "react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  BuildHistoryEntry,
  BuildProfile,
  EngineInstallation,
  ProfileAccentColor,
} from "../types/models";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeFieldLabel,
  ForgeFooterBar,
  ForgeKeyValue,
  ForgePageHeader,
  ForgeSearchField,
  ForgeStatusBadge,
  ForgeTextField,
  type ScreenId,
} from "../components/ForgeUI";
import {
  getAccentLabel,
  getAccentMeta,
  PROFILE_ACCENTS,
  resolveEngineForProfile,
} from "../utils/format";

export const ProfilesView: React.FC<{
  profiles: BuildProfile[];
  activeProfile: BuildProfile;
  engines: EngineInstallation[];
  history: BuildHistoryEntry[];
  isRunning: boolean;
  onSelectProfile: (id: string) => void;
  onChangeProfileColor: (profileId: string, color: ProfileAccentColor) => void;
  onNewProfile: () => void;
  onDuplicateProfile: (p: BuildProfile) => void;
  onDeleteProfile: (p: BuildProfile) => void;
  onImportProfileJson: () => void;
  onOpenExportProfile: (p: BuildProfile) => void;
  onNavigate: (s: ScreenId) => void;
}> = ({
  profiles,
  activeProfile,
  engines,
  history,
  isRunning,
  onSelectProfile,
  onChangeProfileColor,
  onNewProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onImportProfileJson,
  onOpenExportProfile,
  onNavigate,
}) => {
  const { t, lang } = useI18n();
  const [search, setSearch] = useState("");
  const [colorEditingProfileId, setColorEditingProfileId] = useState<string | null>(
    activeProfile.id
  );

  const filteredProfiles = useMemo(() => {
    if (!search.trim()) return profiles;
    const q = search.toLowerCase();
    return profiles.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.uprojectPath.toLowerCase().includes(q) ||
        p.unrealConfig.platform.toLowerCase().includes(q)
    );
  }, [profiles, search]);

  const targetColorProfile =
    profiles.find((p) => p.id === colorEditingProfileId) ?? activeProfile;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   PERFIS DE PROJETO",
          "WORKSPACE   /   PROJECT PROFILES"
        )}
        rightMeta={`${activeProfile.name}     ·     ${t(
          "Alterações salvas localmente",
          "Changes saved locally"
        )}`}
        title={t("Um contexto para cada projeto.", "A dedicated context for each project.")}
        subtitle={t(
          "Configurações independentes por jogo/plataforma. Segredos permanecem apenas neste computador.",
          "Independent settings per game or platform. Secrets remain stored only on this computer."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        {/* Search + Actions */}
        <div className="flex flex-wrap items-end gap-[12px]">
          <ForgeFieldLabel label={t("Buscar perfis", "Search profiles")} className="flex-1 min-w-[240px]">
            <ForgeSearchField
              value={search}
              onChange={setSearch}
              placeholder={t("Nome do projeto, caminho ou plataforma…", "Project name, path, or platform…")}
            />
          </ForgeFieldLabel>

          <ForgeButton onClick={onImportProfileJson}>
            {t("Importar JSON", "Import JSON")}
          </ForgeButton>
          <ForgeButton variant="primary" onClick={onNewProfile}>
            {t("Novo perfil", "New profile")}
          </ForgeButton>
        </div>

        {/* Profile Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-[16px]">
          {filteredProfiles.map((p) => {
            const isActive = p.id === activeProfile.id;
            const acc = getAccentMeta(p.accentColor);
            const eng = resolveEngineForProfile(p, engines, "");
            const lastBuild = history.find((h) => h.profileId === p.id);

            return (
              <div
                key={p.id}
                className="rounded-[12px] bg-[var(--fill-primary)] p-[22px] flex flex-col gap-[12px] transition-all"
                style={{
                  border: `1.5px solid ${
                    isActive ? acc.hex : `${acc.hex}55`
                  }`,
                }}
              >
                <div className="flex items-center justify-between gap-[8px]">
                  <div className="flex items-center gap-[8px]">
                    <span
                      className="h-[10px] w-[10px] rounded-full shrink-0"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${acc.hex}, ${acc.hexEnd})`,
                      }}
                    />
                    <span
                      className="text-[12px] leading-[15px] font-semibold"
                      style={{ color: acc.hex }}
                    >
                      {getAccentLabel(p.accentColor, lang)}
                    </span>
                  </div>
                  <ForgeButton
                    size="sm"
                    onClick={() =>
                      setColorEditingProfileId((cur) =>
                        cur === p.id ? null : p.id
                      )
                    }
                  >
                    {t("Cor…", "Color…")}
                  </ForgeButton>
                </div>

                <div className="flex items-center gap-[8px] flex-wrap">
                  <ForgeStatusBadge tone={isActive ? "accent" : "neutral"}>
                    {isActive ? t("Perfil ativo", "Active profile") : t("Configurado", "Configured")}
                  </ForgeStatusBadge>
                  {p.signedBy && (
                    <ForgeStatusBadge tone="neutral">
                      {t(`Por ${p.signedBy}`, `By ${p.signedBy}`)}
                    </ForgeStatusBadge>
                  )}
                </div>

                <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] truncate">
                  {p.name}
                </h2>

                <div className="flex flex-col gap-[2px] text-[12px] text-[var(--label-secondary)]">
                  <span className="truncate">
                    {p.uprojectPath
                      ? p.uprojectPath.split(/[\\/]/).pop()
                      : t("Sem .uproject vinculado", "No .uproject linked")}
                  </span>
                  <span>
                    UE {eng?.version || "auto"} · {p.unrealConfig.platform}{" "}
                    {p.unrealConfig.configuration}
                  </span>
                  <span>
                    {lastBuild
                      ? t(
                          `Última build: ${lastBuild.version} · #${lastBuild.buildNumber}`,
                          `Latest build: ${lastBuild.version} · #${lastBuild.buildNumber}`
                        )
                      : t(
                          `Próxima build: #${p.versionConfig.buildNumber}`,
                          `Next build: #${p.versionConfig.buildNumber}`
                        )}
                  </span>
                </div>

                <div className="flex flex-col gap-[6px] pt-[4px]">
                  <div className="flex items-center gap-[6px]">
                    {!isActive ? (
                      <ForgeButton
                        variant="primary"
                        disabled={isRunning}
                        onClick={() => {
                          onSelectProfile(p.id);
                          onNavigate("overview");
                        }}
                      >
                        {t("Abrir perfil", "Open profile")}
                      </ForgeButton>
                    ) : (
                      <ForgeButton
                        variant="primary"
                        onClick={() => onNavigate("overview")}
                      >
                        {t("Ir ao painel", "Go to dashboard")}
                      </ForgeButton>
                    )}
                    <ForgeButton onClick={() => onOpenExportProfile(p)}>
                      {t("Exportar", "Export")}
                    </ForgeButton>
                  </div>

                  <div className="flex items-center gap-[6px]">
                    <ForgeButton
                      size="sm"
                      onClick={() => onDuplicateProfile(p)}
                    >
                      {t("Duplicar", "Duplicate")}
                    </ForgeButton>
                    {profiles.length > 1 && (
                      <ForgeButton
                        size="sm"
                        disabled={isRunning && isActive}
                        onClick={() => onDeleteProfile(p)}
                      >
                        {t("Excluir", "Delete")}
                      </ForgeButton>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Color swatches bar */}
        {targetColorProfile && (
          <ForgeCard className="flex flex-wrap items-center gap-[12px] py-[14px]">
            <span className="text-[13px] font-semibold text-[var(--label-primary)] w-[170px] shrink-0">
              {t("Cor do perfil", "Profile color")}: {targetColorProfile.name}
            </span>
            <div className="flex flex-wrap items-center gap-[10px]">
              {PROFILE_ACCENTS.map((sw) => {
                const selected =
                  (targetColorProfile.accentColor || "mint") === sw.id;
                return (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() =>
                      onChangeProfileColor(targetColorProfile.id, sw.id)
                    }
                    className="h-[58px] w-[88px] rounded-[12px] bg-[var(--fill-tertiary)] flex flex-col items-center justify-center gap-[6px] cursor-pointer transition-all hover:bg-[var(--fill-primary)]"
                    style={{
                      border: selected
                        ? `2px solid ${sw.hex}`
                        : "1px solid var(--divider)",
                    }}
                  >
                    <span
                      className="h-[15px] w-[15px] rounded-full"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${sw.hex}, ${sw.hexEnd})`,
                      }}
                    />
                    <span className="text-[12px] leading-[15px] font-medium text-[var(--label-primary)]">
                      {getAccentLabel(sw.id, lang)}
                    </span>
                  </button>
                );
              })}
            </div>
          </ForgeCard>
        )}

        {/* Import guidance card */}
        <ForgeCard className="flex flex-col gap-[10px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            {t("Recebeu um perfil de outra pessoa?", "Received a profile from a teammate?")}
          </h3>
          <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
            {t(
              "O JSON importa todas as configurações de build, mapas, UAT e depots SteamPipe. Ao abrir na nova máquina, revise os caminhos locais do projeto, engine, SDK e saída.",
              "The JSON imports all build settings, maps, UAT options, and SteamPipe depots. Once opened on a new workstation, verify the local project, engine, SDK, and output paths."
            )}
          </p>
          <div className="flex flex-wrap gap-[8px]">
            <ForgeStatusBadge tone="neutral">
              {t("Validar schema JSON", "Validate JSON schema")}
            </ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">
              {t("Revisar caminhos locais", "Verify local paths")}
            </ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">
              {t("Autenticar integrações", "Authenticate integrations")}
            </ForgeStatusBadge>
          </div>
        </ForgeCard>

        <ForgeCallout tone="accent">
          {t(
            "Trocar de perfil salva o rascunho atual automaticamente. Durante uma execução ativa, evite editar ou excluir o perfil em uso.",
            "Switching profiles automatically saves your current draft. Avoid editing or deleting the active profile while a pipeline is running."
          )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${activeProfile.name.toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton variant="primary" onClick={() => onNavigate("overview")}>
          {t("Voltar ao projeto ativo", "Back to active project")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

export const ExportProfileView: React.FC<{
  profile: BuildProfile;
  exportedJson: string;
  onSaveToFile: (fileName: string) => void;
  onNavigate: (s: ScreenId) => void;
}> = ({ profile, exportedJson, onSaveToFile, onNavigate }) => {
  const { t } = useI18n();
  const defaultFileName = `${profile.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "profile"}.buildprofile.json`;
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
          "WORKSPACE   /   PERFIS   /   EXPORTAR PERFIL",
          "WORKSPACE   /   PROFILES   /   EXPORT PROFILE"
        )}
        rightMeta={`${profile.name}     ·     ${t("JSON portátil", "Portable JSON")}`}
        title={t("Compartilhe a configuração.", "Share your configuration.")}
        subtitle={t(
          "Um perfil portátil em JSON, sem credenciais nem dados de sessão.",
          "A portable JSON profile with zero credentials or session tokens."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[16px]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {profile.name}
            </h2>

            <ForgeFieldLabel label={t("Nome sugerido do arquivo", "Suggested filename")}>
              <ForgeTextField
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label={t("Compatibilidade", "Compatibility")}>
              <ForgeTextField
                readOnly
                value={t(
                  "Formato do perfil · schemaVersion 1",
                  "Profile format · schemaVersion 1"
                )}
              />
            </ForgeFieldLabel>

            <span className="text-[11px] leading-[14px] font-semibold text-[var(--label-secondary)] uppercase pt-[4px]">
              {t("INCLUÍDO NO ARQUIVO", "INCLUDED IN FILE")}
            </span>
            <ForgeKeyValue
              label={t("Assinatura do autor", "Author signature")}
              value={(() => {
                try {
                  const parsed = JSON.parse(exportedJson) as {
                    exportedBy?: string | null;
                  };
                  return (
                    parsed.exportedBy ||
                    profile.signedBy ||
                    t("Sem assinatura", "Unsigned")
                  );
                } catch {
                  return profile.signedBy || t("Automática", "Automatic");
                }
              })()}
              valueClassName="text-[var(--profile-ink)]"
            />
            <ForgeKeyValue
              label={t("Projeto e origem", "Project & source")}
              value={t(
                "Branch, estratégia Git e políticas",
                "Branch, Git strategy, and policies"
              )}
            />
            <ForgeKeyValue
              label="Build"
              value={t(
                "Engine, mapas e todas flags UAT/UBT",
                "Engine, maps, and all UAT/UBT flags"
              )}
            />
            <ForgeKeyValue
              label={t("Saída", "Output")}
              value={t(
                "Padrão de pasta, retenção e ZIP",
                "Folder pattern, retention, and ZIP"
              )}
            />
            <ForgeKeyValue
              label="Steam"
              value={t(
                "AppID, depots, mapeamentos e branch beta",
                "AppID, depots, mappings, and beta branch"
              )}
            />

            <ForgeCallout tone="accent">
              {t(
                "Quem importar o arquivo poderá ajustar os caminhos locais para o próprio computador antes de rodar a build.",
                "Whoever imports the file can adjust local paths for their own machine before starting a build."
              )}
            </ForgeCallout>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px]">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t("Prévia do perfil", "Profile preview")}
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
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            {t("Nunca são exportados", "Never exported")}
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
              {t("Senha Pak Sign", "Pak Sign Password")}
            </ForgeStatusBadge>
          </div>
          <p className="text-[12px] text-[var(--label-secondary)]">
            {t(
              "Ao importar, os campos sigilosos permanecem vazios e isolados no cofre DPAPI da máquina do usuário.",
              "Upon import, sensitive fields remain empty and isolated in the local machine's DPAPI vault."
            )}
          </p>
        </ForgeCard>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     ${t("EXPORTAÇÃO SEGURA", "SAFE EXPORT")}`}
      >
        <ForgeButton onClick={() => onNavigate("profiles")}>
          {t("Voltar aos perfis", "Back to profiles")}
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onSaveToFile(fileName)}>
          {t("Salvar arquivo .json…", "Save .json file…")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

import React, { useMemo, useState } from "react";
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
        breadcrumb="WORKSPACE   /   PERFIS DE PROJETO"
        rightMeta={`${activeProfile.name}     ·     Alterações salvas localmente`}
        title="Um contexto para cada projeto."
        subtitle="Configurações independentes por jogo/plataforma. Segredos permanecem apenas neste computador."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        {/* Search + Actions */}
        <div className="flex flex-wrap items-end gap-[12px]">
          <ForgeFieldLabel label="Buscar perfis" className="flex-1 min-w-[240px]">
            <ForgeSearchField
              value={search}
              onChange={setSearch}
              placeholder="Nome do projeto, caminho ou plataforma…"
            />
          </ForgeFieldLabel>

          <ForgeButton onClick={onImportProfileJson}>Importar JSON</ForgeButton>
          <ForgeButton variant="primary" onClick={onNewProfile}>
            Novo perfil
          </ForgeButton>
        </div>

        {/* Profile Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-[12px]">
          {filteredProfiles.map((p) => {
            const isActive = p.id === activeProfile.id;
            const acc = getAccentMeta(p.accentColor);
            const eng = resolveEngineForProfile(p, engines, "");
            const lastBuild = history.find((h) => h.profileId === p.id);

            return (
              <div
                key={p.id}
                className="rounded-[12px] bg-[var(--fill-primary)] px-[20px] py-[16px] flex flex-col gap-[10px] transition-all"
                style={{
                  border: `1.5px solid ${
                    isActive ? acc.hex : `${acc.hex}66`
                  }`,
                }}
              >
                <div className="flex items-center justify-between gap-[8px]">
                  <div className="flex items-center gap-[8px]">
                    <span
                      className="h-[10px] w-[10px] rounded-full shrink-0"
                      style={{ backgroundColor: acc.hex }}
                    />
                    <span
                      className="text-[11px] font-semibold"
                      style={{ color: acc.hex }}
                    >
                      {acc.label}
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
                    Cor…
                  </ForgeButton>
                </div>

                <div>
                  <ForgeStatusBadge tone={isActive ? "accent" : "neutral"}>
                    {isActive ? "Perfil ativo" : "Configurado"}
                  </ForgeStatusBadge>
                </div>

                <h2 className="text-[17px] leading-[22px] text-[var(--label-primary)] truncate">
                  {p.name}
                </h2>

                <div className="flex flex-col gap-[2px] text-[12px] text-[var(--label-secondary)]">
                  <span className="truncate">
                    {p.uprojectPath
                      ? p.uprojectPath.split(/[\\/]/).pop()
                      : "Sem .uproject vinculado"}
                  </span>
                  <span>
                    UE {eng?.version || "auto"} · {p.unrealConfig.platform}{" "}
                    {p.unrealConfig.configuration}
                  </span>
                  <span>
                    {lastBuild
                      ? `Última build: ${lastBuild.version} · #${lastBuild.buildNumber}`
                      : `Próxima build: #${p.versionConfig.buildNumber}`}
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
                        Abrir perfil
                      </ForgeButton>
                    ) : (
                      <ForgeButton
                        variant="primary"
                        onClick={() => onNavigate("overview")}
                      >
                        Ir ao painel
                      </ForgeButton>
                    )}
                    <ForgeButton onClick={() => onOpenExportProfile(p)}>
                      Exportar
                    </ForgeButton>
                  </div>

                  <div className="flex items-center gap-[6px]">
                    <ForgeButton
                      size="sm"
                      onClick={() => onDuplicateProfile(p)}
                    >
                      Duplicar
                    </ForgeButton>
                    {profiles.length > 1 && (
                      <ForgeButton
                        size="sm"
                        disabled={isRunning && isActive}
                        onClick={() => onDeleteProfile(p)}
                      >
                        Excluir
                      </ForgeButton>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Cor do perfil (26a/b/c - 8 color swatches bar) */}
        {targetColorProfile && (
          <ForgeCard className="flex flex-wrap items-center gap-[12px] py-[14px]">
            <span className="text-[13px] font-semibold text-[var(--label-primary)] w-[170px] shrink-0">
              Cor do perfil: {targetColorProfile.name}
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
                    className="h-[54px] w-[82px] rounded-[10px] bg-[var(--fill-tertiary)] flex flex-col items-center justify-center gap-[6px] cursor-pointer transition-all hover:bg-[var(--fill-primary)]"
                    style={{
                      border: selected
                        ? `2px solid ${sw.hex}`
                        : "1px solid var(--divider)",
                    }}
                  >
                    <span
                      className="h-[14px] w-[14px] rounded-full"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <span className="text-[11px] font-medium text-[var(--label-primary)]">
                      {sw.label}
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
            Recebeu um perfil de outra pessoa?
          </h3>
          <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
            O JSON importa todas as configurações de build, mapas, UAT e depots SteamPipe. Ao abrir na nova máquina, revise os caminhos locais do projeto, engine, SDK e saída.
          </p>
          <div className="flex flex-wrap gap-[8px]">
            <ForgeStatusBadge tone="neutral">Validar schema JSON</ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">Revisar caminhos locais</ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">Autenticar integrações</ForgeStatusBadge>
          </div>
        </ForgeCard>

        <ForgeCallout tone="accent">
          Trocar de perfil salva o rascunho atual automaticamente. Durante uma execução ativa, evite editar ou excluir o perfil em uso.
        </ForgeCallout>
      </div>

      <ForgeFooterBar
        leftMeta={`${activeProfile.name.toUpperCase()}     ·     PERFIL LOCAL`}
      >
        <ForgeButton variant="primary" onClick={() => onNavigate("overview")}>
          Voltar ao projeto ativo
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
  const defaultFileName = `${profile.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "perfil"}.buildprofile.json`;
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
        breadcrumb="WORKSPACE   /   PERFIS   /   EXPORTAR PERFIL"
        rightMeta={`${profile.name}     ·     JSON portátil`}
        title="Compartilhe a configuração."
        subtitle="Um perfil portátil em JSON, sem credenciais nem dados de sessão."
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-[40px] pb-[28px] flex flex-col gap-[16px]">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px] items-start">
          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {profile.name}
            </h2>

            <ForgeFieldLabel label="Nome sugerido do arquivo">
              <ForgeTextField
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel label="Compatibilidade">
              <ForgeTextField
                readOnly
                value="Formato do perfil · schemaVersion 1"
              />
            </ForgeFieldLabel>

            <span className="text-[10px] text-[var(--label-secondary)] uppercase pt-[4px]">
              INCLUÍDO NO ARQUIVO
            </span>
            <ForgeKeyValue
              label="Projeto e origem"
              value="Branch, estratégia Git e políticas"
            />
            <ForgeKeyValue
              label="Build"
              value="Engine, mapas e todas flags UAT/UBT"
            />
            <ForgeKeyValue
              label="Saída"
              value="Padrão de pasta, retenção e ZIP"
            />
            <ForgeKeyValue
              label="Steam"
              value="AppID, depots, mapeamentos e branch beta"
            />

            <ForgeCallout tone="accent">
              Quem importar o arquivo poderá ajustar os caminhos locais para o próprio computador antes de rodar a build.
            </ForgeCallout>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[10px]">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                Prévia do perfil
              </h2>
              <ForgeButton size="sm" onClick={() => void handleCopy()}>
                {copied ? "Copiado ✓" : "Copiar JSON"}
              </ForgeButton>
            </div>
            <pre className="max-h-[300px] overflow-y-auto rounded-[8px] bg-[var(--surface-code)] border border-[var(--divider)] p-[16px] font-mono-code text-[11px] leading-[15px] text-[var(--profile-ink)] whitespace-pre-wrap break-all">
              {exportedJson || "Gerando prévia…"}
            </pre>
          </ForgeCard>
        </div>

        <ForgeCard className="flex flex-col gap-[10px]">
          <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
            Nunca são exportados
          </h3>
          <div className="flex flex-wrap gap-[8px]">
            <ForgeStatusBadge tone="neutral">Token GitHub (PAT)</ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">Usuário & Senha Steam</ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">Sessão / config.vdf</ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">Steam Guard</ForgeStatusBadge>
            <ForgeStatusBadge tone="neutral">Senha Pak Sign</ForgeStatusBadge>
          </div>
          <p className="text-[12px] text-[var(--label-secondary)]">
            Ao importar, os campos sigilosos permanecem vazios e isolados no cofre DPAPI da máquina do usuário.
          </p>
        </ForgeCard>
      </div>

      <ForgeFooterBar
        leftMeta={`${profile.name.toUpperCase()}     ·     EXPORTAÇÃO SEGURA`}
      >
        <ForgeButton onClick={() => onNavigate("profiles")}>
          Voltar aos perfis
        </ForgeButton>
        <ForgeButton variant="primary" onClick={() => onSaveToFile(fileName)}>
          Salvar arquivo .json…
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

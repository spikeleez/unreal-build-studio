import React from "react";
import { useI18n } from "../i18n";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import type {
  BuildProfile,
  EngineInstallation,
  GitRepoStatus,
  GlobalSettings,
  IdeInstallation,
  ProjectInspection,
} from "../types/models";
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
} from "../components/ForgeUI";
import { resolveEngineForProfile } from "../utils/format";

export const OnboardingView: React.FC<{
  profile: BuildProfile;
  settings: GlobalSettings;
  engines: EngineInstallation[];
  ides: IdeInstallation[];
  inspection: ProjectInspection | null;
  gitStatus: GitRepoStatus | null;
  busy: boolean;
  onChangeProfile: (p: BuildProfile) => void;
  onBrowseUproject: () => void;
  onRescanEnv: () => void;
  onImportProfile: () => void;
  onCompleteOnboarding: () => void;
}> = ({
  profile,
  engines,
  ides,
  inspection,
  gitStatus,
  busy,
  onChangeProfile,
  onBrowseUproject,
  onRescanEnv,
  onImportProfile,
  onCompleteOnboarding,
}) => {
  const { t } = useI18n();
  const activeEngine = resolveEngineForProfile(
    profile,
    engines,
    inspection?.engineAssociation || ""
  );
  const preferredIde =
    ides.find((i) => i.id === profile.preferredIdeId) ?? ides[0] ?? null;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "WORKSPACE   /   PRIMEIRO ACESSO",
          "WORKSPACE   /   FIRST RUN"
        )}
        rightMeta={t("CONFIGURAÇÃO INICIAL", "INITIAL SETUP")}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        <div className="flex items-center gap-[10px]">
          <ForgeStatusBadge tone="accent">
            {t("01 \u00a0 Projeto", "01 \u00a0 Project")}
          </ForgeStatusBadge>
          <ForgeStatusBadge tone={activeEngine ? "green" : "neutral"}>
            {t("02 \u00a0 Ambiente", "02 \u00a0 Environment")}
          </ForgeStatusBadge>
          <ForgeStatusBadge tone={gitStatus?.isGitRepo ? "green" : "neutral"}>
            {t("03 \u00a0 Integrações", "03 \u00a0 Integrations")}
          </ForgeStatusBadge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px] gap-[16px] items-start">
          <ForgeCard className="flex flex-col gap-[14px]">
            <div>
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
                {t(
                  "Um projeto. Configuração pronta pelo repositório.",
                  "One project. Repo-backed configuration."
                )}
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] mt-[4px]">
                {t(
                  "Selecione o arquivo .uproject para carregar automaticamente mapas e padrões de build.",
                  "Select your .uproject file to auto-load maps and repository build defaults."
                )}
              </p>
            </div>

            <ForgeFieldLabel label={t("Nome do projeto", "Project name")}>
              <ForgeTextField
                value={profile.name}
                onChange={(e) =>
                  onChangeProfile({ ...profile, name: e.target.value })
                }
                placeholder={t("Ex: MeuJogo / Windows", "e.g. MyGame / Windows")}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label={t("Arquivo do projeto (.uproject)", "Project file (.uproject)")}
              hint={t(
                "O projeto precisa estar disponível localmente.",
                "The project must be available locally on disk."
              )}
            >
              <ForgeTextField
                value={profile.uprojectPath}
                onChange={(e) =>
                  onChangeProfile({ ...profile, uprojectPath: e.target.value })
                }
                placeholder={t(
                  "D:\\Projects\\MeuJogo\\MeuJogo.uproject",
                  "D:\\Projects\\MyGame\\MyGame.uproject"
                )}
                actionLabel={t("Procurar…", "Browse…")}
                onAction={onBrowseUproject}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label={t("Pasta da engine", "Engine folder")}
              hint={
                activeEngine
                  ? t(
                      `Associação: UE ${
                        inspection?.engineAssociation || "—"
                      } · Versão local detectada: ${activeEngine.version}`,
                      `Association: UE ${
                        inspection?.engineAssociation || "—"
                      } · Detected local version: ${activeEngine.version}`
                    )
                  : t(
                      "Clique em Detectar instalações ou adicione nas Configurações.",
                      "Click Detect installations or add it in Settings."
                    )
              }
            >
              <ForgeTextField
                value={activeEngine?.installDir || profile.engineIdOverride || ""}
                readOnly
                placeholder={t(
                  "Nenhuma Unreal Engine detectada",
                  "No Unreal Engine detected"
                )}
                actionLabel={
                  busy
                    ? t("Detectando…", "Detecting…")
                    : t("Detectar instalações", "Detect installations")
                }
                actionDisabled={busy}
                onAction={onRescanEnv}
              />
            </ForgeFieldLabel>

            <ForgeFieldLabel
              label={t(
                "Repositório GitHub (detectado pelo Git local)",
                "GitHub repository (detected from local Git)"
              )}
            >
              <ForgeTextField
                value={
                  gitStatus?.githubOwnerRepo
                    ? `https://github.com/${gitStatus.githubOwnerRepo}`
                    : gitStatus?.remoteUrl || ""
                }
                readOnly
                placeholder={t(
                  "Será detectado automaticamente ao selecionar o .uproject",
                  "Will be detected automatically after selecting .uproject"
                )}
              />
            </ForgeFieldLabel>
          </ForgeCard>

          <ForgeCard className="flex flex-col gap-[12px]">
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]">
              {t("Seu computador, seu controle.", "Your machine, your control.")}
            </h2>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "O aplicativo executará as ferramentas instaladas na sua máquina.",
                "The app runs the tools already installed on your workstation."
              )}
            </p>

            <div className="flex flex-col gap-[10px] py-[4px]">
              <ForgeKeyValue
                label="Engine"
                value={
                  activeEngine
                    ? `UE ${activeEngine.version}`
                    : t("Não detectada", "Not detected")
                }
              />
              <ForgeKeyValue
                label={t("Projeto", "Project")}
                value={
                  inspection?.displayName ||
                  t("Aguardando .uproject", "Waiting for .uproject")
                }
              />
              <ForgeKeyValue
                label={t("SDK de plataforma", "Platform SDK")}
                value="Windows SDK"
              />
              <ForgeKeyValue
                label={t("IDE preferida", "Preferred IDE")}
                value={preferredIde?.name || t("Detecção automática", "Auto detect")}
              />
            </div>

            <div>
              <ForgeStatusBadge tone={activeEngine ? "green" : "neutral"}>
                {activeEngine
                  ? t("Ambiente detectado localmente", "Environment detected locally")
                  : t("Aguardando inspeção", "Waiting for inspection")}
              </ForgeStatusBadge>
            </div>

            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {t(
                "Perfis, histórico e rascunhos persistem localmente. Credenciais ficam protegidas no cofre DPAPI do Windows e nunca acompanham o JSON.",
                "Profiles, history, and drafts are saved locally. Credentials stay encrypted in Windows DPAPI and are never included in JSON exports."
              )}
            </p>

            <div className="pt-[2px]">
              <ForgeButton onClick={onImportProfile}>
                {t("Importar perfil JSON", "Import JSON profile")}
              </ForgeButton>
            </div>
          </ForgeCard>
        </div>

        <ForgeCallout tone="accent">
          {t(
            "SDK Steam é opcional no primeiro acesso. Você pode configurar a distribuição depois.",
            "Steam SDK is optional during initial setup. You can configure Steam distribution later."
          )}
        </ForgeCallout>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={`${(
          profile.name || t("NOVO PERFIL", "NEW PROFILE")
        ).toUpperCase()}     ·     ${t("PERFIL LOCAL", "LOCAL PROFILE")}`}
      >
        <ForgeButton
          variant="primary"
          disabled={!profile.uprojectPath.trim()}
          onClick={onCompleteOnboarding}
        >
          {t("Criar perfil e continuar", "Create profile and continue")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

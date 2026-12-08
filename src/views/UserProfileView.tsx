import React from "react";
import { Award, CheckCircle2, FileCheck2, Share2, Sparkles } from "lucide-react";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeFieldLabel,
  ForgeFooterBar,
  ForgeKeyValue,
  ForgePageHeader,
  ForgeStatusBadge,
  ForgeSwitch,
  ForgeTextField,
  type ScreenId,
} from "../components/ForgeUI";
import {
  ForgeIconOverview,
  ForgeIconProfiles,
  ForgeIconSettings,
} from "../components/ForgeIcons";
import type {
  BuildHistoryEntry,
  BuildProfile,
  GlobalSettings,
  SidebarMode,
} from "../types/models";
import { formatDateShortDay } from "../utils/format";
import { useI18n } from "../i18n";

export const UserProfileView: React.FC<{
  settings: GlobalSettings;
  profiles: BuildProfile[];
  activeProfile: BuildProfile | null;
  history: BuildHistoryEntry[];
  onChangeSettings: (next: GlobalSettings) => void;
  onNavigate: (s: ScreenId) => void;
  onReopenWelcome: () => void;
}> = ({
  settings,
  profiles,
  activeProfile,
  history,
  onChangeSettings,
  onNavigate,
  onReopenWelcome,
}) => {
  const { t, lang } = useI18n();

  const nickname = settings.authorDisplayName || "";
  const displayNick = nickname.trim() || t("Desenvolvedor", "Developer");
  const initial = (displayNick[0] || "U").toUpperCase();
  const roleLabel =
    settings.authorRole?.trim() ||
    t("Autor local de builds e perfis", "Local build & profile author");
  const signEnabled = settings.signExportedProfiles ?? true;
  const sidebarMode: SidebarMode = settings.sidebarMode ?? "expanded";

  const totalBuilds = history.length;
  const successBuilds = history.filter((h) => h.status === "success").length;
  const successRate =
    totalBuilds > 0 ? `${Math.round((successBuilds / totalBuilds) * 100)}%` : "—";
  const signedProfilesCount = profiles.filter((p) => Boolean(p.signedBy)).length;

  return (
    <div className="flex flex-col h-full min-h-0">
      <ForgePageHeader
        breadcrumb={t(
          "IDENTIDADE   /   PERFIL DO USUÁRIO",
          "IDENTITY   /   USER PROFILE"
        )}
        rightMeta={
          signEnabled
            ? t("ASSINATURA DE EXPORTAÇÃO ATIVA", "EXPORT SIGNATURE ACTIVE")
            : t("PERFIL LOCAL", "LOCAL PROFILE")
        }
        title={t("Perfil do usuário", "User profile")}
        subtitle={t(
          "Escolha como o aplicativo chama você e assine perfis exportados para compartilhar com sua equipe.",
          "Choose how the app addresses you and sign exported profiles when sharing with your team."
        )}
      />

      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[40px] pb-[28px]"
        contentClassName="flex flex-col gap-[20px]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.95fr] gap-[18px] items-start">
          {/* Left Column: Identity & Signature Settings */}
          <div className="flex flex-col gap-[18px]">
            <ForgeCard className="flex flex-col gap-[18px]">
              <div className="flex items-center gap-[14px]">
                <div className="h-[52px] w-[52px] rounded-[14px] forge-btn-primary flex items-center justify-center text-[20px] font-bold shrink-0">
                  {initial}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-[8px] flex-wrap">
                    <h2 className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] m-0 truncate">
                      {displayNick}
                    </h2>
                    <ForgeStatusBadge tone="accent">
                      {t("Identidade ativa", "Active identity")}
                    </ForgeStatusBadge>
                  </div>
                  <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[3px] truncate">
                    {roleLabel}
                  </p>
                </div>
              </div>

              <div className="border-t border-[var(--divider)] pt-[16px] flex flex-col gap-[16px]">
                <ForgeFieldLabel
                  label={t(
                    "Como você quer ser chamado pelo aplicativo",
                    "How you want the app to call you"
                  )}
                  hint={t(
                    "Exibido no topo da barra lateral, na Visão geral e registrado como autor nas execuções locais.",
                    "Displayed at the top of the sidebar, in Overview, and recorded as the author on local runs."
                  )}
                >
                  <ForgeTextField
                    value={nickname}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        authorDisplayName: e.target.value,
                      })
                    }
                    placeholder={t(
                      "Ex: Spike, Henrique, Release Lead",
                      "e.g. Spike, Alex, Release Lead"
                    )}
                  />
                </ForgeFieldLabel>

                <ForgeFieldLabel
                  label={t(
                    "Cargo, área ou estúdio (opcional)",
                    "Role, team, or studio (optional)"
                  )}
                  hint={t(
                    "Incluído junto à assinatura quando você compartilha um arquivo .buildprofile.json.",
                    "Included alongside your signature when sharing a .buildprofile.json file."
                  )}
                >
                  <ForgeTextField
                    value={settings.authorRole || ""}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        authorRole: e.target.value,
                      })
                    }
                    placeholder={t(
                      "Ex: Technical Artist · Estúdio Alpha",
                      "e.g. Technical Artist · Alpha Studio"
                    )}
                  />
                </ForgeFieldLabel>
              </div>
            </ForgeCard>

            <ForgeCard className="flex flex-col gap-[16px]">
              <div className="flex items-start justify-between gap-[16px]">
                <div className="flex flex-col gap-[4px]">
                  <div className="flex items-center gap-[8px]">
                    <Share2 className="w-[16px] h-[16px] text-[var(--profile-ink)]" />
                    <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                      {t(
                        "Assinatura em perfis compartilhados",
                        "Signature on shared profiles"
                      )}
                    </h3>
                  </div>
                  <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
                    {t(
                      "Grava seu nome no manifesto JSON ao exportar um perfil. Quem importar verá quem preparou e assinou o preset — sem expor senhas ou tokens.",
                      "Embeds your name in the JSON manifest when exporting a profile. Teammates who import it see who authored and signed the preset — without exposing passwords or tokens."
                    )}
                  </p>
                </div>

                <ForgeSwitch
                  checked={signEnabled}
                  onChange={(v) =>
                    onChangeSettings({
                      ...settings,
                      signExportedProfiles: v,
                    })
                  }
                />
              </div>

              <ForgeCallout tone="accent">
                {signEnabled
                  ? t(
                      `Exportações ativas serão assinadas como "${displayNick}"${
                        settings.authorRole?.trim()
                          ? ` (${settings.authorRole.trim()})`
                          : ""
                      }.`,
                      `Active exports will be signed as "${displayNick}"${
                        settings.authorRole?.trim()
                          ? ` (${settings.authorRole.trim()})`
                          : ""
                      }.`
                    )
                  : t(
                      "A assinatura de autor está desativada. Os arquivos exportados não incluirão o campo signedBy.",
                      "Author signature is disabled. Exported files will omit the signedBy field."
                    )}
              </ForgeCallout>
            </ForgeCard>

            <ForgeCard className="flex flex-col gap-[14px]">
              <div className="flex items-center justify-between gap-[14px] flex-wrap">
                <div>
                  <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                    {t("Preferência rápida da barra lateral", "Quick sidebar preference")}
                  </h3>
                  <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[2px]">
                    {t(
                      "Escolha entre exibir os ícones com os títulos das abas ou apenas os ícones.",
                      "Choose between showing icons with tab titles or icons only."
                    )}
                  </p>
                </div>

                <div className="h-[38px] rounded-[12px] bg-[var(--segmented-bg)] p-[4px] inline-flex items-center gap-[4px]">
                  {(
                    [
                      {
                        id: "expanded" as SidebarMode,
                        pt: "Ícones e textos",
                        en: "Icons & labels",
                      },
                      {
                        id: "compact" as SidebarMode,
                        pt: "Somente ícones",
                        en: "Icons only",
                      },
                    ] as const
                  ).map((opt) => {
                    const active = sidebarMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onChangeSettings({ ...settings, sidebarMode: opt.id })
                        }
                        className={`h-full px-[12px] rounded-[9px] text-[12px] leading-[15px] cursor-pointer transition-colors ${
                          active
                            ? "forge-tab-active text-[var(--profile-ink)] font-semibold"
                            : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                        }`}
                      >
                        {t(opt.pt, opt.en)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </ForgeCard>
          </div>

          {/* Right Column: Live Certificate Preview & Studio Stats */}
          <div className="flex flex-col gap-[18px]">
            <ForgeCard highlighted className="flex flex-col gap-[16px]">
              <div className="flex items-center justify-between gap-[10px]">
                <span className="text-[11px] leading-[14px] font-semibold uppercase tracking-[0.05em] text-[var(--profile-ink)]">
                  {t(
                    "PRÉVIA DO SELO DE COMPARTILHAMENTO",
                    "SHAREABLE SIGNATURE PREVIEW"
                  )}
                </span>
                <FileCheck2 className="w-[17px] h-[17px] text-[var(--profile-ink)]" />
              </div>

              <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-primary)] p-[18px] flex flex-col gap-[12px]">
                <div className="flex items-start justify-between gap-[12px] min-w-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] leading-[18px] font-semibold text-[var(--label-primary)] truncate m-0">
                      {activeProfile?.name || t("Perfil Principal", "Main Profile")}
                    </p>
                    <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate m-0 mt-[2px]">
                      {(activeProfile?.name || "profile")
                        .toLowerCase()
                        .replace(/[^a-z0-9-_]+/g, "-")}
                      .buildprofile.json
                    </p>
                  </div>
                  <ForgeStatusBadge tone={signEnabled ? "green" : "neutral"}>
                    <CheckCircle2 className="w-[12px] h-[12px]" />
                    {signEnabled
                      ? t("Assinado", "Signed")
                      : t("Anônimo", "Unsigned")}
                  </ForgeStatusBadge>
                </div>

                <div className="border-t border-[var(--divider)] pt-[10px] flex flex-col gap-[8px]">
                  <ForgeKeyValue
                    label={t("Assinado por", "Signed by")}
                    value={signEnabled ? displayNick : "—"}
                    valueClassName="text-[var(--profile-ink)]"
                  />
                  {settings.authorRole?.trim() && signEnabled && (
                    <ForgeKeyValue
                      label={t("Função / Estúdio", "Role / Studio")}
                      value={settings.authorRole.trim()}
                    />
                  )}
                  <ForgeKeyValue
                    label={t("Data de emissão", "Issued on")}
                    value={formatDateShortDay(new Date().toISOString(), lang)}
                  />
                  <ForgeKeyValue
                    label={t("Segredos sensíveis", "Sensitive secrets")}
                    value={t("Omitidos com segurança", "Safely omitted")}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-[10px] pt-[2px]">
                <span className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
                  {t(
                    "Pronto para exportar este perfil assinado?",
                    "Ready to export this signed profile?"
                  )}
                </span>
                <ForgeButton
                  variant="secondary"
                  size="sm"
                  disabled={!activeProfile}
                  onClick={() => onNavigate("export_profile")}
                >
                  {t("Exportar perfil →", "Export profile →")}
                </ForgeButton>
              </div>
            </ForgeCard>

            <ForgeCard className="flex flex-col gap-[14px]">
              <div className="flex items-center gap-[8px]">
                <Award className="w-[16px] h-[16px] text-[var(--profile-ink)]" />
                <h3 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                  {t("Resumo neste computador", "Workstation summary")}
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-[12px]">
                <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[14px] flex flex-col gap-[4px]">
                  <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] uppercase">
                    {t("Perfis locais", "Local profiles")}
                  </span>
                  <span className="text-[20px] leading-[24px] font-bold text-[var(--label-primary)]">
                    {profiles.length}
                  </span>
                </div>

                <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[14px] flex flex-col gap-[4px]">
                  <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] uppercase">
                    {t("Builds executados", "Executed builds")}
                  </span>
                  <span className="text-[20px] leading-[24px] font-bold text-[var(--label-primary)]">
                    {totalBuilds}
                  </span>
                </div>

                <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[14px] flex flex-col gap-[4px]">
                  <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] uppercase">
                    {t("Taxa de sucesso", "Success rate")}
                  </span>
                  <span className="text-[20px] leading-[24px] font-bold text-[var(--green)]">
                    {successRate}
                  </span>
                </div>

                <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[14px] flex flex-col gap-[4px]">
                  <span className="text-[11px] leading-[14px] text-[var(--label-secondary)] uppercase">
                    {t("Perfis assinados", "Signed profiles")}
                  </span>
                  <span className="text-[20px] leading-[24px] font-bold text-[var(--profile-ink)]">
                    {signedProfilesCount}
                  </span>
                </div>
              </div>

              <div className="pt-[4px] flex items-center justify-between gap-[10px] flex-wrap">
                <ForgeButton
                  variant="ghost"
                  size="sm"
                  onClick={onReopenWelcome}
                >
                  <Sparkles className="w-[14px] h-[14px]" />
                  {t("Rever tela de boas-vindas", "Replay welcome screen")}
                </ForgeButton>

                <ForgeButton
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigate("profiles")}
                >
                  <ForgeIconProfiles className="w-[14px] h-[14px]" />
                  {t("Ver todos os perfis", "View all profiles")}
                </ForgeButton>
              </div>
            </ForgeCard>
          </div>
        </div>
      </ElasticScrollArea>

      <ForgeFooterBar
        leftMeta={t(
          `USUÁRIO ATIVO: ${displayNick.toUpperCase()}`,
          `ACTIVE USER: ${displayNick.toUpperCase()}`
        )}
      >
        <ForgeButton
          variant="secondary"
          onClick={() => onNavigate("settings")}
        >
          <ForgeIconSettings className="w-[15px] h-[15px]" />
          {t("Configurações globais", "Global settings")}
        </ForgeButton>
        <ForgeButton
          variant="primary"
          onClick={() => onNavigate("overview")}
        >
          <ForgeIconOverview className="w-[15px] h-[15px]" />
          {t("Voltar à Visão geral", "Back to Overview")}
        </ForgeButton>
      </ForgeFooterBar>
    </div>
  );
};

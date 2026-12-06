import React, { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, ExternalLink, Sparkles } from "lucide-react";
import { ElasticScrollArea } from "../components/MotionPrimitives";
import {
  ForgeButton,
  ForgeCard,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeModal,
  ForgeStatusBadge,
  ForgeTextField,
} from "../components/ForgeUI";
import {
  ForgeIconCode,
  ForgeIconEngine,
  ForgeIconOverview,
  ForgeIconSettings,
  ForgeIconUser,
} from "../components/ForgeIcons";
import type {
  BuildProfile,
  GlobalSettings,
  ProfileAccentColor,
  ReleasePatchNotes,
  SidebarMode,
  ThemeMode,
} from "../types/models";
import {
  formatDateShortDay,
  getAccentLabel,
  PROFILE_ACCENTS,
} from "../utils/format";
import { api } from "../api/tauri";
import { useI18n } from "../i18n";
import windowIconUrl from "../assets/window-icon.png";

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong
          key={`b-${keyIdx++}`}
          className="font-semibold text-[var(--label-primary)]"
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded-[6px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[6px] py-[1px] font-mono text-[12px] text-[var(--profile-ink)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        parts.push(
          <button
            key={`l-${keyIdx++}`}
            type="button"
            onClick={() => void openUrl(href)}
            className="inline-flex items-center gap-[4px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
          >
            {label}
            <ExternalLink className="w-[11px] h-[11px]" />
          </button>
        );
      } else {
        parts.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export const ForgeMarkdown: React.FC<{
  markdown: string;
  className?: string;
}> = ({ markdown, className = "" }) => {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];
  let keyCounter = 0;

  const flushBullets = () => {
    if (bulletBuffer.length === 0) return;
    const items = bulletBuffer;
    bulletBuffer = [];
    blocks.push(
      <ul
        key={`ul-${keyCounter++}`}
        className="flex flex-col gap-[8px] m-0 pl-[4px] list-none"
      >
        {items.map((item, idx) => (
          <li
            key={idx}
            className="flex items-start gap-[10px] text-[13px] leading-[19px] text-[var(--label-secondary)]"
          >
            <span className="mt-[7px] h-[6px] w-[6px] rounded-full shrink-0 forge-progress-gradient" />
            <span className="flex-1 min-w-0">{renderInlineMarkdown(item)}</span>
          </li>
        ))}
      </ul>
    );
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushBullets();
      continue;
    }

    if (trimmed === "---" || trimmed === "***") {
      flushBullets();
      blocks.push(
        <div
          key={`hr-${keyCounter++}`}
          className="my-[4px] border-t border-[var(--divider)]"
        />
      );
      continue;
    }

    if (trimmed.startsWith("### ")) {
      flushBullets();
      blocks.push(
        <h4
          key={`h3-${keyCounter++}`}
          className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] pt-[6px] m-0"
        >
          {renderInlineMarkdown(trimmed.slice(4))}
        </h4>
      );
      continue;
    }

    if (trimmed.startsWith("## ")) {
      flushBullets();
      blocks.push(
        <h3
          key={`h2-${keyCounter++}`}
          className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] pt-[8px] m-0"
        >
          {renderInlineMarkdown(trimmed.slice(3))}
        </h3>
      );
      continue;
    }

    if (trimmed.startsWith("# ")) {
      flushBullets();
      blocks.push(
        <h2
          key={`h1-${keyCounter++}`}
          className="text-[19px] leading-[24px] font-bold text-[var(--label-primary)] m-0"
        >
          {renderInlineMarkdown(trimmed.slice(2))}
        </h2>
      );
      continue;
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      bulletBuffer.push(trimmed.slice(2));
      continue;
    }

    if (trimmed.startsWith("> ")) {
      flushBullets();
      blocks.push(
        <blockquote
          key={`q-${keyCounter++}`}
          className="m-0 rounded-[12px] border-l-[3px] border-[var(--profile-accent)] bg-[var(--fill-tertiary)] px-[14px] py-[10px] text-[13px] leading-[18px] text-[var(--label-secondary)]"
        >
          {renderInlineMarkdown(trimmed.slice(2))}
        </blockquote>
      );
      continue;
    }

    flushBullets();
    blocks.push(
      <p
        key={`p-${keyCounter++}`}
        className="text-[13px] leading-[19px] text-[var(--label-secondary)] m-0"
      >
        {renderInlineMarkdown(trimmed)}
      </p>
    );
  }

  flushBullets();

  return (
    <div className={`flex flex-col gap-[12px] ${className}`}>{blocks}</div>
  );
};

const normalizeVersionTag = (version: string) => `v${version.trim().replace(/^v/i, "")}`;

const HotfixHistory: React.FC<{
  hotfixes: ReleasePatchNotes[];
  lineLabel: string;
}> = ({ hotfixes, lineLabel }) => {
  const { t } = useI18n();
  if (hotfixes.length === 0) return null;

  return (
    <div className="flex flex-col gap-[12px] mt-[22px] pt-[18px] border-t border-[var(--divider)]">
      <div className="flex items-center gap-[8px]">
        <ForgeStatusBadge tone="cyan">
          {t(`HOTFIXES · ${lineLabel}`, `HOTFIXES · ${lineLabel}`)}
        </ForgeStatusBadge>
        <span className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
          {t(
            "Correções rápidas publicadas para esta versão.",
            "Quick fixes published for this version."
          )}
        </span>
      </div>
      {hotfixes.map((hotfix) => (
        <div
          key={hotfix.version}
          className="rounded-[10px] border border-[var(--divider)] p-[16px]"
        >
          <ForgeMarkdown markdown={hotfix.markdown} />
        </div>
      ))}
    </div>
  );
};

export const PatchNotesModal: React.FC<{
  open: boolean;
  appVersion: string;
  repoUrl?: string;
  onDismiss: () => void;
}> = ({ open, appVersion, repoUrl, onDismiss }) => {
  const { t, lang } = useI18n();
  const [loading, setLoading] = useState(false);
  const [notes, setNotes] = useState<ReleasePatchNotes | null>(null);
  const [hotfixes, setHotfixes] = useState<ReleasePatchNotes[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    api
      .listHotfixPatchNotes(appVersion)
      .then((res) => {
        if (!cancelled) setHotfixes(res);
      })
      .catch(() => {
        if (!cancelled) setHotfixes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, appVersion]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    api
      .getReleasePatchNotes(appVersion)
      .then((res) => {
        if (!cancelled) setNotes(res);
      })
      .catch(() => {
        if (!cancelled) {
          setNotes({
            version: appVersion,
            title: `Unreal Build Studio v${appVersion}`,
            publishedAt: null,
            source: "bundled",
            markdown: t(
              `### Novidades da versão v${appVersion}\n- Melhorias visuais com gradientes de cor, espaçamento refinado e barra lateral em dois modos.\n- Nova tela única de Configurações com busca instantânea e sons de notificação.\n- Perfil do usuário com assinatura em perfis exportados.`,
              `### What's new in v${appVersion}\n- Visual overhaul with accent gradients, refined spacing, and dual-mode sidebar.\n- Single-page Settings with instant search and studio notification sounds.\n- User profile with signature support on exported profiles.`
            ),
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, appVersion, t]);

  const isHotfix = notes?.kind === "hotfix";
  const shownTag = notes ? normalizeVersionTag(notes.version) : "";
  const otherHotfixes = hotfixes.filter(
    (hotfix) => normalizeVersionTag(hotfix.version) !== shownTag
  );
  const versionLine = appVersion.replace(/^v/i, "").split(".").slice(0, 2).join(".");

  const releaseUrl = repoUrl
    ? `${repoUrl.replace(/\/$/, "")}/releases/tag/v${appVersion.replace(/^v/, "")}`
    : `https://github.com/spikeleez/unreal-build-studio/releases/tag/v${appVersion.replace(/^v/, "")}`;

  return (
    <ForgeModal open={open} onClose={onDismiss} maxWidth="max-w-[720px]">
      <div className="flex flex-col gap-[10px]">
        <div className="flex items-center justify-between gap-[12px] flex-wrap">
          <div className="flex items-center gap-[8px]">
            <ForgeStatusBadge tone={isHotfix ? "cyan" : "accent"}>
              <Sparkles className="w-[13px] h-[13px]" />
              {isHotfix
                ? t(`HOTFIX · v${appVersion}`, `HOTFIX · v${appVersion}`)
                : t(`NOVIDADES · v${appVersion}`, `WHAT'S NEW · v${appVersion}`)}
            </ForgeStatusBadge>
            {notes && (
              <ForgeStatusBadge
                tone={notes.source === "github" ? "green" : "neutral"}
              >
                {notes.source === "github"
                  ? "GitHub Release (.md)"
                  : t("Notas integradas (.md)", "Bundled notes (.md)")}
              </ForgeStatusBadge>
            )}
          </div>
          {notes?.publishedAt && (
            <span className="text-[12px] leading-[15px] text-[var(--label-secondary)]">
              {formatDateShortDay(notes.publishedAt, lang)}
            </span>
          )}
        </div>

        <div>
          <h2 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)] m-0">
            {notes?.title ||
              t(
                `O que mudou na versão ${appVersion}`,
                `What changed in version ${appVersion}`
              )}
          </h2>
          <p className="text-[13px] leading-[16px] text-[var(--label-secondary)] mt-[4px] m-0">
            {isHotfix
              ? t(
                  "Correção rápida aplicada sobre a versão atual do Unreal Build Studio.",
                  "Quick fix applied on top of the current Unreal Build Studio version."
                )
              : t(
                  "Resumo das melhorias e recursos adicionados nesta atualização do Unreal Build Studio.",
                  "Summary of improvements and features added in this Unreal Build Studio update."
                )}
          </p>
        </div>
      </div>

      <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-primary)] p-[22px] max-h-[410px] overflow-y-auto">
        {loading ? (
          <div className="flex flex-col gap-[10px] py-[16px]">
            <div className="h-[16px] w-[48%] rounded-[8px] bg-[var(--fill-tertiary)] animate-pulse" />
            <div className="h-[13px] w-[88%] rounded-[8px] bg-[var(--fill-tertiary)] animate-pulse" />
            <div className="h-[13px] w-[76%] rounded-[8px] bg-[var(--fill-tertiary)] animate-pulse" />
            <div className="h-[13px] w-[64%] rounded-[8px] bg-[var(--fill-tertiary)] animate-pulse" />
          </div>
        ) : (
          <>
            <ForgeMarkdown markdown={notes?.markdown || ""} />
            <HotfixHistory hotfixes={otherHotfixes} lineLabel={`v${versionLine}`} />
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-[12px] pt-[4px] flex-wrap">
        <ForgeButton
          variant="secondary"
          onClick={() => void openUrl(releaseUrl)}
        >
          {t("Ver Release no GitHub", "View GitHub Release")}
          <ExternalLink className="w-[14px] h-[14px]" />
        </ForgeButton>

        <ForgeButton variant="primary" onClick={onDismiss}>
          {t("Entendi, continuar", "Got it, continue")}
        </ForgeButton>
      </div>
    </ForgeModal>
  );
};

export const WelcomeView: React.FC<{
  settings: GlobalSettings;
  activeProfile: BuildProfile | null;
  theme: ThemeMode;
  appVersion: string;
  onChangeSettings: (next: GlobalSettings) => void;
  onChangeTheme: (
    next: ThemeMode,
    ev?: React.MouseEvent<HTMLButtonElement>
  ) => void;
  onChangeAccent?: (accent: ProfileAccentColor) => void;
  onOpenPatchNotes: () => void;
  onCompleteWelcome: () => void;
}> = ({
  settings,
  activeProfile,
  theme,
  appVersion,
  onChangeSettings,
  onChangeTheme,
  onChangeAccent,
  onOpenPatchNotes,
  onCompleteWelcome,
}) => {
  const { t, lang } = useI18n();
  const sidebarMode: SidebarMode = settings.sidebarMode ?? "expanded";
  const signProfiles = settings.signExportedProfiles ?? true;
  const nickname = settings.authorDisplayName || "";
  const displayPreview =
    nickname.trim() || t("Desenvolvedor", "Developer");
  const initialPreview = (displayPreview[0] || "U").toUpperCase();
  const currentAccent = activeProfile?.accentColor ?? "mint";

  const themeCards: {
    id: ThemeMode;
    title: string;
    desc: string;
    bg: string;
    sidebar: string;
    card: string;
    border: string;
    linePrimary: string;
    lineSecondary: string;
  }[] = [
    {
      id: "dark",
      title: t("Cinza", "Gray"),
      desc: t(
        "Equilíbrio suave para longas sessões de build.",
        "Balanced dark gray for long build sessions."
      ),
      bg: "#161618",
      sidebar: "#1b1c1f",
      card: "#222327",
      border: "rgba(255,255,255,0.10)",
      linePrimary: "rgba(255,255,255,0.82)",
      lineSecondary: "rgba(255,255,255,0.34)",
    },
    {
      id: "light",
      title: t("Claro", "Light"),
      desc: t(
        "Superfícies claras e leitura limpa em ambientes iluminados.",
        "Bright surfaces and crisp contrast in well-lit rooms."
      ),
      bg: "#f5f5f7",
      sidebar: "#ececef",
      card: "#ffffff",
      border: "rgba(0,0,0,0.10)",
      linePrimary: "rgba(20,20,24,0.82)",
      lineSecondary: "rgba(20,20,24,0.32)",
    },
    {
      id: "onyx",
      title: t("Escuro", "Dark"),
      desc: t(
        "Contraste profundo estilo OLED com brilho sutil.",
        "Deep OLED-style contrast with subtle ambient glow."
      ),
      bg: "#090a0c",
      sidebar: "#0d0e11",
      card: "#121418",
      border: "rgba(255,255,255,0.08)",
      linePrimary: "rgba(255,255,255,0.86)",
      lineSecondary: "rgba(255,255,255,0.28)",
    },
  ];

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full">
      <ElasticScrollArea
        wrapperClassName="flex-1 min-h-0"
        className="px-[48px] py-[32px]"
        contentClassName="max-w-[1060px] mx-auto w-full flex flex-col gap-[24px]"
      >
        {/* Hero Welcome Banner */}
        <ForgeCard highlighted className="flex flex-col gap-[16px]">
          <div className="flex items-start justify-between gap-[16px] flex-wrap">
            <div className="flex items-center gap-[14px]">
              <div className="h-[48px] w-[48px] rounded-[14px] bg-[var(--fill-primary)] border border-[var(--divider)] flex items-center justify-center shrink-0 shadow-sm">
                <img
                  src={windowIconUrl}
                  alt=""
                  className="w-[28px] h-[28px] object-contain"
                  draggable={false}
                />
              </div>
              <div className="flex flex-col gap-[4px]">
                <div className="flex items-center gap-[8px] flex-wrap">
                  <ForgeStatusBadge tone="accent">
                    {t("BOAS-VINDAS AO ESTÚDIO", "WELCOME TO THE STUDIO")}
                  </ForgeStatusBadge>
                  <ForgeStatusBadge tone="neutral">
                    v{appVersion}
                  </ForgeStatusBadge>
                </div>
                <h1 className="text-[22px] leading-[26px] font-bold text-[var(--label-primary)] m-0">
                  {nickname.trim()
                    ? t(
                        `Prazer em te ver, ${nickname.trim()}!`,
                        `Great to see you, ${nickname.trim()}!`
                      )
                    : t(
                        "Deixe o Unreal Build Studio com a sua cara.",
                        "Make Unreal Build Studio feel like yours."
                      )}
                </h1>
              </div>
            </div>

            <ForgeButton
              variant="secondary"
              size="sm"
              onClick={onOpenPatchNotes}
            >
              <Sparkles className="w-[14px] h-[14px] text-[var(--profile-ink)]" />
              {t("Ver novidades da v" + appVersion, "See v" + appVersion + " patch notes")}
            </ForgeButton>
          </div>

          <p className="text-[13px] leading-[19px] text-[var(--label-secondary)] m-0 max-w-[820px]">
            {t(
              "Escolha como deseja ser chamado, o tema visual e o estilo da barra lateral. Esta tela aparece apenas uma única vez — nas próximas atualizações você verá diretamente o resumo de novidades.",
              "Choose how you want to be addressed, your visual theme, and your sidebar layout. This screen appears only once — on future updates you will see the release patch notes instead."
            )}
          </p>
        </ForgeCard>

        {/* Step 1: Nickname & Identity */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.95fr] gap-[20px] items-stretch">
          <ForgeCard className="flex flex-col gap-[16px]">
            <div className="flex items-center gap-[10px]">
              <span className="h-[28px] w-[28px] rounded-[9px] forge-tab-active text-[var(--profile-ink)] flex items-center justify-center">
                <ForgeIconUser className="w-[16px] h-[16px]" />
              </span>
              <div>
                <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                  {t("1. Como podemos te chamar?", "1. What should we call you?")}
                </h2>
                <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0 mt-[2px]">
                  {t(
                    "Usado na saudação do estúdio, no histórico local e na assinatura de perfis compartilhados.",
                    "Used in studio greetings, local build history, and exported profile signatures."
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[14px]">
              <ForgeFieldLabel
                label={t("Seu apelido ou nome", "Your nickname or name")}
              >
                <ForgeTextField
                  value={nickname}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      authorDisplayName: e.target.value,
                    })
                  }
                  placeholder={t("Ex: Spike, Henrique, Tech Lead", "e.g. Spike, Alex, Tech Lead")}
                  autoFocus
                />
              </ForgeFieldLabel>

              <ForgeFieldLabel
                label={t(
                  "Cargo ou estúdio (opcional)",
                  "Role or studio (optional)"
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
                    "Ex: Build Engineer · Indie Studio",
                    "e.g. Build Engineer · Indie Studio"
                  )}
                />
              </ForgeFieldLabel>
            </div>

            <ForgeCheckbox
              checked={signProfiles}
              onChange={(v) =>
                onChangeSettings({
                  ...settings,
                  signExportedProfiles: v,
                })
              }
              label={t(
                "Assinar perfis exportados (.buildprofile.json) com meu nome para compartilhamento",
                "Sign exported profiles (.buildprofile.json) with my name when sharing"
              )}
            />
          </ForgeCard>

          {/* Live Signature & Greeting Preview */}
          <ForgeCard className="flex flex-col justify-between gap-[16px]">
            <div>
              <span className="text-[11px] leading-[14px] font-semibold uppercase tracking-[0.04em] text-[var(--label-secondary)]">
                {t("PRÉVIA DE IDENTIDADE", "IDENTITY PREVIEW")}
              </span>
              <div className="mt-[12px] rounded-[12px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[14px] flex items-center justify-between gap-[12px]">
                <div className="flex items-center gap-[12px] min-w-0">
                  <span className="h-[36px] w-[36px] rounded-[11px] forge-btn-primary flex items-center justify-center text-[14px] font-bold shrink-0">
                    {initialPreview}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] leading-[16px] font-semibold text-[var(--label-primary)] truncate m-0">
                      {t(`Olá, ${displayPreview}`, `Hi, ${displayPreview}`)}
                    </p>
                    <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate m-0 mt-[2px]">
                      {settings.authorRole?.trim() ||
                        t("Perfil local do Unreal Build Studio", "Local Unreal Build Studio profile")}
                    </p>
                  </div>
                </div>
                <ForgeStatusBadge tone="accent">
                  {t("Ativo", "Active")}
                </ForgeStatusBadge>
              </div>
            </div>

            <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-secondary)] p-[14px] flex flex-col gap-[6px]">
              <div className="flex items-center justify-between gap-[8px]">
                <span className="text-[12px] leading-[15px] font-semibold text-[var(--label-primary)]">
                  {activeProfile?.name || "MeuProjeto"}.buildprofile.json
                </span>
                <span className="text-[11px] leading-[14px] text-[var(--profile-ink)] font-semibold">
                  {signProfiles
                    ? t(`Assinado por ${displayPreview}`, `Signed by ${displayPreview}`)
                    : t("Sem assinatura", "Unsigned")}
                </span>
              </div>
              <p className="text-[11px] leading-[15px] text-[var(--label-secondary)] m-0">
                {t(
                  "Quando você exportar um perfil para outro membro da equipe, o nome aparecerá como autor da configuração.",
                  "When you export a profile to a teammate, your name appears as the configuration author."
                )}
              </p>
            </div>
          </ForgeCard>
        </div>

        {/* Step 2: Theme & Accent Gradients */}
        <ForgeCard className="flex flex-col gap-[18px]">
          <div className="flex items-start justify-between gap-[16px] flex-wrap">
            <div>
              <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
                {t("2. Escolha o tema e o gradiente de destaque", "2. Choose your theme and accent gradient")}
              </h2>
              <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0 mt-[3px]">
                {t(
                  "O tema e o gradiente influenciam suavemente as abas selecionadas, os botões e a iluminação da janela.",
                  "Your theme and gradient subtly illuminate selected tabs, primary buttons, and ambient window surfaces."
                )}
              </p>
            </div>

            {onChangeAccent && (
              <div className="flex items-center gap-[8px] flex-wrap">
                <span className="text-[12px] leading-[15px] text-[var(--label-secondary)] mr-[4px]">
                  {t("Cor do perfil:", "Profile color:")}
                </span>
                {PROFILE_ACCENTS.map((acc) => {
                  const selected = currentAccent === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => onChangeAccent(acc.id)}
                      title={getAccentLabel(acc.id, lang)}
                      className={`h-[26px] w-[26px] rounded-full cursor-pointer transition-transform flex items-center justify-center ${
                        selected
                          ? "scale-110 ring-2 ring-[var(--label-primary)] ring-offset-2 ring-offset-[var(--bg-window)]"
                          : "opacity-80 hover:opacity-100 hover:scale-105"
                      }`}
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${acc.hex}, ${acc.hexEnd})`,
                      }}
                    >
                      {selected && (
                        <Check
                          className="w-[13px] h-[13px] stroke-[2.8]"
                          style={{
                            color: acc.darkTextOnAccent ? "#071a17" : "#ffffff",
                          }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-[16px]">
            {themeCards.map((c) => {
              const selected = theme === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={(e) => onChangeTheme(c.id, e)}
                  className={`rounded-[12px] border p-[16px] flex flex-col gap-[14px] text-left cursor-pointer transition-all ${
                    selected
                      ? "forge-card-highlighted"
                      : "bg-[var(--fill-secondary)] border-[var(--divider)] hover:border-[var(--label-secondary)]/40"
                  }`}
                >
                  {/* Mini Window Preview */}
                  <div
                    className="h-[92px] w-full rounded-[10px] overflow-hidden flex border"
                    style={{
                      backgroundColor: c.bg,
                      borderColor: c.border,
                    }}
                  >
                    <div
                      className="w-[30%] h-full p-[8px] flex flex-col gap-[6px] border-r"
                      style={{
                        backgroundColor: c.sidebar,
                        borderColor: c.border,
                      }}
                    >
                      <div className="h-[10px] w-[80%] rounded-[4px] forge-progress-gradient opacity-90" />
                      <div
                        className="h-[7px] w-[65%] rounded-[3px]"
                        style={{ backgroundColor: c.lineSecondary }}
                      />
                      <div
                        className="h-[7px] w-[72%] rounded-[3px]"
                        style={{ backgroundColor: c.lineSecondary }}
                      />
                    </div>
                    <div className="flex-1 p-[10px] flex flex-col justify-between">
                      <div className="flex flex-col gap-[5px]">
                        <div
                          className="h-[8px] w-[54%] rounded-[4px]"
                          style={{ backgroundColor: c.linePrimary }}
                        />
                        <div
                          className="h-[6px] w-[80%] rounded-[3px]"
                          style={{ backgroundColor: c.lineSecondary }}
                        />
                      </div>
                      <div
                        className="h-[34px] w-full rounded-[7px] p-[7px] flex items-center justify-between border"
                        style={{
                          backgroundColor: c.card,
                          borderColor: c.border,
                        }}
                      >
                        <div
                          className="h-[6px] w-[42%] rounded-[3px]"
                          style={{ backgroundColor: c.linePrimary }}
                        />
                        <div className="h-[14px] w-[34px] rounded-[5px] forge-progress-gradient" />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-[10px]">
                    <div>
                      <p className="text-[14px] leading-[18px] font-semibold text-[var(--label-primary)] m-0">
                        {c.title}
                      </p>
                      <p className="text-[12px] leading-[16px] text-[var(--label-secondary)] m-0 mt-[3px]">
                        {c.desc}
                      </p>
                    </div>
                    <span
                      className={`h-[20px] w-[20px] rounded-full border flex items-center justify-center shrink-0 mt-[1px] ${
                        selected
                          ? "forge-btn-primary border-transparent"
                          : "border-[var(--border-control)] bg-[var(--surface-input)]"
                      }`}
                    >
                      {selected && <Check className="w-[12px] h-[12px] stroke-[2.8]" />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </ForgeCard>

        {/* Step 3: Left Sidebar Mode */}
        <ForgeCard className="flex flex-col gap-[16px]">
          <div>
            <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] m-0">
              {t(
                "3. Como prefere usar a barra lateral esquerda?",
                "3. How do you prefer the left sidebar?"
              )}
            </h2>
            <p className="text-[12px] leading-[15px] text-[var(--label-secondary)] m-0 mt-[3px]">
              {t(
                "Você também pode alternar entre os dois modos a qualquer instante pelo botão no topo da barra lateral.",
                "You can also toggle between both modes anytime using the button at the top of the sidebar."
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
            {/* Expanded Option */}
            <button
              type="button"
              onClick={() =>
                onChangeSettings({ ...settings, sidebarMode: "expanded" })
              }
              className={`rounded-[12px] border p-[18px] flex items-center gap-[18px] text-left cursor-pointer transition-all ${
                sidebarMode === "expanded"
                  ? "forge-card-highlighted"
                  : "bg-[var(--fill-secondary)] border-[var(--divider)] hover:border-[var(--label-secondary)]/40"
              }`}
            >
              <div className="w-[144px] shrink-0 rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[8px] flex flex-col gap-[5px]">
                <div className="h-[26px] rounded-[7px] forge-tab-active px-[8px] flex items-center gap-[7px] text-[var(--profile-ink)]">
                  <ForgeIconOverview className="w-[14px] h-[14px] shrink-0" />
                  <span className="text-[11px] font-semibold truncate">
                    {t("Visão geral", "Overview")}
                  </span>
                </div>
                <div className="h-[24px] rounded-[7px] px-[8px] flex items-center gap-[7px] text-[var(--label-secondary)]">
                  <ForgeIconCode className="w-[14px] h-[14px] shrink-0" />
                  <span className="text-[11px] truncate">
                    {t("Código-fonte", "Source")}
                  </span>
                </div>
                <div className="h-[24px] rounded-[7px] px-[8px] flex items-center gap-[7px] text-[var(--label-secondary)]">
                  <ForgeIconEngine className="w-[14px] h-[14px] shrink-0" />
                  <span className="text-[11px] truncate">Unreal Engine</span>
                </div>
              </div>

              <div className="flex-1 min-w-0 flex flex-col gap-[5px]">
                <div className="flex items-center justify-between gap-[8px]">
                  <span className="text-[14px] leading-[18px] font-semibold text-[var(--label-primary)]">
                    {t("Ícones e títulos", "Icons and labels")}
                  </span>
                  {sidebarMode === "expanded" && (
                    <ForgeStatusBadge tone="accent">
                      {t("Selecionado", "Selected")}
                    </ForgeStatusBadge>
                  )}
                </div>
                <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
                  {t(
                    "Mostra o ícone à esquerda e o nome de cada seção, além do seletor rápido de aparência e perfil ativo.",
                    "Shows the icon on the left alongside each section title, plus the quick appearance switcher and active profile."
                  )}
                </p>
              </div>
            </button>

            {/* Compact Option */}
            <button
              type="button"
              onClick={() =>
                onChangeSettings({ ...settings, sidebarMode: "compact" })
              }
              className={`rounded-[12px] border p-[18px] flex items-center gap-[18px] text-left cursor-pointer transition-all ${
                sidebarMode === "compact"
                  ? "forge-card-highlighted"
                  : "bg-[var(--fill-secondary)] border-[var(--divider)] hover:border-[var(--label-secondary)]/40"
              }`}
            >
              <div className="w-[144px] shrink-0 rounded-[10px] border border-[var(--divider)] bg-[var(--fill-tertiary)] p-[8px] flex items-center gap-[8px]">
                <div className="w-[40px] shrink-0 flex flex-col items-center gap-[5px] border-r border-[var(--divider)] pr-[7px]">
                  <div className="h-[26px] w-[28px] rounded-[7px] forge-tab-active flex items-center justify-center text-[var(--profile-ink)]">
                    <ForgeIconOverview className="w-[14px] h-[14px]" />
                  </div>
                  <div className="h-[24px] w-[28px] rounded-[7px] flex items-center justify-center text-[var(--label-secondary)]">
                    <ForgeIconCode className="w-[14px] h-[14px]" />
                  </div>
                  <div className="h-[24px] w-[28px] rounded-[7px] flex items-center justify-center text-[var(--label-secondary)]">
                    <ForgeIconSettings className="w-[14px] h-[14px]" />
                  </div>
                </div>
                <div className="flex-1 flex flex-col gap-[6px]">
                  <div className="h-[8px] w-[75%] rounded-[4px] bg-[var(--label-primary)]/40" />
                  <div className="h-[34px] w-full rounded-[6px] bg-[var(--fill-primary)] border border-[var(--divider)]" />
                </div>
              </div>

              <div className="flex-1 min-w-0 flex flex-col gap-[5px]">
                <div className="flex items-center justify-between gap-[8px]">
                  <span className="text-[14px] leading-[18px] font-semibold text-[var(--label-primary)]">
                    {t("Somente ícones", "Icons only")}
                  </span>
                  {sidebarMode === "compact" && (
                    <ForgeStatusBadge tone="accent">
                      {t("Selecionado", "Selected")}
                    </ForgeStatusBadge>
                  )}
                </div>
                <p className="text-[12px] leading-[17px] text-[var(--label-secondary)] m-0">
                  {t(
                    "Maximiza a área útil horizontal para logs, tabelas e parâmetros da Unreal Engine com tooltips instantâneos.",
                    "Maximizes horizontal workspace for logs, tables, and Unreal Engine flags with instant hover tooltips."
                  )}
                </p>
              </div>
            </button>
          </div>
        </ForgeCard>
      </ElasticScrollArea>

      {/* Bottom Action Footer */}
      <footer className="h-[78px] w-full shrink-0 bg-[var(--fill-tertiary)] border-t border-[var(--divider)] px-[48px] flex items-center justify-between gap-[16px]">
        <span className="text-[12px] leading-[15px] text-[var(--label-secondary)] truncate">
          {t(
            "Você pode ajustar apelido, tema, notificações e barra lateral quando quiser.",
            "You can adjust your nickname, theme, notifications, and sidebar anytime."
          )}
        </span>

        <div className="flex items-center gap-[12px] shrink-0">
          <ForgeButton variant="primary" onClick={onCompleteWelcome}>
            {t(
              "Começar a usar o Unreal Build Studio →",
              "Start using Unreal Build Studio →"
            )}
          </ForgeButton>
        </div>
      </footer>
    </div>
  );
};

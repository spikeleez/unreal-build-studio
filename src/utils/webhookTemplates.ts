import type { WebhookMessageTemplate, WebhookPreviewEvent } from "../types/models";

export const DEFAULT_WEBHOOK_TEMPLATE: WebhookMessageTemplate = {
  mode: "standard",
  includeCloudLink: true,
  cloudLinkOverride: "",
  titleTemplate: "",
  bodyTemplate: "",
  showSummaryFields: true,
  enabledFields: [],
  footerTemplate: "",
};

export function normalizeWebhookTemplate(
  tpl?: Partial<WebhookMessageTemplate> | null
): WebhookMessageTemplate {
  return {
    mode: tpl?.mode === "custom" ? "custom" : "standard",
    includeCloudLink: tpl?.includeCloudLink ?? true,
    cloudLinkOverride: tpl?.cloudLinkOverride ?? "",
    titleTemplate: tpl?.titleTemplate ?? "",
    bodyTemplate: tpl?.bodyTemplate ?? "",
    showSummaryFields: tpl?.showSummaryFields ?? true,
    enabledFields: Array.isArray(tpl?.enabledFields) ? tpl.enabledFields : [],
    footerTemplate: tpl?.footerTemplate ?? "",
  };
}

export interface WebhookFieldOption {
  key: string;
  pt: string;
  en: string;
  defaultOn: boolean;
}

export const WEBHOOK_SUMMARY_FIELDS: WebhookFieldOption[] = [
  { key: "profile", pt: "Projeto", en: "Project", defaultOn: true },
  { key: "version", pt: "Versão", en: "Version", defaultOn: true },
  { key: "platform", pt: "Plataforma", en: "Platform", defaultOn: true },
  { key: "git", pt: "Git", en: "Git", defaultOn: true },
  { key: "duration", pt: "Duração", en: "Duration", defaultOn: true },
  { key: "steam_app_id", pt: "Steam AppID", en: "Steam AppID", defaultOn: true },
  { key: "steam_build_id", pt: "Steam BuildID", en: "Steam BuildID", defaultOn: true },
  { key: "steam_branch", pt: "Branch Steam", en: "Steam branch", defaultOn: true },
  { key: "output_size", pt: "Tamanho", en: "Size", defaultOn: false },
  { key: "trigger", pt: "Disparo", en: "Trigger", defaultOn: true },
  { key: "author", pt: "Autor", en: "Author", defaultOn: true },
  { key: "cloud", pt: "Link na nuvem", en: "Cloud link", defaultOn: true },
];

export const DEFAULT_ENABLED_FIELD_KEYS = WEBHOOK_SUMMARY_FIELDS.filter((f) => f.defaultOn).map(
  (f) => f.key
);

export interface WebhookTokenMeta {
  token: string;
  group: "build" | "git_steam" | "cloud" | "extra";
  pt: string;
  en: string;
}

export const WEBHOOK_TEMPLATE_TOKENS: WebhookTokenMeta[] = [
  { token: "{project}", group: "build", pt: "Nome do projeto", en: "Project name" },
  { token: "{version}", group: "build", pt: "Versão", en: "Version" },
  { token: "{build}", group: "build", pt: "Número da build", en: "Build number" },
  { token: "{platform}", group: "build", pt: "Plataforma", en: "Platform" },
  { token: "{config}", group: "build", pt: "Configuração", en: "Configuration" },
  { token: "{duration}", group: "build", pt: "Duração", en: "Duration" },
  { token: "{outputSize}", group: "build", pt: "Tamanho da build", en: "Build size" },
  { token: "{branch}", group: "git_steam", pt: "Branch Git", en: "Git branch" },
  { token: "{commit}", group: "git_steam", pt: "Commit curto", en: "Short commit" },
  { token: "{steamAppId}", group: "git_steam", pt: "Steam AppID", en: "Steam AppID" },
  { token: "{steamBuildId}", group: "git_steam", pt: "Steam BuildID", en: "Steam BuildID" },
  { token: "{steamBranch}", group: "git_steam", pt: "Branch Steam", en: "Steam branch" },
  {
    token: "{#cloud}☁️ Download: {cloudLink}{/cloud}",
    group: "cloud",
    pt: "Bloco condicional de nuvem",
    en: "Conditional cloud block",
  },
  { token: "{cloudLink}", group: "cloud", pt: "Link clicável (só nuvem)", en: "Clickable link (cloud only)" },
  { token: "{cloudProvider}", group: "cloud", pt: "Provedor (Drive/Dropbox)", en: "Provider (Drive/Dropbox)" },
  { token: "{cloudUrl}", group: "cloud", pt: "URL direta da pasta", en: "Direct folder URL" },
  { token: "{author}", group: "extra", pt: "Autor", en: "Author" },
  { token: "{profile}", group: "extra", pt: "Projeto", en: "Project" },
  { token: "{outputFolder}", group: "extra", pt: "Nome da pasta", en: "Folder name" },
  { token: "{zipName}", group: "extra", pt: "Nome do ZIP", en: "ZIP filename" },
  {
    token: "{#releaseNotes}📝 {releaseNotes}{/releaseNotes}",
    group: "extra",
    pt: "Notas da versão",
    en: "Release notes",
  },
  { token: "{trigger}", group: "extra", pt: "Disparo", en: "Trigger" },
  { token: "{emoji}", group: "extra", pt: "Emoji do status", en: "Status emoji" },
  { token: "{eventLabel}", group: "extra", pt: "Texto do evento", en: "Event headline" },
];

export interface WebhookTemplatePreset {
  id: string;
  pt: string;
  en: string;
  descPt: string;
  descEn: string;
  apply: (lang: "pt-BR" | "en", current: WebhookMessageTemplate) => WebhookMessageTemplate;
}

export const WEBHOOK_TEMPLATE_PRESETS: WebhookTemplatePreset[] = [
  {
    id: "classic",
    pt: "Card padrão",
    en: "Default card",
    descPt: "Layout oficial do Unreal Build Studio + link automático na nuvem.",
    descEn: "Official Unreal Build Studio layout + automatic cloud link.",
    apply: (_lang, current) => ({
      ...DEFAULT_WEBHOOK_TEMPLATE,
      includeCloudLink: current.includeCloudLink,
      cloudLinkOverride: current.cloudLinkOverride,
    }),
  },
  {
    id: "compact_cloud",
    pt: "Compacto com nuvem",
    en: "Compact with cloud",
    descPt: "Resumo direto com versão, branch, duração e link da pasta na nuvem.",
    descEn: "Concise summary with version, branch, duration, and cloud folder link.",
    apply: (lang, current) => ({
      ...current,
      mode: "custom",
      titleTemplate: "{emoji} {eventLabel} · {project} v{version} (#{build})",
      bodyTemplate:
        lang === "en"
          ? "**{platform} · {config}** — by **{author}**{#duration} in `{duration}`{/duration}\n{#git}🌿 `{branch}` @ `{commit}`{/git}\n{#steam}🎮 Steam `{steamBranch}` · BuildID `{steamBuildId}`{/steam}\n{#cloud}☁️ Files: {cloudLink}{/cloud}"
          : "**{platform} · {config}** — por **{author}**{#duration} em `{duration}`{/duration}\n{#git}🌿 `{branch}` @ `{commit}`{/git}\n{#steam}🎮 Steam `{steamBranch}` · BuildID `{steamBuildId}`{/steam}\n{#cloud}☁️ Arquivos: {cloudLink}{/cloud}",
      showSummaryFields: false,
      footerTemplate: "Unreal Build Studio · {profile}",
    }),
  },
  {
    id: "qa_release",
    pt: "Playtest / QA",
    en: "Playtest / QA",
    descPt: "Card completo com notas da versão e destaque para download na nuvem.",
    descEn: "Full card with release notes and highlighted cloud download.",
    apply: (lang, current) => ({
      ...current,
      mode: "custom",
      titleTemplate: "{emoji} {project} v{version} (#{build}) — {eventLabel}",
      bodyTemplate:
        lang === "en"
          ? "{#releaseNotes}**What's new:**\n{releaseNotes}\n\n{/releaseNotes}{#cloud}📦 **Download ({cloudProvider}):** {cloudLink}{/cloud}"
          : "{#releaseNotes}**Novidades da build:**\n{releaseNotes}\n\n{/releaseNotes}{#cloud}📦 **Download ({cloudProvider}):** {cloudLink}{/cloud}",
      showSummaryFields: true,
      footerTemplate: "Unreal Build Studio · {author}",
    }),
  },
];

export const WEBHOOK_PREVIEW_EVENTS: {
  id: WebhookPreviewEvent;
  emoji: string;
  pt: string;
  en: string;
}[] = [
  { id: "succeeded", emoji: "✅", pt: "Concluída", en: "Succeeded" },
  { id: "started", emoji: "🚀", pt: "Iniciada", en: "Started" },
  { id: "failed", emoji: "❌", pt: "Falha", en: "Failed" },
  { id: "cancelled", emoji: "⏹️", pt: "Cancelada", en: "Cancelled" },
  { id: "test", emoji: "🔔", pt: "Teste", en: "Test" },
];

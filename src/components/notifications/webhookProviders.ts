import type { WebhookProvider, WebhookTarget } from "../../types/models";
import { DEFAULT_WEBHOOK_TEMPLATE } from "../../utils/webhookTemplates";

export interface WebhookProviderMeta {
  id: WebhookProvider;
  label: string;
  urlPlaceholder: string;
  mentionPlaceholder: string;
}

export const WEBHOOK_PROVIDERS: readonly WebhookProviderMeta[] = [
  {
    id: "discord",
    label: "Discord",
    urlPlaceholder: "https://discord.com/api/webhooks/…",
    mentionPlaceholder: "@here, <@&123456789>",
  },
  {
    id: "slack",
    label: "Slack",
    urlPlaceholder: "https://hooks.slack.com/services/…",
    mentionPlaceholder: "<!here>, <@U123ABC>",
  },
  {
    id: "generic_json",
    label: "JSON",
    urlPlaceholder: "https://example.com/hooks/unreal-build",
    mentionPlaceholder: "qa-team",
  },
];

export function getWebhookProviderMeta(provider: WebhookProvider): WebhookProviderMeta {
  return WEBHOOK_PROVIDERS.find((meta) => meta.id === provider) ?? WEBHOOK_PROVIDERS[0];
}

type WebhookEventKey = "notifyOnStart" | "notifyOnSuccess" | "notifyOnFailure" | "notifyOnCancel";

export const WEBHOOK_EVENTS: readonly { key: WebhookEventKey; pt: string; en: string }[] = [
  { key: "notifyOnStart", pt: "Começou", en: "Started" },
  { key: "notifyOnSuccess", pt: "Deu certo", en: "Succeeded" },
  { key: "notifyOnFailure", pt: "Falhou", en: "Failed" },
  { key: "notifyOnCancel", pt: "Cancelada", en: "Cancelled" },
];

export function createWebhookTarget({ id, label }: WebhookProviderMeta): WebhookTarget {
  return {
    id: `webhook-${crypto.randomUUID()}`,
    label,
    provider: id,
    enabled: true,
    notifyOnStart: false,
    notifyOnSuccess: true,
    notifyOnFailure: true,
    notifyOnCancel: false,
    mention: "",
    template: { ...DEFAULT_WEBHOOK_TEMPLATE },
  };
}

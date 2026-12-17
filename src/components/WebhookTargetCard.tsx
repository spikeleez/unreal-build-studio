import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Cloud, Send, SlidersHorizontal } from "lucide-react";
import { useI18n } from "../i18n";
import type {
  BuildProfile,
  WebhookMessagePreview as WebhookMessagePreviewData,
  WebhookMessageTemplate,
  WebhookPreviewEvent,
  WebhookProvider,
  WebhookSecretStatus,
  WebhookTarget,
  WebhookTestResult,
} from "../types/models";
import { api } from "../api/tauri";
import {
  normalizeWebhookTemplate,
  WEBHOOK_PREVIEW_EVENTS,
} from "../utils/webhookTemplates";
import { WebhookMessagePreview } from "./WebhookMessagePreview";
import { WebhookTemplateEditor } from "./WebhookTemplateEditor";
import {
  ForgeButton,
  ForgeCallout,
  ForgeCard,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeSelect,
  ForgeStatusBadge,
  ForgeSwitch,
  ForgeTextField,
} from "./ForgeUI";

export interface WebhookProviderMeta {
  id: WebhookProvider;
  label: { pt: string; en: string };
  urlPlaceholder: string;
  mentionPlaceholder: string;
  mentionHint: { pt: string; en: string };
}

export const WEBHOOK_PROVIDERS: WebhookProviderMeta[] = [
  {
    id: "discord",
    label: { pt: "Discord", en: "Discord" },
    urlPlaceholder: "https://discord.com/api/webhooks/…",
    mentionPlaceholder: "<@&123456789> ou @here",
    mentionHint: {
      pt: "Opcional. Use <@&ID> para cargos, <@ID> para usuários ou @here.",
      en: "Optional. Use <@&ID> for roles, <@ID> for users, or @here.",
    },
  },
  {
    id: "slack",
    label: { pt: "Slack", en: "Slack" },
    urlPlaceholder: "https://hooks.slack.com/services/…",
    mentionPlaceholder: "<!here> ou <@U123ABC>",
    mentionHint: {
      pt: "Opcional. Use <!here>, <!channel> ou <@ID_DO_USUÁRIO>.",
      en: "Optional. Use <!here>, <!channel>, or <@USER_ID>.",
    },
  },
  {
    id: "generic_json",
    label: { pt: "JSON genérico", en: "Generic JSON" },
    urlPlaceholder: "https://ci.exemplo.com/hooks/unreal-build",
    mentionPlaceholder: "qa-team",
    mentionHint: {
      pt: "Opcional. Enviado no campo \"mention\" do JSON.",
      en: "Optional. Sent in the JSON \"mention\" field.",
    },
  },
];

export function getWebhookProviderMeta(provider: WebhookProvider): WebhookProviderMeta {
  return WEBHOOK_PROVIDERS.find((p) => p.id === provider) ?? WEBHOOK_PROVIDERS[0];
}

export const WebhookTargetCard: React.FC<{
  profile: BuildProfile;
  target: WebhookTarget;
  secretStatus: WebhookSecretStatus | undefined;
  disabled: boolean;
  defaultCustomizeOpen?: boolean;
  onChange: (next: WebhookTarget) => void;
  onRemove: () => void;
  onSaveUrl: (url: string) => Promise<void>;
  onTest: (previewEvent: WebhookPreviewEvent) => Promise<WebhookTestResult>;
}> = ({
  profile,
  target,
  secretStatus,
  disabled,
  defaultCustomizeOpen = false,
  onChange,
  onRemove,
  onSaveUrl,
  onTest,
}) => {
  const { t, isEn } = useI18n();
  const [urlInput, setUrlInput] = useState("");
  const [busy, setBusy] = useState<"save" | "clear" | "test" | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "green" | "red"; text: string } | null>(
    null
  );
  const [customizeOpen, setCustomizeOpen] = useState(defaultCustomizeOpen);
  const [previewEvent, setPreviewEvent] = useState<WebhookPreviewEvent>("succeeded");
  const [preview, setPreview] = useState<WebhookMessagePreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const meta = getWebhookProviderMeta(target.provider);
  const hasUrl = secretStatus?.hasUrl ?? false;
  const template = useMemo(() => normalizeWebhookTemplate(target.template), [target.template]);

  const normalizedTarget = useMemo<WebhookTarget>(
    () => ({ ...target, template }),
    [target, template]
  );

  // Live backend preview synced with the exact formatter, template engine, and cloud link detector.
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setPreviewLoading(true);
      api
        .previewWebhookMessage(profile, normalizedTarget, previewEvent)
        .then((res) => {
          if (!cancelled) {
            setPreview(res);
          }
        })
        .catch(() => {
          // keep previous preview on transient error
        })
        .finally(() => {
          if (!cancelled) {
            setPreviewLoading(false);
          }
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [profile, normalizedTarget, previewEvent]);

  const patch = (partial: Partial<WebhookTarget>) => onChange({ ...target, ...partial });

  const handleTemplateChange = (nextTpl: WebhookMessageTemplate) => {
    patch({ template: nextTpl });
  };

  const runAction = async (kind: "save" | "clear" | "test", action: () => Promise<void>) => {
    setBusy(kind);
    setFeedback(null);
    try {
      await action();
    } catch (e) {
      setFeedback({ tone: "red", text: String(e) });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveUrl = () =>
    runAction("save", async () => {
      await onSaveUrl(urlInput.trim());
      setUrlInput("");
      setFeedback({
        tone: "green",
        text: t("URL protegida no cofre DPAPI.", "URL protected in the DPAPI vault."),
      });
    });

  const handleClearUrl = () =>
    runAction("clear", async () => {
      await onSaveUrl("");
      setFeedback(null);
    });

  const handleTest = () =>
    runAction("test", async () => {
      const res = await onTest(previewEvent);
      setFeedback({ tone: res.ok ? "green" : "red", text: res.message });
    });

  const events: { key: keyof WebhookTarget; pt: string; en: string }[] = [
    { key: "notifyOnStart", pt: "Início", en: "Start" },
    { key: "notifyOnSuccess", pt: "Sucesso", en: "Success" },
    { key: "notifyOnFailure", pt: "Falha", en: "Failure" },
    { key: "notifyOnCancel", pt: "Cancelamento", en: "Cancellation" },
  ];

  const activePreviewEventMeta =
    WEBHOOK_PREVIEW_EVENTS.find((e) => e.id === previewEvent) ?? WEBHOOK_PREVIEW_EVENTS[0];

  return (
    <ForgeCard className="flex flex-col gap-[14px]">
      <div className="flex items-center justify-between gap-[12px] flex-wrap">
        <div className="flex items-center gap-[8px] min-w-0 flex-wrap">
          <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] truncate">
            {target.label.trim() || t(meta.label.pt, meta.label.en)}
          </h2>
          <ForgeStatusBadge tone={hasUrl ? "green" : "yellow"}>
            {hasUrl ? t("URL salva", "URL saved") : t("Sem URL", "No URL")}
          </ForgeStatusBadge>
          {template.mode === "custom" && (
            <ForgeStatusBadge tone="accent">
              {t("Personalizado", "Custom")}
            </ForgeStatusBadge>
          )}
          {preview?.cloudLink && (
            <ForgeStatusBadge tone="cyan">
              <span className="inline-flex items-center gap-[4px]">
                <Cloud className="w-[11px] h-[11px]" />
                {preview.cloudLink.providerName}
              </span>
            </ForgeStatusBadge>
          )}
        </div>
        <ForgeSwitch checked={target.enabled} onChange={(v) => patch({ enabled: v })} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[12px]">
        <ForgeFieldLabel label={t("Nome", "Name")}>
          <ForgeTextField
            value={target.label}
            onChange={(e) => patch({ label: e.target.value })}
            placeholder={t("#builds do estúdio", "#studio-builds")}
          />
        </ForgeFieldLabel>
        <ForgeFieldLabel label={t("Serviço", "Service")}>
          <ForgeSelect
            value={target.provider}
            onChange={(e) => patch({ provider: e.target.value as WebhookProvider })}
          >
            {WEBHOOK_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {t(p.label.pt, p.label.en)}
              </option>
            ))}
          </ForgeSelect>
        </ForgeFieldLabel>
      </div>

      <ForgeFieldLabel
        label={t("URL do webhook", "Webhook URL")}
        hint={
          hasUrl
            ? `${t("Atual", "Current")}: ${secretStatus?.maskedUrl ?? ""}`
            : t(
                "A URL fica apenas neste PC e nunca é exportada com o perfil.",
                "The URL stays on this PC and is never exported with the profile."
              )
        }
      >
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-[10px] min-w-0">
          <div className="min-w-[180px] flex-1">
            <ForgeTextField
              type="password"
              autoComplete="off"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={hasUrl ? t("•••••••• (salva)", "•••••••• (saved)") : meta.urlPlaceholder}
            />
          </div>
          <ForgeButton
            disabled={!urlInput.trim() || busy !== null}
            onClick={() => void handleSaveUrl()}
          >
            {busy === "save" ? t("Salvando…", "Saving…") : t("Salvar", "Save")}
          </ForgeButton>
          {hasUrl && (
            <ForgeButton
              variant="ghost"
              disabled={busy !== null}
              onClick={() => void handleClearUrl()}
            >
              {t("Limpar", "Clear")}
            </ForgeButton>
          )}
        </div>
      </ForgeFieldLabel>

      <ForgeFieldLabel
        label={t("Menção", "Mention")}
        hint={isEn ? meta.mentionHint.en : meta.mentionHint.pt}
      >
        <ForgeTextField
          value={target.mention}
          onChange={(e) => patch({ mention: e.target.value })}
          placeholder={meta.mentionPlaceholder}
        />
      </ForgeFieldLabel>

      <ForgeFieldLabel label={t("Enviar quando a build…", "Send when the build…")}>
        <div className="flex flex-wrap gap-x-[20px] gap-y-[6px]">
          {events.map((ev) => (
            <ForgeCheckbox
              key={ev.key}
              checked={Boolean(target[ev.key])}
              onChange={(v) => patch({ [ev.key]: v } as Partial<WebhookTarget>)}
              label={t(ev.pt, ev.en)}
            />
          ))}
        </div>
      </ForgeFieldLabel>

      {/* Collapsible Message Customizer & Real-Time Preview */}
      <div className="border-t border-[var(--divider)] pt-[12px] flex flex-col gap-[12px]">
        <button
          type="button"
          onClick={() => setCustomizeOpen((prev) => !prev)}
          className="flex items-center justify-between gap-[12px] w-full px-[12px] py-[9px] rounded-[11px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:border-[var(--profile-border)] transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-[8px] min-w-0">
            <SlidersHorizontal className="w-[14px] h-[14px] text-[var(--profile-ink)] shrink-0" />
            <div className="flex flex-col min-w-0">
              <span className="text-[12.5px] font-semibold text-[var(--label-primary)]">
                {t(
                  "Personalizar mensagem, link da nuvem e preview em tempo real",
                  "Customize message, cloud link & live preview"
                )}
              </span>
              <span className="text-[11px] text-[var(--label-secondary)] truncate">
                {template.mode === "custom"
                  ? t(
                      "Template personalizado com {chaves} ativo",
                      "Custom {keys} template active"
                    )
                  : t(
                      "Card padrão ativo · clique para ajustar chaves, campos ou visualizar como sai no canal",
                      "Default card active · click to edit keys, fields, or preview the final message"
                    )}
              </span>
            </div>
          </div>
          {customizeOpen ? (
            <ChevronUp className="w-[16px] h-[16px] text-[var(--label-secondary)] shrink-0" />
          ) : (
            <ChevronDown className="w-[16px] h-[16px] text-[var(--label-secondary)] shrink-0" />
          )}
        </button>

        {customizeOpen && (
          <div className="grid grid-cols-1 2xl:grid-cols-2 gap-[16px] items-start pt-[2px]">
            <WebhookTemplateEditor template={template} onChange={handleTemplateChange} />

            <div className="flex flex-col gap-[8px] min-w-0">
              <span className="text-[11.5px] leading-[15px] font-semibold text-[var(--label-secondary)] uppercase tracking-wider">
                {t("Preview em tempo real", "Live preview")}
              </span>
              <WebhookMessagePreview
                provider={target.provider}
                preview={preview}
                loading={previewLoading}
                selectedEvent={previewEvent}
                includeCloudLink={template.includeCloudLink}
                onSelectEvent={setPreviewEvent}
              />
            </div>
          </div>
        )}
      </div>

      {feedback && <ForgeCallout tone={feedback.tone}>{feedback.text}</ForgeCallout>}

      <div className="flex items-center justify-end gap-[10px] flex-wrap">
        <ForgeButton variant="ghost" size="sm" disabled={disabled} onClick={onRemove}>
          {t("Remover", "Remove")}
        </ForgeButton>
        <ForgeButton
          size="sm"
          disabled={!hasUrl || busy !== null}
          onClick={() => void handleTest()}
        >
          <Send className="w-[12px] h-[12px]" />
          {busy === "test"
            ? t("Enviando…", "Sending…")
            : t(
                `Enviar teste (${activePreviewEventMeta.pt})`,
                `Send test (${activePreviewEventMeta.en})`
              )}
        </ForgeButton>
      </div>
    </ForgeCard>
  );
};

import React, { useState } from "react";
import { useI18n } from "../i18n";
import type {
  WebhookProvider,
  WebhookSecretStatus,
  WebhookTarget,
  WebhookTestResult,
} from "../types/models";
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
  target: WebhookTarget;
  secretStatus: WebhookSecretStatus | undefined;
  disabled: boolean;
  onChange: (next: WebhookTarget) => void;
  onRemove: () => void;
  onSaveUrl: (url: string) => Promise<void>;
  onTest: () => Promise<WebhookTestResult>;
}> = ({ target, secretStatus, disabled, onChange, onRemove, onSaveUrl, onTest }) => {
  const { t, isEn } = useI18n();
  const [urlInput, setUrlInput] = useState("");
  const [busy, setBusy] = useState<"save" | "clear" | "test" | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "green" | "red"; text: string } | null>(
    null
  );
  const meta = getWebhookProviderMeta(target.provider);
  const hasUrl = secretStatus?.hasUrl ?? false;

  const patch = (partial: Partial<WebhookTarget>) => onChange({ ...target, ...partial });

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
      const res = await onTest();
      setFeedback({ tone: res.ok ? "green" : "red", text: res.message });
    });

  const events: { key: keyof WebhookTarget; pt: string; en: string }[] = [
    { key: "notifyOnStart", pt: "Início", en: "Start" },
    { key: "notifyOnSuccess", pt: "Sucesso", en: "Success" },
    { key: "notifyOnFailure", pt: "Falha", en: "Failure" },
    { key: "notifyOnCancel", pt: "Cancelamento", en: "Cancellation" },
  ];

  return (
    <ForgeCard className="flex flex-col gap-[14px]">
      <div className="flex items-center justify-between gap-[12px]">
        <div className="flex items-center gap-[10px] min-w-0">
          <h2 className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] truncate">
            {target.label.trim() || t(meta.label.pt, meta.label.en)}
          </h2>
          <ForgeStatusBadge tone={hasUrl ? "green" : "yellow"}>
            {hasUrl ? t("URL salva", "URL saved") : t("Sem URL", "No URL")}
          </ForgeStatusBadge>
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

      {feedback && <ForgeCallout tone={feedback.tone}>{feedback.text}</ForgeCallout>}

      <div className="flex items-center justify-end gap-[10px]">
        <ForgeButton variant="ghost" size="sm" disabled={disabled} onClick={onRemove}>
          {t("Remover", "Remove")}
        </ForgeButton>
        <ForgeButton
          size="sm"
          disabled={!hasUrl || busy !== null}
          onClick={() => void handleTest()}
        >
          {busy === "test" ? t("Enviando…", "Sending…") : t("Enviar teste", "Send test")}
        </ForgeButton>
      </div>
    </ForgeCard>
  );
};

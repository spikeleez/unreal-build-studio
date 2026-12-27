import React, { useEffect, useMemo, useState } from "react";
import { Send } from "lucide-react";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import type {
  BuildProfile,
  WebhookMessagePreview as WebhookMessagePreviewData,
  WebhookPreviewEvent,
  WebhookTarget,
} from "../../types/models";
import { normalizeWebhookTemplate, WEBHOOK_PREVIEW_EVENTS } from "../../utils/webhookTemplates";
import { ForgeButton, ForgeSelect } from "../ForgeUI";
import { SurfaceAdvanced } from "../surface/ForgeSurface";
import { WebhookMessageEditor } from "./WebhookMessageEditor";
import { WebhookMessagePreview } from "./WebhookMessagePreview";

const PREVIEW_DEBOUNCE_MS = 120;

export interface WebhookMessageSectionProps {
  profile: BuildProfile;
  target: WebhookTarget;
  canSend: boolean;
  sending: boolean;
  onChange: (next: WebhookTarget) => void;
  onTest: (event: WebhookPreviewEvent) => void;
}

/** The message of one destination: how it looks, a test, and its text. */
export const WebhookMessageSection: React.FC<WebhookMessageSectionProps> = ({
  profile,
  target,
  canSend,
  sending,
  onChange,
  onTest,
}) => {
  const { t } = useI18n();
  const [event, setEvent] = useState<WebhookPreviewEvent>("succeeded");
  const [preview, setPreview] = useState<WebhookMessagePreviewData | null>(null);
  const template = useMemo(() => normalizeWebhookTemplate(target.template), [target.template]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .previewWebhookMessage(profile, { ...target, template }, event)
        .then((next) => {
          if (!cancelled) setPreview(next);
        })
        .catch(() => undefined);
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [profile, target, template, event]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-[10px]">
        <div className="w-[160px]">
          <ForgeSelect
            aria-label={t("Momento da mensagem", "Moment of the message")}
            value={event}
            onChange={(e) => setEvent(e.target.value as WebhookPreviewEvent)}
          >
            {WEBHOOK_PREVIEW_EVENTS.map((option) => (
              <option key={option.id} value={option.id}>
                {t(option.pt, option.en)}
              </option>
            ))}
          </ForgeSelect>
        </div>
        <ForgeButton size="sm" disabled={!canSend || sending} onClick={() => onTest(event)}>
          <Send className="w-[12px] h-[12px]" />
          {sending ? t("Enviando…", "Sending…") : t("Enviar teste", "Send test")}
        </ForgeButton>
      </div>
      {preview && <WebhookMessagePreview provider={target.provider} preview={preview} />}
      <SurfaceAdvanced
        id="webhook_message"
        title={t("Editar mensagem", "Edit message")}
        summary={template.mode === "custom" ? t("Personalizada", "Custom") : t("Padrão", "Default")}
      >
        <WebhookMessageEditor
          layoutId={target.id}
          template={template}
          onChange={(next) => onChange({ ...target, template: next })}
        />
      </SurfaceAdvanced>
    </>
  );
};

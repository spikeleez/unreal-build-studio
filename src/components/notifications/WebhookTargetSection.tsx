import React, { useState } from "react";
import { BellRing, Trash2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import type {
  BuildProfile,
  WebhookPreviewEvent,
  WebhookSecretStatus,
  WebhookTarget,
} from "../../types/models";
import { ForgeChoiceButton } from "../ForgeChoiceButton";
import { ForgeButton, ForgeCallout, ForgeFieldLabel, ForgeSwitch, ForgeTextField } from "../ForgeUI";
import { SurfaceDisclosure } from "../surface/ForgeSurface";
import { getWebhookProviderMeta, WEBHOOK_EVENTS } from "./webhookProviders";
import { WebhookMessageSection } from "./WebhookMessageSection";

export interface WebhookTargetSectionProps {
  profile: BuildProfile;
  target: WebhookTarget;
  secret: WebhookSecretStatus | undefined;
  onChange: (next: WebhookTarget) => void;
  onSecretChange: (next: WebhookSecretStatus) => void;
  onRemove: () => void;
}

export const WebhookTargetSection: React.FC<WebhookTargetSectionProps> = ({
  profile,
  target,
  secret,
  onChange,
  onSecretChange,
  onRemove,
}) => {
  const { t } = useI18n();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  const meta = getWebhookProviderMeta(target.provider);
  const hasUrl = Boolean(secret?.hasUrl);
  const activeEvents = WEBHOOK_EVENTS.filter((event) => target[event.key]);
  const patch = (partial: Partial<WebhookTarget>) => onChange({ ...target, ...partial });

  const run = async (action: () => Promise<{ tone: "green" | "red"; text: string } | null>) => {
    setBusy(true);
    setFeedback(null);
    try {
      setFeedback(await action());
    } catch (e) {
      setFeedback({ tone: "red", text: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const saveUrl = () =>
    run(async () => {
      onSecretChange(await api.setWebhookUrl(profile.id, target.id, url.trim()));
      setUrl("");
      return null;
    });

  const sendTest = (event: WebhookPreviewEvent) =>
    run(async () => {
      const result = await api.testWebhook(profile, target.id, event);
      return { tone: result.ok ? "green" : "red", text: result.message };
    });

  const summary = !hasUrl
    ? t("Falta o endereço", "Missing address")
    : !target.enabled
      ? t("Desligado", "Off")
      : activeEvents.map((event) => t(event.pt, event.en)).join(", ") ||
        t("Nenhum momento escolhido", "No moment chosen");
  const labels = {
    url: t("Endereço do webhook", "Webhook address"),
    name: t("Nome", "Name"),
    mention: t("Quem marcar", "Who to mention"),
  };

  return (
    <SurfaceDisclosure
      id={target.id}
      title={target.label.trim() || meta.label}
      icon={<BellRing className="w-[15px] h-[15px]" />}
      summary={summary}
      defaultOpen
    >
      <ForgeFieldLabel
        label={labels.url}
        hint={
          hasUrl
            ? secret?.maskedUrl ?? undefined
            : t(
                "Fica só neste PC e não vai na configuração exportada.",
                "Stays on this PC and is not in the exported configuration."
              )
        }
      >
        <ForgeTextField
          type="password"
          autoComplete="off"
          aria-label={labels.url}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={hasUrl ? "••••••••" : meta.urlPlaceholder}
          actionLabel={t("Guardar", "Save")}
          actionDisabled={busy || !url.trim()}
          onAction={() => void saveUrl()}
        />
      </ForgeFieldLabel>
      <ForgeFieldLabel label={t("Avisar quando a build", "Notify when the build")}>
        <div className="flex flex-wrap gap-[6px]">
          {WEBHOOK_EVENTS.map((event) => (
            <ForgeChoiceButton
              key={event.key}
              role="checkbox"
              variant="outlined"
              active={target[event.key]}
              onClick={() => patch({ [event.key]: !target[event.key] })}
              className="h-[32px] px-[12px] rounded-[10px] text-[12px] font-medium"
            >
              {t(event.pt, event.en)}
            </ForgeChoiceButton>
          ))}
        </div>
      </ForgeFieldLabel>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-[12px]">
        <ForgeFieldLabel label={labels.name}>
          <ForgeTextField
            aria-label={labels.name}
            value={target.label}
            onChange={(e) => patch({ label: e.target.value })}
            placeholder={meta.label}
          />
        </ForgeFieldLabel>
        <ForgeFieldLabel label={labels.mention}>
          <ForgeTextField
            aria-label={labels.mention}
            value={target.mention}
            onChange={(e) => patch({ mention: e.target.value })}
            placeholder={meta.mentionPlaceholder}
          />
        </ForgeFieldLabel>
      </div>
      <WebhookMessageSection
        profile={profile}
        target={target}
        canSend={hasUrl}
        sending={busy}
        onChange={onChange}
        onTest={(event) => void sendTest(event)}
      />
      {feedback && <ForgeCallout tone={feedback.tone}>{feedback.text}</ForgeCallout>}
      <div className="flex items-center justify-between gap-[12px]">
        <ForgeSwitch
          ariaLabel={t("Ligado", "On")}
          checked={target.enabled}
          onChange={(v) => patch({ enabled: v })}
        />
        <ForgeButton size="sm" variant="ghost" onClick={onRemove}>
          <Trash2 className="w-[13px] h-[13px]" />
          {t("Remover", "Remove")}
        </ForgeButton>
      </div>
    </SurfaceDisclosure>
  );
};

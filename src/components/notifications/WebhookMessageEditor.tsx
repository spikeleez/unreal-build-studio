import React from "react";
import { useTokenInsertion } from "../../hooks/useTokenInsertion";
import { useI18n } from "../../i18n";
import type { WebhookMessageTemplate } from "../../types/models";
import {
  DEFAULT_ENABLED_FIELD_KEYS,
  WEBHOOK_SUMMARY_FIELDS,
  WEBHOOK_TEMPLATE_PRESETS,
  WEBHOOK_TEMPLATE_TOKENS,
} from "../../utils/webhookTemplates";
import { ForgeChoiceButton } from "../ForgeChoiceButton";
import { ForgeSegmentedControl, type ForgeSegmentedOption } from "../ForgeSegmentedControl";
import { ForgeTokenButton } from "../ForgeTokenButton";
import { ForgeButton, ForgeCheckbox, ForgeFieldLabel, ForgeTextField } from "../ForgeUI";

type TemplateField = "titleTemplate" | "bodyTemplate" | "footerTemplate";

const CUSTOM_FIELDS: readonly TemplateField[] = ["titleTemplate", "bodyTemplate", "footerTemplate"];
const STANDARD_FIELDS: readonly TemplateField[] = ["bodyTemplate"];

export const WebhookMessageEditor: React.FC<{
  /** Keeps the sliding highlight of each destination apart. */
  layoutId: string;
  template: WebhookMessageTemplate;
  onChange: (next: WebhookMessageTemplate) => void;
}> = ({ layoutId, template, onChange }) => {
  const { t, lang } = useI18n();
  const custom = template.mode === "custom";
  const patch = (partial: Partial<WebhookMessageTemplate>) => onChange({ ...template, ...partial });
  const insertion = useTokenInsertion<TemplateField>(
    custom ? CUSTOM_FIELDS : STANDARD_FIELDS,
    "bodyTemplate",
    (field) => template[field],
    (field, value) => patch({ [field]: value })
  );

  const enabledFields = new Set(
    template.enabledFields.length === 0 ? DEFAULT_ENABLED_FIELD_KEYS : template.enabledFields
  );

  const toggleField = (key: string) => {
    if (!enabledFields.delete(key)) enabledFields.add(key);
    patch({
      enabledFields: WEBHOOK_SUMMARY_FIELDS.map((field) => field.key).filter((k) =>
        enabledFields.has(k)
      ),
    });
  };

  const modes: readonly ForgeSegmentedOption<WebhookMessageTemplate["mode"]>[] = [
    { id: "standard", label: t("Card padrão", "Default card") },
    { id: "custom", label: t("Escrever a minha", "Write my own") },
  ];
  const labels = {
    title: t("Título", "Title"),
    body: custom ? t("Mensagem", "Message") : t("Texto extra", "Extra text"),
    footer: t("Rodapé", "Footer"),
    cloudUrl: t("Outro link no lugar do automático", "Another link instead of the automatic one"),
  };

  return (
    <div className="flex flex-col gap-[14px] min-w-0">
      <ForgeSegmentedControl
        layoutId={`${layoutId}-mode`}
        label={t("Formato da mensagem", "Message format")}
        options={modes}
        value={template.mode}
        onChange={(mode) => patch({ mode })}
      />

      {custom && (
        <>
          <div className="flex flex-wrap items-center gap-[6px]">
            <span className="text-[12px] leading-[16px] text-[var(--label-secondary)]">
              {t("Começar de", "Start from")}
            </span>
            {WEBHOOK_TEMPLATE_PRESETS.filter((preset) => preset.id !== "classic").map((preset) => (
              <ForgeButton
                key={preset.id}
                size="sm"
                variant="ghost"
                title={t(preset.descPt, preset.descEn)}
                onClick={() => onChange(preset.apply(lang, template))}
              >
                {t(preset.pt, preset.en)}
              </ForgeButton>
            ))}
          </div>
          <ForgeFieldLabel label={labels.title}>
            <ForgeTextField
              aria-label={labels.title}
              value={template.titleTemplate}
              {...insertion.bind("titleTemplate")}
              onChange={(e) => patch({ titleTemplate: e.target.value })}
              placeholder="{emoji} {eventLabel} · {project} v{version} (#{build})"
            />
          </ForgeFieldLabel>
        </>
      )}

      <ForgeFieldLabel label={labels.body}>
        <textarea
          aria-label={labels.body}
          rows={custom ? 5 : 2}
          value={template.bodyTemplate}
          {...insertion.bind("bodyTemplate")}
          onChange={(e) => patch({ bodyTemplate: e.target.value })}
          placeholder={"{#cloud}Download: {cloudLink}{/cloud}"}
          className="w-full min-h-[62px] resize-y rounded-[12px] border border-[var(--border-control)] bg-[var(--surface-input)] px-[12px] py-[10px] font-mono-code text-[12px] leading-[18px] text-[var(--label-primary)] placeholder:text-[var(--label-tertiary)] outline-none focus:border-[var(--profile-accent)]"
        />
      </ForgeFieldLabel>

      {custom && (
        <ForgeFieldLabel label={labels.footer}>
          <ForgeTextField
            aria-label={labels.footer}
            value={template.footerTemplate}
            {...insertion.bind("footerTemplate")}
            onChange={(e) => patch({ footerTemplate: e.target.value })}
            placeholder="Unreal Build Studio"
          />
        </ForgeFieldLabel>
      )}

      <div className="flex flex-wrap gap-[6px]">
        {WEBHOOK_TEMPLATE_TOKENS.map((item) => (
          <ForgeTokenButton
            key={item.token}
            token={item.token}
            title={t(item.pt, item.en)}
            onInsert={insertion.insert}
          />
        ))}
      </div>

      {custom && (
        <ForgeCheckbox
          checked={template.showSummaryFields}
          onChange={(v) => patch({ showSummaryFields: v })}
          label={t("Mostrar os dados da build embaixo", "Show the build details below")}
        />
      )}

      {(!custom || template.showSummaryFields) && (
        <div className="flex flex-wrap gap-[6px]">
          {WEBHOOK_SUMMARY_FIELDS.filter(
            (field) => field.key !== "cloud" || template.includeCloudLink
          ).map((field) => (
            <ForgeChoiceButton
              key={field.key}
              role="checkbox"
              variant="outlined"
              active={enabledFields.has(field.key)}
              onClick={() => toggleField(field.key)}
              className="h-[28px] px-[10px] rounded-[9px] text-[11.5px] font-medium"
            >
              {t(field.pt, field.en)}
            </ForgeChoiceButton>
          ))}
        </div>
      )}

      <ForgeCheckbox
        checked={template.includeCloudLink}
        onChange={(v) => patch({ includeCloudLink: v })}
        label={t("Mandar o link da build na nuvem", "Send the cloud link of the build")}
      />
      {template.includeCloudLink && (
        <ForgeFieldLabel label={labels.cloudUrl}>
          <ForgeTextField
            aria-label={labels.cloudUrl}
            value={template.cloudLinkOverride}
            onChange={(e) => patch({ cloudLinkOverride: e.target.value })}
            placeholder="https://drive.google.com/drive/folders/…"
          />
        </ForgeFieldLabel>
      )}
    </div>
  );
};

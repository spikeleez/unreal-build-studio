import React, { useMemo, useRef, useState } from "react";
import { Cloud, RotateCcw, Sparkles } from "lucide-react";
import { useI18n } from "../i18n";
import type { WebhookMessageTemplate } from "../types/models";
import {
  DEFAULT_ENABLED_FIELD_KEYS,
  DEFAULT_WEBHOOK_TEMPLATE,
  WEBHOOK_SUMMARY_FIELDS,
  WEBHOOK_TEMPLATE_PRESETS,
  WEBHOOK_TEMPLATE_TOKENS,
  type WebhookTokenMeta,
} from "../utils/webhookTemplates";
import {
  ForgeButton,
  ForgeCheckbox,
  ForgeFieldLabel,
  ForgeSwitch,
  ForgeTextField,
} from "./ForgeUI";

type EditableTemplateField = "titleTemplate" | "bodyTemplate" | "footerTemplate";

const TOKEN_GROUPS: {
  id: WebhookTokenMeta["group"];
  pt: string;
  en: string;
}[] = [
  { id: "cloud", pt: "Nuvem (só se for nuvem)", en: "Cloud (cloud folders only)" },
  { id: "build", pt: "Build", en: "Build" },
  { id: "git_steam", pt: "Git & Steam", en: "Git & Steam" },
  { id: "extra", pt: "Extras", en: "Extras" },
];

export const WebhookTemplateEditor: React.FC<{
  template: WebhookMessageTemplate;
  onChange: (next: WebhookMessageTemplate) => void;
}> = ({ template, onChange }) => {
  const { t, lang } = useI18n();
  const [activeField, setActiveField] = useState<EditableTemplateField>("bodyTemplate");
  const cursorRef = useRef<
    Partial<Record<EditableTemplateField, { start: number; end: number }>>
  >({});

  const patch = (partial: Partial<WebhookMessageTemplate>) => {
    onChange({ ...template, ...partial });
  };

  const trackCursor = (
    field: EditableTemplateField,
    el: HTMLInputElement | HTMLTextAreaElement
  ) => {
    setActiveField(field);
    cursorRef.current[field] = {
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  };

  const insertToken = (token: string) => {
    const targetField: EditableTemplateField =
      template.mode === "standard" ? "bodyTemplate" : activeField;
    const current = template[targetField] ?? "";
    const sel = cursorRef.current[targetField];
    if (sel && sel.start >= 0 && sel.start <= current.length) {
      const next = current.slice(0, sel.start) + token + current.slice(sel.end);
      cursorRef.current[targetField] = {
        start: sel.start + token.length,
        end: sel.start + token.length,
      };
      patch({ [targetField]: next });
    } else {
      const needsSpace =
        current.length > 0 &&
        !current.endsWith(" ") &&
        !current.endsWith("\n") &&
        !token.startsWith("{#");
      const separator = token.startsWith("{#") && current.length > 0 && !current.endsWith("\n")
        ? "\n"
        : needsSpace
        ? " "
        : "";
      patch({ [targetField]: `${current}${separator}${token}` });
    }
  };

  const activeFieldSet = useMemo(() => {
    return new Set(
      template.enabledFields.length === 0 ? DEFAULT_ENABLED_FIELD_KEYS : template.enabledFields
    );
  }, [template.enabledFields]);

  const toggleSummaryField = (key: string) => {
    const next = new Set(activeFieldSet);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    const ordered = WEBHOOK_SUMMARY_FIELDS.map((f) => f.key).filter((k) => next.has(k));
    const matchesDefault =
      ordered.length === DEFAULT_ENABLED_FIELD_KEYS.length &&
      ordered.every((k, idx) => k === DEFAULT_ENABLED_FIELD_KEYS[idx]);
    patch({ enabledFields: matchesDefault ? [] : ordered });
  };

  const handleReset = () => {
    onChange({
      ...DEFAULT_WEBHOOK_TEMPLATE,
      includeCloudLink: template.includeCloudLink,
      cloudLinkOverride: template.cloudLinkOverride,
    });
  };

  const isCustom = template.mode === "custom";
  const showFieldPicker = !isCustom || template.showSummaryFields;

  return (
    <div className="flex flex-col gap-[14px] min-w-0">
      {/* Cloud link settings */}
      <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-primary)] p-[12px] flex flex-col gap-[10px]">
        <div className="flex items-start justify-between gap-[12px]">
          <div className="flex items-start gap-[8px] min-w-0">
            <Cloud className="w-[15px] h-[15px] text-[var(--profile-ink)] shrink-0 mt-[2px]" />
            <div className="flex flex-col gap-[2px] min-w-0">
              <span className="text-[12.5px] leading-[16px] font-semibold text-[var(--label-primary)]">
                {t("Link automático para pastas na nuvem", "Automatic link for cloud folders")}
              </span>
              <span className="text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
                {t(
                  "Identifica automaticamente Google Drive, Dropbox e OneDrive na pasta de saída, no ZIP ou nos destinos de armazenamento. Pastas locais do PC nunca são expostas.",
                  "Automatically detects Google Drive, Dropbox, and OneDrive from the output folder, ZIP folder, or storage targets. Local PC paths are never exposed."
                )}
              </span>
            </div>
          </div>
          <ForgeSwitch
            checked={template.includeCloudLink}
            onChange={(v) => patch({ includeCloudLink: v })}
          />
        </div>

        {template.includeCloudLink && (
          <ForgeFieldLabel
            label={t("Link manual de substituição (opcional)", "Manual cloud URL override (optional)")}
            hint={t(
              "Deixe vazio para detecção automática. Útil para pastas compartilhadas específicas ou serviços como MEGA/Nextcloud.",
              "Leave empty for automatic detection. Useful for custom shared links or services like MEGA/Nextcloud."
            )}
          >
            <ForgeTextField
              value={template.cloudLinkOverride}
              onChange={(e) => patch({ cloudLinkOverride: e.target.value })}
              placeholder="https://drive.google.com/drive/folders/…"
            />
          </ForgeFieldLabel>
        )}
      </div>

      {/* Mode + Presets */}
      <div className="flex flex-col gap-[8px]">
        <div className="flex items-center justify-between gap-[8px] flex-wrap">
          <span className="text-[11.5px] leading-[15px] font-semibold text-[var(--label-secondary)] uppercase tracking-wider">
            {t("Formato da mensagem", "Message format")}
          </span>
          <div className="flex items-center gap-[6px] flex-wrap">
            {WEBHOOK_TEMPLATE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={t(preset.descPt, preset.descEn)}
                onClick={() => onChange(preset.apply(lang, template))}
                className="inline-flex items-center gap-[4px] px-[9px] py-[4px] rounded-[8px] border border-[var(--divider)] bg-[var(--fill-primary)] hover:border-[var(--profile-border)] hover:text-[var(--profile-ink)] text-[11px] font-medium text-[var(--label-secondary)] transition-colors cursor-pointer"
              >
                <Sparkles className="w-[11px] h-[11px]" />
                {t(preset.pt, preset.en)}
              </button>
            ))}
            <ForgeButton variant="ghost" size="sm" onClick={handleReset}>
              <RotateCcw className="w-[11px] h-[11px]" />
              {t("Restaurar padrão", "Reset default")}
            </ForgeButton>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-[8px]">
          <button
            type="button"
            onClick={() => patch({ mode: "standard" })}
            className={`text-left px-[12px] py-[9px] rounded-[10px] border transition-colors cursor-pointer ${
              !isCustom
                ? "bg-[var(--profile-soft)] border-[var(--profile-border)] text-[var(--label-primary)]"
                : "bg-[var(--fill-primary)] border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
            }`}
          >
            <div className="text-[12.5px] font-semibold">
              {t("Card padrão", "Default card")}
            </div>
            <div className="text-[11px] opacity-80">
              {t(
                "Visual clássico + campos configuráveis e link na nuvem",
                "Classic visual + toggleable fields and cloud link"
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => patch({ mode: "custom" })}
            className={`text-left px-[12px] py-[9px] rounded-[10px] border transition-colors cursor-pointer ${
              isCustom
                ? "bg-[var(--profile-soft)] border-[var(--profile-border)] text-[var(--label-primary)]"
                : "bg-[var(--fill-primary)] border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
            }`}
          >
            <div className="text-[12.5px] font-semibold">
              {t("Personalizado com chaves", "Custom with keys")}
            </div>
            <div className="text-[11px] opacity-80">
              {t(
                "Edite título, corpo e rodapé usando {chaves}",
                "Customize title, body, and footer with {keys}"
              )}
            </div>
          </button>
        </div>
      </div>

      {/* Custom Title / Body / Footer inputs */}
      {isCustom && (
        <ForgeFieldLabel
          label={t("Título personalizado", "Custom title")}
          hint={t(
            "Deixe vazio para usar o título padrão com emoji e versão.",
            "Leave empty to use the default title with emoji and version."
          )}
        >
          <ForgeTextField
            value={template.titleTemplate}
            onFocus={(e) => trackCursor("titleTemplate", e.currentTarget)}
            onClick={(e) => trackCursor("titleTemplate", e.currentTarget)}
            onKeyUp={(e) => trackCursor("titleTemplate", e.currentTarget)}
            onChange={(e) => {
              trackCursor("titleTemplate", e.currentTarget);
              patch({ titleTemplate: e.target.value });
            }}
            placeholder="{emoji} {eventLabel} · {project} v{version} (#{build})"
          />
        </ForgeFieldLabel>
      )}

      <ForgeFieldLabel
        label={
          isCustom
            ? t("Corpo da mensagem (aceita Markdown e chaves)", "Message body (supports Markdown & keys)")
            : t("Texto extra acima dos campos (opcional)", "Extra note above fields (optional)")
        }
        hint={t(
          "Use {#cloud}...{/cloud} para exibir uma linha somente quando a build for salva na nuvem.",
          "Use {#cloud}...{/cloud} to show a line only when the build is saved to cloud storage."
        )}
      >
        <textarea
          rows={isCustom ? 4 : 2}
          value={template.bodyTemplate}
          onFocus={(e) => trackCursor("bodyTemplate", e.currentTarget)}
          onClick={(e) => trackCursor("bodyTemplate", e.currentTarget)}
          onKeyUp={(e) => trackCursor("bodyTemplate", e.currentTarget)}
          onChange={(e) => {
            trackCursor("bodyTemplate", e.currentTarget);
            patch({ bodyTemplate: e.target.value });
          }}
          placeholder={
            isCustom
              ? t(
                  "Ex.: Build pronta por **{author}** ({duration})\n{#cloud}☁️ Baixar arquivos: {cloudLink}{/cloud}",
                  "E.g. Build ready by **{author}** ({duration})\n{#cloud}☁️ Download files: {cloudLink}{/cloud}"
                )
              : t(
                  "Opcional. Ex.: {#releaseNotes}📝 {releaseNotes}{/releaseNotes}",
                  "Optional. E.g. {#releaseNotes}📝 {releaseNotes}{/releaseNotes}"
                )
          }
          className="w-full rounded-[12px] border border-[var(--border-control)] bg-[var(--fill-primary)] px-[12px] py-[10px] text-[12.5px] leading-[18px] text-[var(--label-primary)] placeholder:text-[var(--label-tertiary)] font-mono focus:outline-none focus:border-[var(--profile-border)] resize-y min-h-[62px]"
        />
      </ForgeFieldLabel>

      {/* Clickable token shelf */}
      <div className="rounded-[12px] border border-[var(--divider)] bg-[var(--fill-primary)] p-[10px] flex flex-col gap-[8px]">
        <div className="flex items-center justify-between gap-[8px]">
          <span className="text-[11px] font-semibold text-[var(--label-secondary)]">
            {t(
              "Clique em uma chave para inserir no campo ativo:",
              "Click a key to insert into the active field:"
            )}
          </span>
          <span className="text-[10.5px] font-mono text-[var(--profile-ink)]">
            {activeField === "titleTemplate" && isCustom
              ? t("Título", "Title")
              : activeField === "footerTemplate" && isCustom
              ? t("Rodapé", "Footer")
              : t("Mensagem", "Message")}
          </span>
        </div>

        <div className="flex flex-col gap-[6px]">
          {TOKEN_GROUPS.map((group) => {
            const items = WEBHOOK_TEMPLATE_TOKENS.filter((tk) => tk.group === group.id);
            return (
              <div key={group.id} className="flex flex-wrap items-center gap-[5px]">
                <span className="text-[10.5px] font-medium text-[var(--label-tertiary)] mr-[2px] min-w-[92px]">
                  {t(group.pt, group.en)}:
                </span>
                {items.map((item) => (
                  <button
                    key={item.token}
                    type="button"
                    title={t(item.pt, item.en)}
                    onClick={() => insertToken(item.token)}
                    className={`px-[7px] py-[3px] rounded-[6px] border text-[11px] font-mono transition-colors cursor-pointer ${
                      group.id === "cloud"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                        : "border-[var(--divider)] bg-[var(--surface-elevated)] text-[var(--label-primary)] hover:border-[var(--profile-border)] hover:text-[var(--profile-ink)]"
                    }`}
                  >
                    {item.token}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {isCustom && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-[12px] items-start">
          <ForgeFieldLabel label={t("Rodapé (opcional)", "Footer (optional)")}>
            <ForgeTextField
              value={template.footerTemplate}
              onFocus={(e) => trackCursor("footerTemplate", e.currentTarget)}
              onClick={(e) => trackCursor("footerTemplate", e.currentTarget)}
              onKeyUp={(e) => trackCursor("footerTemplate", e.currentTarget)}
              onChange={(e) => {
                trackCursor("footerTemplate", e.currentTarget);
                patch({ footerTemplate: e.target.value });
              }}
              placeholder="Unreal Build Studio"
            />
          </ForgeFieldLabel>

          <div className="pt-[24px]">
            <ForgeCheckbox
              checked={template.showSummaryFields}
              onChange={(v) => patch({ showSummaryFields: v })}
              label={t(
                "Exibir campos estruturados abaixo da mensagem",
                "Show structured fields below the message"
              )}
            />
          </div>
        </div>
      )}

      {/* Summary fields selector */}
      {showFieldPicker && (
        <div className="flex flex-col gap-[6px]">
          <span className="text-[11.5px] leading-[15px] font-medium text-[var(--label-secondary)]">
            {t("Campos exibidos no card", "Fields shown on the card")}
          </span>
          <div className="flex flex-wrap gap-[6px]">
            {WEBHOOK_SUMMARY_FIELDS.map((field) => {
              const checked = activeFieldSet.has(field.key);
              const disabledCloud = field.key === "cloud" && !template.includeCloudLink;
              return (
                <button
                  key={field.key}
                  type="button"
                  disabled={disabledCloud}
                  onClick={() => toggleSummaryField(field.key)}
                  className={`px-[9px] py-[4px] rounded-[8px] border text-[11.5px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    checked && !disabledCloud
                      ? "bg-[var(--profile-soft)] border-[var(--profile-border)] text-[var(--profile-ink)]"
                      : "bg-[var(--fill-primary)] border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                  }`}
                >
                  {checked && !disabledCloud ? "✓ " : "+ "}
                  {t(field.pt, field.en)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

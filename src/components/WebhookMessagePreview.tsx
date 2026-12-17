import React, { useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Check,
  Cloud,
  CloudOff,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  RefreshCw,
} from "lucide-react";
import { useI18n } from "../i18n";
import type {
  WebhookMessagePreview as WebhookMessagePreviewData,
  WebhookPreviewEvent,
  WebhookProvider,
} from "../types/models";
import { WEBHOOK_PREVIEW_EVENTS } from "../utils/webhookTemplates";

function accentHex(rgb: number): string {
  return `#${(rgb & 0xffffff).toString(16).padStart(6, "0")}`;
}

function formatPreviewTime(iso: string, isEn: boolean): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return isEn ? "Today" : "Hoje";
  }
  return date.toLocaleString(isEn ? "en-US" : "pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function openExternal(url: string) {
  openUrl(url).catch(() => {
    window.open(url, "_blank", "noopener,noreferrer");
  });
}

/** Lightweight inline renderer for Discord/Slack markdown snippets (`**bold**`, `*bold*`, `` `code` ``, `[text](url)`, `<url|text>`). */
const RichTextLine: React.FC<{
  text: string;
  provider: WebhookProvider;
  linkClassName: string;
  codeClassName: string;
}> = ({ text, provider, linkClassName, codeClassName }) => {
  const tokens = useMemo(() => {
    const pattern =
      provider === "slack"
        ? /(<https?:\/\/[^|>\s]+\|[^>]+>|<https?:\/\/[^>\s]+>|`[^`]+`|\*[^*]+\*)/g
        : /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|`[^`]+`|\*\*[^*]+\*\*|https?:\/\/[^\s]+)/g;
    return text.split(pattern).filter((part) => part.length > 0);
  }, [text, provider]);

  return (
    <>
      {tokens.map((part, idx) => {
        if (provider === "slack" && part.startsWith("<http") && part.endsWith(">")) {
          const inner = part.slice(1, -1);
          const pipe = inner.indexOf("|");
          const url = pipe >= 0 ? inner.slice(0, pipe) : inner;
          const label = pipe >= 0 ? inner.slice(pipe + 1) : inner;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => openExternal(url)}
              className={linkClassName}
            >
              {label}
              <ExternalLink className="w-[11px] h-[11px] inline ml-[3px] -mt-[2px]" />
            </button>
          );
        }
        if (provider !== "slack") {
          const mdLink = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
          if (mdLink) {
            return (
              <button
                key={idx}
                type="button"
                onClick={() => openExternal(mdLink[2])}
                className={linkClassName}
              >
                {mdLink[1]}
                <ExternalLink className="w-[11px] h-[11px] inline ml-[3px] -mt-[2px]" />
              </button>
            );
          }
          if (/^https?:\/\/\S+$/.test(part)) {
            return (
              <button
                key={idx}
                type="button"
                onClick={() => openExternal(part)}
                className={linkClassName}
              >
                {part}
                <ExternalLink className="w-[11px] h-[11px] inline ml-[3px] -mt-[2px]" />
              </button>
            );
          }
        }
        if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
          return (
            <code key={idx} className={codeClassName}>
              {part.slice(1, -1)}
            </code>
          );
        }
        if (provider === "slack" && part.startsWith("*") && part.endsWith("*") && part.length >= 2) {
          return (
            <strong key={idx} className="font-semibold">
              {part.slice(1, -1)}
            </strong>
          );
        }
        if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
          return (
            <strong key={idx} className="font-semibold">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};

const RichTextBlock: React.FC<{
  text: string;
  provider: WebhookProvider;
  linkClassName: string;
  codeClassName: string;
  codeBlockClassName: string;
}> = ({ text, provider, linkClassName, codeClassName, codeBlockClassName }) => {
  const segments = useMemo(() => {
    const parts: { kind: "code" | "text"; content: string }[] = [];
    const regex = /```(?:\w*\n)?([\s\S]*?)```/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ kind: "text", content: text.slice(lastIndex, match.index) });
      }
      parts.push({ kind: "code", content: match[1].trim() });
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) {
      parts.push({ kind: "text", content: text.slice(lastIndex) });
    }
    return parts;
  }, [text]);

  return (
    <div className="flex flex-col gap-[6px]">
      {segments.map((seg, sIdx) =>
        seg.kind === "code" ? (
          <pre key={sIdx} className={codeBlockClassName}>
            {seg.content}
          </pre>
        ) : (
          <div key={sIdx} className="flex flex-col gap-[2px]">
            {seg.content.split("\n").map((line, lIdx) =>
              line.trim() === "" ? (
                <div key={lIdx} className="h-[4px]" />
              ) : (
                <div key={lIdx} className="break-words">
                  <RichTextLine
                    text={line}
                    provider={provider}
                    linkClassName={linkClassName}
                    codeClassName={codeClassName}
                  />
                </div>
              )
            )}
          </div>
        )
      )}
    </div>
  );
};

export const WebhookMessagePreview: React.FC<{
  provider: WebhookProvider;
  preview: WebhookMessagePreviewData | null;
  loading: boolean;
  selectedEvent: WebhookPreviewEvent;
  includeCloudLink: boolean;
  onSelectEvent: (ev: WebhookPreviewEvent) => void;
}> = ({
  provider,
  preview,
  loading,
  selectedEvent,
  includeCloudLink,
  onSelectEvent,
}) => {
  const { t, isEn } = useI18n();
  const [viewMode, setViewMode] = useState<"visual" | "json">(
    provider === "generic_json" ? "json" : "visual"
  );
  const [copiedJson, setCopiedJson] = useState(false);

  const effectiveView = provider === "generic_json" ? "json" : viewMode;
  const formattedJson = useMemo(
    () => (preview ? JSON.stringify(preview.rawPayload, null, 2) : "{}"),
    [preview]
  );

  const handleCopyJson = () => {
    void navigator.clipboard.writeText(formattedJson);
    setCopiedJson(true);
    window.setTimeout(() => setCopiedJson(false), 1600);
  };

  const accent = accentHex(preview?.accentRgb ?? 0x22c55e);
  const timeStr = preview ? formatPreviewTime(preview.timestamp, isEn) : "";
  const cloud = preview?.cloudLink ?? null;

  return (
    <div className="flex flex-col gap-[10px] min-w-0">
      {/* Header row: Event selector + Visual/JSON toggle */}
      <div className="flex items-center justify-between gap-[8px] flex-wrap">
        <div className="flex items-center gap-[4px] flex-wrap">
          {WEBHOOK_PREVIEW_EVENTS.map((ev) => {
            const active = selectedEvent === ev.id;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onSelectEvent(ev.id)}
                className={`px-[9px] py-[4px] rounded-[8px] text-[11px] leading-[14px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--profile-soft)] border-[var(--profile-border)] text-[var(--profile-ink)]"
                    : "bg-[var(--fill-primary)] border-[var(--divider)] text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                <span className="mr-[4px]">{ev.emoji}</span>
                {t(ev.pt, ev.en)}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-[6px]">
          {loading && (
            <RefreshCw className="w-[12px] h-[12px] text-[var(--label-tertiary)] animate-spin" />
          )}
          {provider !== "generic_json" && (
            <div className="inline-flex rounded-[8px] border border-[var(--divider)] bg-[var(--fill-primary)] p-[2px]">
              <button
                type="button"
                onClick={() => setViewMode("visual")}
                className={`inline-flex items-center gap-[4px] px-[8px] py-[3px] rounded-[6px] text-[11px] font-medium cursor-pointer transition-colors ${
                  effectiveView === "visual"
                    ? "bg-[var(--surface-elevated)] text-[var(--label-primary)] shadow-xs"
                    : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                <Eye className="w-[11px] h-[11px]" />
                {t("Preview", "Preview")}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("json")}
                className={`inline-flex items-center gap-[4px] px-[8px] py-[3px] rounded-[6px] text-[11px] font-medium cursor-pointer transition-colors ${
                  effectiveView === "json"
                    ? "bg-[var(--surface-elevated)] text-[var(--label-primary)] shadow-xs"
                    : "text-[var(--label-secondary)] hover:text-[var(--label-primary)]"
                }`}
              >
                <Code2 className="w-[11px] h-[11px]" />
                JSON
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Cloud detection status pill */}
      <div
        className={`flex items-center justify-between gap-[10px] flex-wrap px-[12px] py-[8px] rounded-[10px] border text-[11.5px] leading-[15px] ${
          cloud
            ? "bg-emerald-500/10 border-emerald-500/25 text-[var(--label-primary)]"
            : "bg-[var(--fill-primary)] border-[var(--divider)] text-[var(--label-secondary)]"
        }`}
      >
        <div className="flex items-center gap-[8px] min-w-0">
          {cloud ? (
            <Cloud className="w-[14px] h-[14px] text-emerald-400 shrink-0" />
          ) : (
            <CloudOff className="w-[14px] h-[14px] text-[var(--label-tertiary)] shrink-0" />
          )}
          <span className="truncate">
            {cloud ? (
              <>
                <strong className="font-semibold text-emerald-400">
                  {cloud.matchScope === "custom_url"
                    ? t("Link de nuvem manual", "Custom cloud link")
                    : t(`${cloud.providerName} detectado`, `${cloud.providerName} detected`)}
                </strong>
                {" · "}
                <span className="text-[var(--label-secondary)]">{cloud.displayLabel}</span>
              </>
            ) : includeCloudLink ? (
              t(
                "Pasta de saída local — nenhum link ou caminho do PC será exposto na mensagem.",
                "Local output folder — no PC path or cloud link will be exposed in the message."
              )
            ) : (
              t(
                "Link automático da nuvem desativado para este destino.",
                "Automatic cloud link is disabled for this destination."
              )
            )}
          </span>
        </div>

        {cloud && (
          <button
            type="button"
            onClick={() => openExternal(cloud.url)}
            className="inline-flex items-center gap-[4px] text-[11px] font-medium text-emerald-400 hover:underline cursor-pointer shrink-0"
          >
            {t("Testar link", "Test link")}
            <ExternalLink className="w-[11px] h-[11px]" />
          </button>
        )}
      </div>

      {/* Visual / JSON Preview surface */}
      {effectiveView === "json" ? (
        <div className="relative rounded-[12px] border border-[var(--divider)] bg-[#141519] overflow-hidden">
          <div className="flex items-center justify-between px-[12px] py-[7px] border-b border-white/10 text-[11px] text-white/60">
            <span className="font-mono">POST · application/json</span>
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-[4px] text-white/75 hover:text-white cursor-pointer"
            >
              {copiedJson ? (
                <>
                  <Check className="w-[12px] h-[12px] text-emerald-400" />
                  {t("Copiado", "Copied")}
                </>
              ) : (
                <>
                  <Copy className="w-[12px] h-[12px]" />
                  {t("Copiar JSON", "Copy JSON")}
                </>
              )}
            </button>
          </div>
          <pre className="p-[12px] m-0 text-[11.5px] leading-[17px] font-mono text-emerald-200/90 overflow-x-auto max-h-[340px] overflow-y-auto">
            {formattedJson}
          </pre>
        </div>
      ) : provider === "discord" ? (
        /* Authentic Discord Embed Mockup */
        <div className="rounded-[12px] border border-white/10 bg-[#313338] p-[14px] text-[#dbdee1] font-sans shadow-inner">
          <div className="flex items-start gap-[12px]">
            {/* Bot avatar */}
            <div className="w-[38px] h-[38px] rounded-full bg-[#5865f2] flex items-center justify-center shrink-0 text-white font-bold text-[13px] shadow-sm select-none">
              UB
            </div>

            <div className="flex flex-col gap-[4px] min-w-0 flex-1">
              {/* Username + APP badge + timestamp */}
              <div className="flex items-center gap-[6px] flex-wrap">
                <span className="text-[14px] font-semibold text-white leading-[18px]">
                  Unreal Build Studio
                </span>
                <span className="px-[5px] py-[1px] rounded-[3px] bg-[#5865f2] text-[10px] font-semibold text-white tracking-wide uppercase">
                  APP
                </span>
                <span className="text-[11px] text-[#949ba4]">{timeStr}</span>
              </div>

              {/* Mention pill */}
              {preview?.mention && (
                <div className="mt-[1px]">
                  <span className="inline-block px-[5px] py-[1px] rounded-[4px] bg-[#5865f2]/30 text-[#c9cdfb] text-[13px] font-medium">
                    {preview.mention}
                  </span>
                </div>
              )}

              {/* Embed card */}
              <div
                className="mt-[3px] rounded-[4px] bg-[#2b2d31] border-l-[4px] px-[14px] py-[12px] flex flex-col gap-[10px] max-w-[520px]"
                style={{ borderLeftColor: accent }}
              >
                <div className="text-[14px] leading-[19px] font-semibold text-white break-words">
                  {preview?.title ?? "…"}
                </div>

                {preview?.body && (
                  <div className="text-[13px] leading-[18px] text-[#dbdee1]">
                    <RichTextBlock
                      text={preview.body}
                      provider="discord"
                      linkClassName="text-[#00a8fc] hover:underline cursor-pointer font-medium inline-flex items-center"
                      codeClassName="px-[4px] py-[1px] rounded-[3px] bg-[#1e1f22] text-[#e2e5e9] font-mono text-[12px]"
                      codeBlockClassName="p-[8px] rounded-[4px] bg-[#1e1f22] border border-white/5 text-[#dbdee1] font-mono text-[11.5px] whitespace-pre-wrap break-words m-0"
                    />
                  </div>
                )}

                {preview && preview.fields.length > 0 && (
                  <div className="grid grid-cols-12 gap-x-[12px] gap-y-[10px]">
                    {preview.fields.map((field) => (
                      <div
                        key={field.key}
                        className={field.inline ? "col-span-4 min-w-0" : "col-span-12 min-w-0"}
                      >
                        <div className="text-[12px] leading-[16px] font-semibold text-white mb-[2px]">
                          {field.name}
                        </div>
                        <div className="text-[12.5px] leading-[17px] text-[#dbdee1] break-words">
                          <RichTextBlock
                            text={field.value}
                            provider="discord"
                            linkClassName="text-[#00a8fc] hover:underline cursor-pointer font-medium inline-flex items-center"
                            codeClassName="px-[4px] py-[1px] rounded-[3px] bg-[#1e1f22] text-[#e2e5e9] font-mono text-[11.5px]"
                            codeBlockClassName="p-[6px] rounded-[4px] bg-[#1e1f22] text-[#dbdee1] font-mono text-[11.5px] whitespace-pre-wrap m-0"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Footer */}
                <div className="text-[11px] leading-[14px] text-[#949ba4] pt-[2px]">
                  {preview?.footer ?? "Unreal Build Studio"} • {timeStr}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Authentic Slack Block Kit Mockup */
        <div className="rounded-[12px] border border-white/10 bg-[#1a1d21] p-[14px] text-[#d1d2d3] font-sans shadow-inner">
          <div className="flex items-start gap-[10px]">
            <div className="w-[34px] h-[34px] rounded-[6px] bg-emerald-600 flex items-center justify-center shrink-0 text-white font-bold text-[12px] select-none">
              UB
            </div>
            <div className="flex flex-col gap-[8px] min-w-0 flex-1">
              <div className="flex items-center gap-[6px]">
                <span className="text-[14px] font-bold text-white">Unreal Build Studio</span>
                <span className="px-[4px] py-[1px] rounded-[3px] bg-white/10 text-[10px] font-semibold text-white/70 uppercase">
                  APP
                </span>
                <span className="text-[11px] text-[#ababad]">{timeStr}</span>
              </div>

              <div
                className="border-l-[3px] pl-[12px] flex flex-col gap-[8px]"
                style={{ borderLeftColor: accent }}
              >
                <div className="text-[14px] font-bold text-white break-words">
                  {preview?.mention && (
                    <span className="mr-[6px] px-[4px] py-[1px] rounded-[3px] bg-[#e8912d]/20 text-[#f2c744] font-semibold text-[12.5px]">
                      {preview.mention}
                    </span>
                  )}
                  {preview?.title ?? "…"}
                </div>

                {preview?.body && (
                  <div className="text-[13px] leading-[18px] text-[#d1d2d3]">
                    <RichTextBlock
                      text={preview.body}
                      provider="slack"
                      linkClassName="text-[#1d9bd1] hover:underline cursor-pointer font-medium inline-flex items-center"
                      codeClassName="px-[4px] py-[1px] rounded-[3px] bg-white/10 text-[#e06c75] font-mono text-[12px]"
                      codeBlockClassName="p-[8px] rounded-[4px] bg-black/35 border border-white/10 text-[#d1d2d3] font-mono text-[11.5px] whitespace-pre-wrap m-0"
                    />
                  </div>
                )}

                {preview && preview.fields.length > 0 && (
                  <div className="grid grid-cols-2 gap-x-[16px] gap-y-[8px]">
                    {preview.fields.map((field) => (
                      <div
                        key={field.key}
                        className={field.inline ? "col-span-1 min-w-0" : "col-span-2 min-w-0"}
                      >
                        <div className="text-[12px] font-bold text-white">{field.name}</div>
                        <div className="text-[12.5px] text-[#d1d2d3] break-words">
                          <RichTextBlock
                            text={field.value}
                            provider="slack"
                            linkClassName="text-[#1d9bd1] hover:underline cursor-pointer font-medium inline-flex items-center"
                            codeClassName="px-[4px] py-[1px] rounded-[3px] bg-white/10 text-[#e06c75] font-mono text-[11.5px]"
                            codeBlockClassName="p-[6px] rounded-[4px] bg-black/35 text-[#d1d2d3] font-mono text-[11.5px] whitespace-pre-wrap m-0"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="text-[11px] text-[#ababad] pt-[2px]">
                  {preview?.footer ?? "Unreal Build Studio"} · {timeStr}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

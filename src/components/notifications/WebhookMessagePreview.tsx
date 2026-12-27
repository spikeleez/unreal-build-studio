import React, { useMemo } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";
import { useI18n } from "../../i18n";
import type {
  WebhookMessagePreview as WebhookMessagePreviewData,
  WebhookProvider,
} from "../../types/models";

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

/** Message as the channel receives it. */
export const WebhookMessagePreview: React.FC<{
  provider: WebhookProvider;
  preview: WebhookMessagePreviewData;
}> = ({ provider, preview }) => {
  const { isEn } = useI18n();
  const accent = accentHex(preview.accentRgb);
  const timeStr = formatPreviewTime(preview.timestamp, isEn);

  if (provider === "generic_json") {
    return (
      <pre className="m-0 max-h-[320px] overflow-auto rounded-[12px] border border-[var(--divider)] bg-[var(--surface-code)] p-[12px] font-mono-code text-[11px] leading-[16px] text-[var(--label-secondary)]">
        {JSON.stringify(preview.rawPayload, null, 2)}
      </pre>
    );
  }

  return provider === "discord" ? (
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
          {preview.mention && (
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
              {preview.title}
            </div>

            {preview.body && (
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

            {preview.fields.length > 0 && (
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
              {preview.footer ?? "Unreal Build Studio"} • {timeStr}
            </div>
          </div>
        </div>
      </div>
    </div>
  ) : (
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
              {preview.mention && (
                <span className="mr-[6px] px-[4px] py-[1px] rounded-[3px] bg-[#e8912d]/20 text-[#f2c744] font-semibold text-[12.5px]">
                  {preview.mention}
                </span>
              )}
              {preview.title}
            </div>

            {preview.body && (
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

            {preview.fields.length > 0 && (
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
              {preview.footer ?? "Unreal Build Studio"} · {timeStr}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

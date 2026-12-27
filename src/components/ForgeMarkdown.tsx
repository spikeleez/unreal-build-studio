import React from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong
          key={`b-${keyIdx++}`}
          className="font-semibold text-[var(--label-primary)]"
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded-[6px] bg-[var(--fill-tertiary)] border border-[var(--divider)] px-[6px] py-[1px] font-mono text-[12px] text-[var(--profile-ink)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        parts.push(
          <button
            key={`l-${keyIdx++}`}
            type="button"
            onClick={() => void openUrl(href)}
            className="inline-flex items-center gap-[4px] font-semibold text-[var(--profile-ink)] hover:underline cursor-pointer"
          >
            {label}
            <ExternalLink className="w-[11px] h-[11px]" />
          </button>
        );
      } else {
        parts.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export const ForgeMarkdown: React.FC<{
  markdown: string;
  className?: string;
}> = ({ markdown, className = "" }) => {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];
  let keyCounter = 0;

  const flushBullets = () => {
    if (bulletBuffer.length === 0) return;
    const items = bulletBuffer;
    bulletBuffer = [];
    blocks.push(
      <ul
        key={`ul-${keyCounter++}`}
        className="flex flex-col gap-[8px] m-0 pl-[4px] list-none"
      >
        {items.map((item, idx) => (
          <li
            key={idx}
            className="flex items-start gap-[10px] text-[13px] leading-[19px] text-[var(--label-secondary)]"
          >
            <span className="mt-[7px] h-[6px] w-[6px] rounded-full shrink-0 forge-progress-gradient" />
            <span className="flex-1 min-w-0">{renderInlineMarkdown(item)}</span>
          </li>
        ))}
      </ul>
    );
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushBullets();
      continue;
    }

    if (trimmed === "---" || trimmed === "***") {
      flushBullets();
      blocks.push(
        <div
          key={`hr-${keyCounter++}`}
          className="my-[4px] border-t border-[var(--divider)]"
        />
      );
      continue;
    }

    if (trimmed.startsWith("### ")) {
      flushBullets();
      blocks.push(
        <h4
          key={`h3-${keyCounter++}`}
          className="text-[15px] leading-[20px] font-semibold text-[var(--label-primary)] pt-[6px] m-0"
        >
          {renderInlineMarkdown(trimmed.slice(4))}
        </h4>
      );
      continue;
    }

    if (trimmed.startsWith("## ")) {
      flushBullets();
      blocks.push(
        <h3
          key={`h2-${keyCounter++}`}
          className="text-[17px] leading-[22px] font-bold text-[var(--label-primary)] pt-[8px] m-0"
        >
          {renderInlineMarkdown(trimmed.slice(3))}
        </h3>
      );
      continue;
    }

    if (trimmed.startsWith("# ")) {
      flushBullets();
      blocks.push(
        <h2
          key={`h1-${keyCounter++}`}
          className="text-[19px] leading-[24px] font-bold text-[var(--label-primary)] m-0"
        >
          {renderInlineMarkdown(trimmed.slice(2))}
        </h2>
      );
      continue;
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      bulletBuffer.push(trimmed.slice(2));
      continue;
    }

    if (trimmed.startsWith("> ")) {
      flushBullets();
      blocks.push(
        <blockquote
          key={`q-${keyCounter++}`}
          className="m-0 rounded-[12px] border-l-[3px] border-[var(--profile-accent)] bg-[var(--fill-tertiary)] px-[14px] py-[10px] text-[13px] leading-[18px] text-[var(--label-secondary)]"
        >
          {renderInlineMarkdown(trimmed.slice(2))}
        </blockquote>
      );
      continue;
    }

    flushBullets();
    blocks.push(
      <p
        key={`p-${keyCounter++}`}
        className="text-[13px] leading-[19px] text-[var(--label-secondary)] m-0"
      >
        {renderInlineMarkdown(trimmed)}
      </p>
    );
  }

  flushBullets();

  return (
    <div className={`flex flex-col gap-[12px] ${className}`}>{blocks}</div>
  );
};

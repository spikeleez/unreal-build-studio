import { readFileSync, writeFileSync } from "node:fs";

export const CHANGELOG_PATH = "CHANGELOG.md";
export const PENDING_HOTFIX_HEADING = "## [Hotfix pendente]";

const SECTION_HEADING = /^##\s+/;

export function readChangelog() {
  return readFileSync(CHANGELOG_PATH, "utf8").replace(/\r\n/g, "\n");
}

export function writeChangelog(markdown) {
  writeFileSync(CHANGELOG_PATH, markdown, "utf8");
}

export function isHotfixHeading(heading) {
  return /hotfix/i.test(heading) && !heading.startsWith(PENDING_HOTFIX_HEADING);
}

export function findSection(markdown, predicate) {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => SECTION_HEADING.test(line) && predicate(line));
  if (start < 0) {
    return null;
  }
  let end = lines.findIndex((line, index) => index > start && SECTION_HEADING.test(line));
  if (end < 0) {
    end = lines.length;
  }
  const body = lines.slice(start + 1, end).join("\n").replace(/\n---\s*$/, "").trim();
  return { start, end, heading: lines[start], body, lines };
}

export function findVersionSection(markdown, version) {
  const clean = version.replace(/^v/i, "");
  const escaped = clean.replace(/\./g, "\\.");
  const matcher = new RegExp(`\\[?v?${escaped}\\]?(?![\\d.])`);
  return findSection(markdown, (line) => matcher.test(line));
}

function firstReleaseIndex(lines) {
  return lines.findIndex(
    (line) => SECTION_HEADING.test(line) && !line.startsWith(PENDING_HOTFIX_HEADING)
  );
}

export function promotePendingHotfix(markdown, { version, title, extraNotes }) {
  const pending = findSection(markdown, (line) => line.startsWith(PENDING_HOTFIX_HEADING));
  const pendingBody = pending?.body ?? "";
  const notes = extraNotes.map((note) => `- ${note}`).join("\n");
  const body = [pendingBody, notes].filter((part) => part.trim().length > 0).join("\n");
  if (!body.trim()) {
    throw new Error(
      `Nenhuma nota de hotfix encontrada. Adicione itens em "${PENDING_HOTFIX_HEADING}" no CHANGELOG.md ou use --note "texto".`
    );
  }

  const heading = `## [v${version}] — Hotfix${title ? ` · ${title}` : ""}`;
  const section = [heading, "", body.startsWith("###") ? body : `### Correções\n\n${body}`, "", "---", ""];

  let lines = markdown.split("\n");
  if (pending) {
    lines = [...lines.slice(0, pending.start), ...lines.slice(pending.end)];
  }
  const insertAt = firstReleaseIndex(lines);
  const at = insertAt < 0 ? lines.length : insertAt;
  return [...lines.slice(0, at), ...section, ...lines.slice(at)].join("\n");
}

export interface OutputTokenMeta {
  token: string;
  key: string;
  descPt: string;
  descEn: string;
  sample: string;
}

export const FOLDER_OUTPUT_TOKENS: OutputTokenMeta[] = [
  { token: "{ProjectName}", key: "projectname", descPt: "Nome do projeto (.uproject)", descEn: "Project name", sample: "MeuJogo" },
  { token: "{Platform}", key: "platform", descPt: "Plataforma (Win64, PC, Linux…)", descEn: "Platform label", sample: "Win64" },
  { token: "{Config}", key: "config", descPt: "Development / Shipping / Test", descEn: "Build config", sample: "Shipping" },
  { token: "{Version}", key: "version", descPt: "Versão do projeto, sem o estágio", descEn: "Project version, without the stage", sample: "1.2.0" },
  { token: "{Stage}", key: "stage", descPt: "Estágio (dev, alpha, beta…). Vazio some com o separador ao lado", descEn: "Stage (dev, alpha, beta…). When empty, the separator next to it goes too", sample: "beta" },
  { token: "{Build}", key: "build", descPt: "Número sequencial da build", descEn: "Build number", sample: "42" },
  { token: "{Branch}", key: "branch", descPt: "Branch Git ativa", descEn: "Active Git branch", sample: "main" },
  { token: "{ShortCommit}", key: "shortcommit", descPt: "Hash curto do commit", descEn: "Short commit SHA", sample: "4f724f8" },
  { token: "{Date}", key: "date", descPt: "Data formatada", descEn: "Formatted date", sample: "09-12-2026" },
  { token: "{Day}", key: "day", descPt: "Dia (DD)", descEn: "Day (DD)", sample: "09" },
  { token: "{Month}", key: "month", descPt: "Mês (MM)", descEn: "Month (MM)", sample: "12" },
  { token: "{Year}", key: "year", descPt: "Ano (AAAA)", descEn: "Year (YYYY)", sample: "2026" },
  { token: "{Time}", key: "time", descPt: "Hora-Minuto (HH-MM)", descEn: "Time (HH-MM)", sample: "18-50" },
  { token: "{Variant}", key: "variant", descPt: "Variant de config (Default sem Variant)", descEn: "Config variant (Default when none)", sample: "NoSteam" },
  { token: "{Channel}", key: "channel", descPt: "Canal do perfil (steam, qa…)", descEn: "Profile channel (steam, qa…)", sample: "qa" },
  { token: "{SteamBranch}", key: "steambranch", descPt: "Branch de setlive da Steam (default sem branch)", descEn: "Steam setlive branch (default when none)", sample: "beta" },
  { token: "{Target}", key: "target", descPt: "Target do Unreal (ou nome do projeto)", descEn: "Unreal target (or project name)", sample: "MeuJogo" },
];

const PROFILE_TOKEN_KEYS = new Set(["variant", "channel", "steambranch", "target"]);

export const ZIP_OUTPUT_TOKENS: OutputTokenMeta[] = [
  { token: "{FolderName}", key: "foldername", descPt: "Nome da pasta final", descEn: "Final folder name", sample: "MeuJogo" },
  { token: "{GroupName}", key: "groupname", descPt: "Pasta organizadora", descEn: "Organization folder", sample: "09-12-2026-Win64" },
  ...FOLDER_OUTPUT_TOKENS.slice(0, 9),
  ...FOLDER_OUTPUT_TOKENS.filter((t) => PROFILE_TOKEN_KEYS.has(t.key)),
];

export const KNOWN_FOLDER_TOKEN_KEYS = new Set(
  FOLDER_OUTPUT_TOKENS.map((t) => t.key).concat(["project", "short_commit", "steam_branch"])
);
export const KNOWN_ZIP_TOKEN_KEYS = new Set(
  ZIP_OUTPUT_TOKENS.map((t) => t.key).concat([
    "project",
    "short_commit",
    "folder_name",
    "group_name",
    "organizationfolder",
    "steam_branch",
    "day",
    "month",
    "year",
    "time",
  ])
);

export interface ReadablePathInfo {
  fullPath: string;
  shortDisplay: string;
  isGoogleDriveShortcut: boolean;
  isLongPath: boolean;
  providerLabel: string | null;
  drivePrefix: string;
  tailDisplay: string;
}

/**
 * Condenses giant Windows paths (especially Google Drive `.shortcut-targets-by-id\<id>\...`)
 * so users immediately read the drive & meaningful destination folders instead of opaque IDs.
 */
export function formatReadablePath(rawPath: string): ReadablePathInfo {
  const fullPath = rawPath.trim();
  if (!fullPath) {
    return {
      fullPath: "",
      shortDisplay: "",
      isGoogleDriveShortcut: false,
      isLongPath: false,
      providerLabel: null,
      drivePrefix: "",
      tailDisplay: "",
    };
  }

  const normalized = fullPath.replace(/\//g, "\\");
  const gdriveMatch = normalized.match(
    /^([A-Za-z]:)[\\/]\.shortcut-targets-by-id[\\/][^\\/]+(?:[\\/](.+))?$/i
  );
  if (gdriveMatch) {
    const drive = gdriveMatch[1];
    const rest = (gdriveMatch[2] || "").replace(/^\\+/, "");
    const parts = rest ? rest.split("\\").filter(Boolean) : [];
    const tail = parts.length > 4 ? `…\\${parts.slice(-4).join("\\")}` : parts.join("\\");
    const shortDisplay = tail ? `${drive}\\Google Drive\\${tail}` : `${drive}\\Google Drive`;
    return {
      fullPath,
      shortDisplay,
      isGoogleDriveShortcut: true,
      isLongPath: true,
      providerLabel: "Google Drive",
      drivePrefix: `${drive}\\Google Drive`,
      tailDisplay: tail || rest,
    };
  }

  const parts = normalized.split("\\").filter(Boolean);
  if (normalized.length > 52 && parts.length > 4) {
    const head = /^[A-Za-z]:$/.test(parts[0]) ? `${parts[0]}\\…` : `…`;
    const tail = parts.slice(-3).join("\\");
    return {
      fullPath,
      shortDisplay: `${head}\\${tail}`,
      isGoogleDriveShortcut: false,
      isLongPath: true,
      providerLabel: null,
      drivePrefix: parts[0],
      tailDisplay: tail,
    };
  }

  return {
    fullPath,
    shortDisplay: normalized,
    isGoogleDriveShortcut: false,
    isLongPath: false,
    providerLabel: null,
    drivePrefix: "",
    tailDisplay: normalized,
  };
}

export function extractRelativeSegments(fullPath: string, rootPath: string): string[] {
  const full = fullPath.trim().replace(/\//g, "\\");
  const root = rootPath.trim().replace(/\//g, "\\").replace(/\\+$/, "");
  if (!full) return [];
  let rel = full;
  if (
    root &&
    full.toLowerCase().startsWith(root.toLowerCase()) &&
    (full.length === root.length || full[root.length] === "\\")
  ) {
    rel = full.slice(root.length).replace(/^\\+/, "");
  }
  return rel.split("\\").filter(Boolean);
}

const WINDOWS_RESERVED_NAMES = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9",
]);

export interface PatternValidationIssue {
  severity: "error" | "warning";
  messagePt: string;
  messageEn: string;
}

export function validateRootDirectoryInput(rawPath: string): PatternValidationIssue[] {
  const issues: PatternValidationIssue[] = [];
  const trimmed = rawPath.trim();
  if (!trimmed) return issues;

  // Strip valid Windows drive prefix like C:\ or UNC \\server\share before checking colons
  let rest = trimmed;
  if (/^[A-Za-z]:/.test(trimmed)) {
    rest = trimmed.slice(2);
  }
  const badChars = Array.from(
    new Set(
      Array.from(rest).filter((ch) => '<>:"|?*'.includes(ch) || ch.charCodeAt(0) < 32)
    )
  );
  if (badChars.length > 0) {
    const list = badChars.join(" ");
    issues.push({
      severity: "error",
      messagePt: `Caminho raiz contém caractere(s) bloqueado(s) pelo Windows: ${list}`,
      messageEn: `Root path contains Windows-blocked character(s): ${list}`,
    });
  }
  return issues;
}

export function validateOutputPattern(
  pattern: string,
  kind: "folder" | "zip"
): PatternValidationIssue[] {
  const issues: PatternValidationIssue[] = [];
  if (!pattern) return issues;

  // 1. Validate `{...}` tokens cleanly without penalizing braces used by valid tokens
  let withoutTokens = "";
  let i = 0;
  const unknownTokens: string[] = [];
  let hasUnclosedBrace = false;
  let hasStrayClosingBrace = false;

  const allowedKeys = kind === "zip" ? KNOWN_ZIP_TOKEN_KEYS : KNOWN_FOLDER_TOKEN_KEYS;

  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === "{") {
      const closeIdx = pattern.indexOf("}", i + 1);
      if (closeIdx === -1) {
        hasUnclosedBrace = true;
        withoutTokens += pattern.slice(i + 1);
        break;
      }
      const rawKey = pattern.slice(i + 1, closeIdx);
      const normKey = rawKey.trim().toLowerCase();
      if (!allowedKeys.has(normKey)) {
        unknownTokens.push(`{${rawKey}}`);
      }
      i = closeIdx + 1;
    } else if (ch === "}") {
      hasStrayClosingBrace = true;
      i += 1;
    } else {
      withoutTokens += ch;
      i += 1;
    }
  }

  // 2. Check forbidden characters in static text parts
  const blockedSet = new Set<string>();
  const forbiddenBase = '<>:"|?*';
  for (const ch of withoutTokens) {
    if (forbiddenBase.includes(ch) || ch.charCodeAt(0) < 32) {
      blockedSet.add(ch.charCodeAt(0) < 32 ? "[CTRL]" : ch);
    } else if (kind === "zip" && (ch === "/" || ch === "\\")) {
      blockedSet.add(ch);
    }
  }

  if (blockedSet.size > 0) {
    const list = Array.from(blockedSet).join("  ");
    issues.push({
      severity: "error",
      messagePt:
        kind === "zip"
          ? `Caractere(s) proibido(s) no nome do .zip (${list}). O Windows não permite < > : " / \\ | ? *`
          : `Caractere(s) proibido(s) para pastas no Windows (${list}). Não use < > : " | ? * (use / para subpastas).`,
      messageEn:
        kind === "zip"
          ? `Forbidden character(s) in .zip name (${list}). Windows blocks < > : " / \\ | ? *`
          : `Forbidden character(s) for Windows folders (${list}). Avoid < > : " | ? * (use / for subfolders).`,
    });
  }

  // 3. Check subfolder segments when slashes are used
  const segments = pattern.split(/[\\/]/);
  if (kind === "folder") {
    if (segments.some((s, idx) => idx > 0 && idx < segments.length - 1 && s.trim() === "")) {
      issues.push({
        severity: "warning",
        messagePt: `Barras duplicadas ("//" ou "\\\\") detectadas — pastas vazias serão ignoradas automaticamente.`,
        messageEn: `Duplicate slashes ("//" or "\\\\") detected — empty segments will be collapsed.`,
      });
    }
    for (const seg of segments) {
      const tSeg = seg.trim();
      if (!tSeg) continue;
      if (tSeg === "." || tSeg === "..") {
        issues.push({
          severity: "error",
          messagePt: `Nome de subpasta "${tSeg}" é bloqueado por segurança no sistema de arquivos.`,
          messageEn: `Subfolder name "${tSeg}" is blocked by the filesystem.`,
        });
      }
      if (tSeg.endsWith(".")) {
        issues.push({
          severity: "warning",
          messagePt: `O Windows remove ponto (".") no final do nome da pasta ("${tSeg}").`,
          messageEn: `Windows strips trailing dots (".") from folder names ("${tSeg}").`,
        });
      }
      const stem = tSeg.split(".")[0].toUpperCase();
      if (WINDOWS_RESERVED_NAMES.has(stem)) {
        issues.push({
          severity: "error",
          messagePt: `"${stem}" é um nome reservado e bloqueado pelo Windows (CON, PRN, AUX, NUL, COM1–9, LPT1–9).`,
          messageEn: `"${stem}" is a reserved Windows device name and cannot be used cleanly.`,
        });
      }
    }
  }

  if (hasUnclosedBrace || hasStrayClosingBrace) {
    issues.push({
      severity: "warning",
      messagePt: `Chave "{" ou "}" sem par detectada. Feche corretamente (ex: {Date}) para usar um token dinâmico.`,
      messageEn: `Unmatched "{" or "}" brace detected. Pair braces like {Date} to insert dynamic tokens.`,
    });
  }

  if (unknownTokens.length > 0) {
    issues.push({
      severity: "warning",
      messagePt: `Chave(s) não reconhecida(s): ${unknownTokens.join(", ")} — será usada literalmente como texto.`,
      messageEn: `Unrecognized token(s): ${unknownTokens.join(", ")} — will appear literally in the folder name.`,
    });
  }

  return issues;
}

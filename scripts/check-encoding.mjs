import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const ROOTS = ["src", "src-tauri/src", "scripts", "index.html", "README.md", "CHANGELOG.md"];
const EXTENSIONS = new Set([".ts", ".tsx", ".css", ".html", ".rs", ".md", ".json", ".mjs"]);
const MOJIBAKE = /\u00C3[\u0080-\u00BF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u02C6\u02DC\u2013-\u203A\u20AC\u2122]|\u00E2\u20AC|\u00E2\u2020|\u00C2[\u00A0-\u00BF]/;

function collectFiles(path, files) {
  const stats = statSync(path, { throwIfNoEntry: false });
  if (!stats) {
    return files;
  }
  if (stats.isDirectory()) {
    for (const entry of readdirSync(path)) {
      collectFiles(join(path, entry), files);
    }
  } else if (EXTENSIONS.has(extname(path))) {
    files.push(path);
  }
  return files;
}

function findIssues(file) {
  const bytes = readFileSync(file);
  const issues = [];
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    issues.push({ line: 1, text: "UTF-8 BOM" });
  }
  const text = new TextDecoder("utf-8", { fatal: false, ignoreBOM: false }).decode(bytes);
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.includes("\uFFFD")) {
      issues.push({ line: index + 1, text: "invalid UTF-8 sequence" });
    } else if (MOJIBAKE.test(line)) {
      issues.push({ line: index + 1, text: line.trim().slice(0, 120) });
    }
  });
  return issues;
}

const files = ROOTS.flatMap((root) => collectFiles(root, []));
let failures = 0;
for (const file of files) {
  for (const issue of findIssues(file)) {
    failures += 1;
    console.error(`${relative(process.cwd(), file)}:${issue.line}  ${issue.text}`);
  }
}

if (failures > 0) {
  console.error(`\n${failures} linha(s) com texto corrompido (UTF-8 lido como Windows-1252). Salve os arquivos em UTF-8.`);
  process.exit(1);
}
console.log(`check-encoding: ${files.length} arquivos OK.`);

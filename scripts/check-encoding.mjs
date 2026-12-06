import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const ROOTS = ["src", "src-tauri/src", "index.html", "README.md", "CHANGELOG.md"];
const EXTENSIONS = new Set([".ts", ".tsx", ".css", ".html", ".rs", ".md", ".json"]);
const MOJIBAKE = /Ã[\u0080-¿ŒœŠšŸŽžƒˆ˜–-›€™]|â€|â†|Â[ -¿]/;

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
    if (line.includes("�")) {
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

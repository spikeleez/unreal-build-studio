import { appendFileSync, writeFileSync } from "node:fs";
import { readCurrentVersion } from "./lib/versioning.mjs";
import { findVersionSection, isHotfixHeading, readChangelog } from "./lib/changelog.mjs";

const rawTag = (process.env.INPUT_TAG || "").trim() || (process.env.REF_NAME?.startsWith("v") ? process.env.REF_NAME : "");
const version = (rawTag || readCurrentVersion()).replace(/^v/i, "");
const tag = `v${version}`;

const section = findVersionSection(readChangelog(), version);
const isHotfix = section ? isHotfixHeading(section.heading) : false;
const notes = section
  ? `${section.heading}\n\n${section.body}`.trim()
  : `## Unreal Build Studio ${tag}\n\n### Destaques desta atualização\n\n- Melhorias gerais de estabilidade e desempenho.`;
const releaseName = isHotfix ? `Unreal Build Studio ${tag} · Hotfix` : `Unreal Build Studio ${tag}`;

writeFileSync("PATCH_NOTES.md", `${notes}\n`, "utf8");

const output = process.env.GITHUB_OUTPUT;
if (output) {
  const delimiter = `PATCH_NOTES_EOF_${Date.now()}`;
  appendFileSync(output, `tag=${tag}\nversion=${version}\nkind=${isHotfix ? "hotfix" : "release"}\nrelease_name=${releaseName}\n`);
  appendFileSync(output, `body<<${delimiter}\n${notes}\n${delimiter}\n`);
}
console.log(`${releaseName} (${isHotfix ? "hotfix" : "release"})`);

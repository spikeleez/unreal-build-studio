import { bumpPatch, readCurrentVersion, writeVersionEverywhere } from "./lib/versioning.mjs";
import { promotePendingHotfix, readChangelog, writeChangelog } from "./lib/changelog.mjs";

function parseArgs(argv) {
  const options = { title: "", notes: [], dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--title") {
      options.title = (argv[++index] ?? "").trim();
    } else if (arg === "--note") {
      const note = (argv[++index] ?? "").trim();
      if (note) {
        options.notes.push(note);
      }
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else {
      throw new Error(`Argumento desconhecido: ${arg}`);
    }
  }
  return options;
}

const USAGE = `Uso: npm run hotfix -- [--title "Resumo"] [--note "Correção"]... [--dry-run]

Sobe a versão de patch (ex.: 2.0.0 -> 2.0.1) em package.json, package-lock.json,
tauri.conf.json, Cargo.toml e Cargo.lock, e transforma a seção "## [Hotfix pendente]"
do CHANGELOG.md (mais as --note informadas) na seção "## [vX.Y.Z] — Hotfix".
Ao entrar na master, o workflow "Hotfix" publica a atualização automaticamente.`;

try {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    process.exit(0);
  }

  const current = readCurrentVersion();
  const next = bumpPatch(current);
  const changelog = promotePendingHotfix(readChangelog(), {
    version: next,
    title: options.title,
    extraNotes: options.notes,
  });

  if (options.dryRun) {
    console.log(`[dry-run] ${current} -> ${next}\n`);
    console.log(changelog.split("\n").slice(0, 30).join("\n"));
    process.exit(0);
  }

  writeVersionEverywhere(next);
  writeChangelog(changelog);
  console.log(`Hotfix preparado: v${current} -> v${next}`);
  console.log(`Próximos passos:
  git checkout -b hotfix/v${next}
  git commit -am "hotfix: v${next}"
  git push -u origin hotfix/v${next}   (abra o PR para a master)
Ao fazer merge, o workflow "Hotfix" gera o instalador, o latest.json e a release v${next}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

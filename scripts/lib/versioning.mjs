import { readFileSync, writeFileSync } from "node:fs";

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export const VERSION_MANIFESTS = [
  { path: "package.json", kind: "json", versionFields: 1 },
  { path: "package-lock.json", kind: "json", versionFields: 2 },
  { path: "src-tauri/tauri.conf.json", kind: "json", versionFields: 1 },
  { path: "src-tauri/Cargo.toml", kind: "cargo-toml" },
  { path: "src-tauri/Cargo.lock", kind: "cargo-lock", crate: "unreal-build-studio" },
];

export function parseVersion(version) {
  const match = SEMVER.exec(version.trim().replace(/^v/i, ""));
  if (!match) {
    throw new Error(`Versão inválida: "${version}". Use o formato MAJOR.MINOR.PATCH.`);
  }
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

export function formatVersion({ major, minor, patch }) {
  return `${major}.${minor}.${patch}`;
}

export function bumpPatch(version) {
  const parsed = parseVersion(version);
  return formatVersion({ ...parsed, patch: parsed.patch + 1 });
}

export function readCurrentVersion() {
  return JSON.parse(readFileSync("package.json", "utf8")).version;
}

function writeJsonManifest(manifest, version) {
  const raw = readFileSync(manifest.path, "utf8");
  let remaining = manifest.versionFields;
  const next = raw.replace(/("version"\s*:\s*")[^"]+(")/g, (match, prefix, suffix) => {
    if (remaining <= 0) {
      return match;
    }
    remaining -= 1;
    return `${prefix}${version}${suffix}`;
  });
  writeFileSync(manifest.path, next, "utf8");
}

function writeCargoToml(manifest, version) {
  const raw = readFileSync(manifest.path, "utf8");
  const next = raw.replace(/(\[package\][^[]*?\nversion\s*=\s*")[^"]+(")/, `$1${version}$2`);
  writeFileSync(manifest.path, next, "utf8");
}

function writeCargoLock(manifest, version) {
  const raw = readFileSync(manifest.path, "utf8");
  const pattern = new RegExp(`(name = "${manifest.crate}"\\r?\\nversion = ")[^"]+(")`);
  writeFileSync(manifest.path, raw.replace(pattern, `$1${version}$2`), "utf8");
}

const WRITERS = {
  json: writeJsonManifest,
  "cargo-toml": writeCargoToml,
  "cargo-lock": writeCargoLock,
};

export function writeVersionEverywhere(version) {
  for (const manifest of VERSION_MANIFESTS) {
    WRITERS[manifest.kind](manifest, version);
  }
}

import type { AppLanguage } from "../types/models";
import type { KnownBuild, VersionOutlook } from "../types/versions";
import type { Translate } from "../app/types";
import { formatRelativePtBr } from "./format";

function packageLabel(build: KnownBuild): string {
  const platform = build.platform === "Win64" ? "Windows" : build.platform;
  return [build.configuration, platform].filter(Boolean).join(" · ");
}

/** `Shipping · Windows`, once per package, in the order the builds come. */
export function listPackages(builds: KnownBuild[]): string {
  return [...new Set(builds.map(packageLabel).filter(Boolean))].join(", ");
}

/** Where a build came from: package, author and age, as much as is known about it. */
export function describeKnownBuild(build: KnownBuild, t: Translate, lang: AppLanguage): string {
  const age = build.inProgress
    ? t("gerando agora", "building now")
    : build.builtAt && formatRelativePtBr(build.builtAt, lang);
  return [packageLabel(build), build.author.trim(), age].filter(Boolean).join(" · ");
}

/** Who else built the last version made here, which happens when one of the PCs was offline. */
export function authorsOfTwinBuilds(outlook: VersionOutlook): string[] {
  const builds = buildsOfLastVersion(outlook);
  const packagesFromHere = new Set(
    builds.filter((build) => build.source === "history").map(packageLabel)
  );
  const twins = builds.filter(
    (build) => build.source === "cloud" && packagesFromHere.has(packageLabel(build))
  );
  return [...new Set(twins.map((build) => build.author.trim()).filter(Boolean))];
}

/** Builds that share the version of the last one. */
export function buildsOfLastVersion(outlook: VersionOutlook): KnownBuild[] {
  return outlook.builds.filter((build) => build.version === outlook.last?.version);
}

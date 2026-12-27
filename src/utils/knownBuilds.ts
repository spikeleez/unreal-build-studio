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

/** Builds that share the version of the last one. */
export function buildsOfLastVersion(outlook: VersionOutlook): KnownBuild[] {
  return outlook.builds.filter((build) => build.version === outlook.last?.version);
}

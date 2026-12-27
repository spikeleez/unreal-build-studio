import React from "react";
import { Archive, FolderOpen, Loader2 } from "lucide-react";
import { api } from "../../api/tauri";
import { useI18n } from "../../i18n";
import type { BuildProfile, PackagedBuild } from "../../types/models";
import { platformLabel } from "../../utils/buildSteps";
import { formatRelativePtBr } from "../../utils/format";
import { normalizePathKey } from "../../utils/paths";
import { BrandIconDrive } from "../BrandIcons";
import { useCloudPackages } from "./usePackagedBuilds";

/** Identifies a package in a list, whatever its source is. */
export function packageKey({ source }: PackagedBuild): string {
  switch (source.kind) {
    case "history":
      return `history:${source.entryId}`;
    case "drive":
      return `drive:${source.fileId}`;
    case "path":
      return `path:${normalizePathKey(source.path)}`;
    case "batch":
      return "batch";
  }
}

export function packageTitle(build: PackagedBuild): string {
  return build.version ? `v${build.version.replace(/^v/i, "")}` : build.location;
}

/** A folder or archive chosen by hand. Its name is all that is known about it. */
function packageFromPath(path: string, platform: string, configuration: string): PackagedBuild {
  const isArchive = path.toLowerCase().endsWith(".zip");
  return {
    source: { kind: "path", path },
    storage: isArchive ? "zip" : "folder",
    location: path,
    version: "",
    buildNumber: 0,
    configuration,
    platform,
    gitBranch: "",
    gitCommit: "",
    gitCommitSubject: "",
    configVariant: null,
    finishedAt: "",
    sizeBytes: 0,
    uploads: [],
  };
}

const PackageRow: React.FC<{
  build: PackagedBuild;
  selected: boolean;
  onSelect: () => void;
}> = ({ build, selected, onSelect }) => {
  const { t, lang } = useI18n();
  const liveBranches = [
    ...new Set(build.uploads.filter((upload) => upload.live === "live").map((upload) => upload.branch)),
  ].filter(Boolean);
  const details = [
    build.configuration,
    build.platform && platformLabel(build.platform),
    build.finishedAt && formatRelativePtBr(build.finishedAt, lang),
    liveBranches.length > 0 && t(`já na ${liveBranches.join(", ")}`, `already on ${liveBranches.join(", ")}`),
  ].filter(Boolean);

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      title={build.gitCommitSubject || build.location}
      onClick={onSelect}
      className={`w-full shrink-0 rounded-[9px] px-[10px] py-[7px] flex items-center gap-[10px] text-left cursor-pointer transition-colors ${
        selected ? "bg-[var(--profile-soft)]" : "hover:bg-[var(--fill-hover)]"
      }`}
    >
      <span
        className={`shrink-0 w-[14px] h-[14px] rounded-full border flex items-center justify-center transition-colors ${
          selected ? "border-[var(--profile-accent)]" : "border-[var(--divider-strong)]"
        }`}
      >
        {selected && <span className="w-[6px] h-[6px] rounded-full bg-[var(--profile-accent)]" />}
      </span>
      <span className="min-w-0 flex-1 flex flex-col">
        <span className="truncate text-[12.5px] leading-[16px] font-semibold text-[var(--label-primary)]">
          {packageTitle(build)}
        </span>
        <span className="truncate text-[11.5px] leading-[15px] text-[var(--label-secondary)]">
          {details.join(" · ")}
        </span>
      </span>
      {build.storage === "drive" && <BrandIconDrive className="w-[13px] h-[13px] shrink-0 opacity-80" />}
      {build.storage === "zip" && (
        <Archive className="w-[13px] h-[13px] shrink-0 text-[var(--label-secondary)]" />
      )}
    </button>
  );
};

const PICK_CLASS =
  "h-[30px] rounded-[9px] px-[10px] inline-flex items-center gap-[7px] text-[12px] leading-[16px] font-medium text-[var(--label-secondary)] hover:text-[var(--label-primary)] hover:bg-[var(--fill-hover)] cursor-pointer transition-colors";

/** Every build that can be sent as it is: made here, left on Drive by a teammate, or any folder or ZIP. */
export const PackagePicker: React.FC<{
  profile: BuildProfile;
  packages: PackagedBuild[];
  selected: PackagedBuild | null;
  onSelect: (build: PackagedBuild) => void;
}> = ({ profile, packages, selected, onSelect }) => {
  const { t } = useI18n();
  const cloud = useCloudPackages(
    profile.id,
    profile.outputConfig.cloudTarget?.mode === "google_drive"
  );
  const { platform, configuration } = profile.unrealConfig;

  const listed = [...packages, ...cloud.packages].sort((a, b) =>
    b.finishedAt.localeCompare(a.finishedAt)
  );
  const selectedKey = selected && packageKey(selected);
  if (selected && !listed.some((build) => packageKey(build) === selectedKey)) {
    listed.unshift(selected);
  }

  const pick = (path: string | null) => {
    if (path) onSelect(packageFromPath(path, platform, configuration));
  };
  const root = profile.outputConfig.outputRootDir || undefined;

  return (
    <div className="flex flex-col gap-[6px]">
      <div
        role="radiogroup"
        aria-label={t("Build para enviar", "Build to upload")}
        className="max-h-[196px] overflow-y-auto overscroll-contain flex flex-col gap-[1px]"
      >
        {listed.map((build) => (
          <PackageRow
            key={packageKey(build)}
            build={build}
            selected={packageKey(build) === selectedKey}
            onSelect={() => onSelect(build)}
          />
        ))}
        {listed.length === 0 && !cloud.loading && (
          <span className="px-[10px] py-[7px] text-[12px] leading-[16px] text-[var(--label-secondary)]">
            {t("Nenhuma build pronta neste PC.", "No finished build on this PC.")}
          </span>
        )}
        {cloud.loading && (
          <span className="px-[10px] py-[7px] flex items-center gap-[8px] text-[12px] leading-[16px] text-[var(--label-secondary)]">
            <Loader2 className="w-[13px] h-[13px] animate-spin" />
            {t("Procurando no Google Drive", "Looking on Google Drive")}
          </span>
        )}
        {cloud.error && (
          <span className="px-[10px] py-[7px] text-[12px] leading-[16px] text-[var(--yellow)]">
            {cloud.error}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-[2px]">
        <button
          type="button"
          className={PICK_CLASS}
          onClick={() =>
            void api.pickFolder(t("Escolher a pasta da build", "Choose the build folder"), root).then(pick)
          }
        >
          <FolderOpen className="w-[14px] h-[14px]" />
          {t("Outra pasta", "Another folder")}
        </button>
        <button
          type="button"
          className={PICK_CLASS}
          onClick={() =>
            void api
              .pickFile(
                t("Escolher o ZIP da build", "Choose the build ZIP"),
                [{ name: "ZIP", extensions: ["zip"] }],
                root
              )
              .then(pick)
          }
        >
          <Archive className="w-[14px] h-[14px]" />
          {t("Outro ZIP", "Another ZIP")}
        </button>
      </div>
    </div>
  );
};

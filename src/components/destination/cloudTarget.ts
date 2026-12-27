import type {
  BuildProfile,
  CloudDriveRoot,
  CloudFolderBreadcrumb,
  CloudUploadTarget,
} from "../../types/models";

export const DEFAULT_CLOUD_TARGET: CloudUploadTarget = {
  mode: "manual",
  accountId: "",
  driveId: "",
  driveName: "",
  isSharedDrive: false,
  folderId: "",
  folderName: "",
  folderPathLabel: "",
  folderBreadcrumbs: [],
  deleteLocalAfterUpload: false,
  shareAnyoneWithLink: true,
};

export function resolveCloudTarget(profile: BuildProfile): CloudUploadTarget {
  return { ...DEFAULT_CLOUD_TARGET, ...(profile.outputConfig.cloudTarget ?? {}) };
}

export function withAccount(target: CloudUploadTarget, accountId: string): CloudUploadTarget {
  return {
    ...target,
    accountId,
    driveId: "",
    driveName: "",
    folderId: "",
    folderName: "",
    folderPathLabel: "",
    folderBreadcrumbs: [],
  };
}

export function withTrail(
  target: CloudUploadTarget,
  trail: CloudFolderBreadcrumb[]
): CloudUploadTarget {
  const leaf = trail[trail.length - 1];
  return {
    ...target,
    folderId: leaf.id,
    folderName: leaf.name,
    folderPathLabel: trail.map((crumb) => crumb.name).join(" / "),
    folderBreadcrumbs: trail,
  };
}

export function withDrive(target: CloudUploadTarget, drive: CloudDriveRoot): CloudUploadTarget {
  return withTrail(
    {
      ...target,
      driveId: drive.id,
      driveName: drive.name,
      isSharedDrive: drive.isSharedDrive,
    },
    [{ id: drive.id, name: drive.name }]
  );
}

/** Whether every folder up to the chosen one is known, so all of them can be opened. */
export function hasCompleteTrail(target: CloudUploadTarget): boolean {
  const trail = target.folderBreadcrumbs ?? [];
  return (
    trail.length > 0 &&
    trail[0].id === target.driveId &&
    trail[trail.length - 1].id === target.folderId &&
    trail.every((crumb) => Boolean(crumb.id))
  );
}

/**
 * Path from the drive to the chosen folder. Profiles saved before the trail was stored only
 * know the names, so their middle folders come without an id.
 */
export function resolveTrail(target: CloudUploadTarget): CloudFolderBreadcrumb[] {
  if (hasCompleteTrail(target)) return target.folderBreadcrumbs ?? [];
  if (!target.driveId) return [];

  const root = { id: target.driveId, name: target.driveName || "Google Drive" };
  if (!target.folderId || target.folderId === target.driveId) return [root];

  const names = target.folderPathLabel
    .split("/")
    .map((name) => name.trim())
    .filter(Boolean);
  const inner = names[0]?.toLowerCase() === root.name.toLowerCase() ? names.slice(1) : names;
  return [
    root,
    ...inner.slice(0, -1).map((name) => ({ id: "", name })),
    { id: target.folderId, name: target.folderName || inner[inner.length - 1] || "…" },
  ];
}

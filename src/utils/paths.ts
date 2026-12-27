/** Case- and separator-insensitive key for comparing Windows paths. */
export function normalizePathKey(path: string): string {
  return path.trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

export function isSamePath(a: string, b: string): boolean {
  const keyA = normalizePathKey(a);
  return keyA.length > 0 && keyA === normalizePathKey(b);
}

export function getParentDir(filePath: string): string {
  const clean = filePath.trim().replace(/\//g, "\\");
  const idx = clean.lastIndexOf("\\");
  return idx >= 0 ? clean.slice(0, idx) : clean;
}

export function isSameOrInsidePath(path: string, folder: string): boolean {
  const folderKey = normalizePathKey(folder);
  const pathKey = normalizePathKey(path);
  return folderKey.length > 0 && (pathKey === folderKey || pathKey.startsWith(`${folderKey}\\`));
}

/** Last part of a path. A drive root returns the drive itself. */
export function baseName(path: string): string {
  return path.trim().split(/[\\/]/).filter(Boolean).pop() ?? path.trim();
}

export function fileStem(filePath: string): string {
  const name = baseName(filePath);
  return name.replace(/\.[^.]+$/, "") || name;
}

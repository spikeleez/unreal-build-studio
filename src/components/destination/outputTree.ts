import type { OutputLayoutPreview } from "../../types/models";
import { extractRelativeSegments } from "../../utils/outputPattern";
import { isSameOrInsidePath } from "../../utils/paths";

export interface OutputTreeNode {
  name: string;
  kind: "folder" | "zip";
  children: OutputTreeNode[];
}

export interface OutputTreeOptions {
  /** The uncompressed folder stays after the build. */
  keepsFolder: boolean;
  producesZip: boolean;
}

function insertPath(nodes: OutputTreeNode[], segments: string[], leaf: OutputTreeNode["kind"]): void {
  const [name, ...rest] = segments;
  if (!name) return;
  const kind = rest.length === 0 ? leaf : "folder";
  let node = nodes.find((candidate) => candidate.name === name && candidate.kind === kind);
  if (!node) {
    node = { name, kind, children: [] };
    nodes.push(node);
  }
  insertPath(node.children, rest, leaf);
}

/** Files a build leaves behind, below the root folder, merged across configurations. */
export function buildOutputTree(
  layouts: readonly OutputLayoutPreview[],
  { keepsFolder, producesZip }: OutputTreeOptions
): OutputTreeNode[] {
  const nodes: OutputTreeNode[] = [];
  for (const { rootDir, outputDir, zipPath } of layouts) {
    if (keepsFolder && outputDir) {
      insertPath(nodes, extractRelativeSegments(outputDir, rootDir), "folder");
    }
    if (producesZip && zipPath && isSameOrInsidePath(zipPath, rootDir)) {
      insertPath(nodes, extractRelativeSegments(zipPath, rootDir), "zip");
    }
  }
  return nodes;
}

/** Zip files saved somewhere else than the root folder. */
export function listDetachedZips(
  layouts: readonly OutputLayoutPreview[],
  { producesZip }: OutputTreeOptions
): string[] {
  if (!producesZip) return [];
  return layouts
    .map((layout) => layout.zipPath)
    .filter((zipPath, index) => zipPath && !isSameOrInsidePath(zipPath, layouts[index].rootDir));
}

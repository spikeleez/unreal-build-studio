import React from "react";
import { FileArchive, Folder } from "lucide-react";
import type { OutputTreeNode } from "./outputTree";

const NODE_ICONS = { folder: Folder, zip: FileArchive } as const;
const INDENT_PX = 18;

const TreeLevel: React.FC<{ nodes: OutputTreeNode[]; depth: number }> = ({ nodes, depth }) => (
  <>
    {nodes.map((node) => {
      const Icon = NODE_ICONS[node.kind];
      return (
        <React.Fragment key={`${node.kind}-${node.name}`}>
          <div
            style={{ paddingLeft: depth * INDENT_PX }}
            className="min-w-0 flex items-center gap-[8px]"
          >
            <Icon className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
            <span className="min-w-0 break-all">{node.name}</span>
          </div>
          <TreeLevel nodes={node.children} depth={depth + 1} />
        </React.Fragment>
      );
    })}
  </>
);

/** What the next build leaves in the destination. */
export const OutputTreePreview: React.FC<{
  rootIcon: React.ReactNode;
  rootLabel: string;
  nodes: OutputTreeNode[];
  detachedZips: string[];
}> = ({ rootIcon, rootLabel, nodes, detachedZips }) => (
  <div className="rounded-[13px] border border-[var(--divider)] bg-[var(--surface-code)] px-[14px] py-[12px] flex flex-col gap-[5px] font-mono-code text-[11.5px] leading-[17px] text-[var(--label-secondary)]">
    <div className="min-w-0 flex items-center gap-[8px] text-[var(--label-primary)]">
      <span className="shrink-0 flex items-center">{rootIcon}</span>
      <span className="min-w-0 break-all">{rootLabel}</span>
    </div>
    <TreeLevel nodes={nodes} depth={1} />
    {detachedZips.map((zipPath) => (
      <div key={zipPath} className="min-w-0 flex items-center gap-[8px]">
        <FileArchive className="w-[13px] h-[13px] shrink-0 text-[var(--profile-ink)]" />
        <span className="min-w-0 break-all">{zipPath}</span>
      </div>
    ))}
  </div>
);

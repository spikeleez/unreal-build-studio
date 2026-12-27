import React, { useRef, useState } from "react";
import { Repeat, Tag } from "lucide-react";
import { useWorkspace } from "../../app/AppControllerContext";
import { useVersionChoice } from "../../app/hooks/useVersionChoice";
import { useVersionOutlook } from "../../app/hooks/useVersionOutlook";
import { resetVersionChoice, setVersionChoice } from "../../app/services/versionChoice";
import { useI18n } from "../../i18n";
import type { VersionChoice } from "../../types/versions";
import { formatVersionString } from "../../utils/format";
import { ForgeChip } from "../ForgeChip";
import { ForgePopover } from "../ForgePopover";
import type { ProjectSlotProps } from "../hub/hubProject";
import { VersionPicker } from "./VersionPicker";

export const ProjectVersionChip: React.FC<ProjectSlotProps> = ({ project }) => {
  const { t } = useI18n();
  const { openSurface } = useWorkspace();
  const { profile, lastBuild, isRunning } = project;
  const choice = useVersionChoice(profile.id);
  const { outlook, refreshing, refresh } = useVersionOutlook(profile, `${lastBuild?.id}:${isRunning}`);
  const [open, setOpen] = useState(false);
  const chipRef = useRef<HTMLButtonElement>(null);

  const chosen = choice?.kind === "exact" ? choice.version : null;
  const version = chosen ?? outlook?.next ?? formatVersionString(profile);
  const isRepeated = chosen !== null && chosen === outlook?.last?.version;

  const toggle = () => {
    if (!open && outlook && outlook.shared.state !== "unlinked") void refresh();
    setOpen(!open);
  };

  const pick = (next: VersionChoice | null) => {
    if (next) setVersionChoice(profile.id, next);
    else resetVersionChoice(profile.id);
    setOpen(false);
    chipRef.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <ForgeChip
        ref={chipRef}
        icon={
          isRepeated ? <Repeat className="w-[13px] h-[13px]" /> : <Tag className="w-[13px] h-[13px]" />
        }
        tone={chosen ? "accent" : "default"}
        label={
          isRepeated
            ? t(`Gerar a versão ${version} de novo`, `Build version ${version} again`)
            : t(`Versão da build: ${version}`, `Build version: ${version}`)
        }
        caret
        expanded={open}
        onClick={toggle}
      >
        <span className="tabular-nums">{version}</span>
      </ForgeChip>
      <ForgePopover
        open={open && outlook !== null}
        anchorRef={chipRef}
        width={350}
        onClose={() => setOpen(false)}
        className="p-[8px]"
      >
        {outlook && (
          <VersionPicker
            profile={profile}
            outlook={outlook}
            refreshing={refreshing}
            choice={choice}
            onPick={pick}
            onOpenRules={() => {
              setOpen(false);
              openSurface("version", { profileId: profile.id });
            }}
          />
        )}
      </ForgePopover>
    </>
  );
};

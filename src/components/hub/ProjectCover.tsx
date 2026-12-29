import React from "react";
import { getProjectInitials } from "../../utils/projectCover";

interface ProjectCoverProps {
  thumbnailUrl: string | null;
  projectName: string;
}

const CoverContent: React.FC<ProjectCoverProps & { initialsClassName: string }> = ({
  thumbnailUrl,
  projectName,
  initialsClassName,
}) =>
  thumbnailUrl ? (
    <img src={thumbnailUrl} alt="" draggable={false} className="w-full h-full object-cover" />
  ) : (
    <span className={`font-semibold text-[var(--label-secondary)] ${initialsClassName}`}>
      {getProjectInitials(projectName)}
    </span>
  );

/** Left side of a card: the project image, or the initials of the project. */
export const ProjectCover: React.FC<ProjectCoverProps> = (props) => (
  <div
    aria-hidden="true"
    className="absolute inset-y-[14px] left-[14px] w-[176px] @max-[960px]:w-[146px] @max-[760px]:w-[116px] @max-[560px]:w-[54px] rounded-[11px] overflow-hidden bg-[var(--fill-primary)] flex items-center justify-center pointer-events-none select-none"
  >
    <CoverContent
      {...props}
      initialsClassName="text-[34px] leading-[40px] tracking-[-0.02em] @max-[560px]:text-[18px] @max-[560px]:leading-[22px]"
    />
  </div>
);

/** Reminds which project a surface belongs to. */
export const ProjectCoverThumb: React.FC<ProjectCoverProps> = (props) => (
  <span
    aria-hidden="true"
    className="shrink-0 w-[36px] h-[24px] rounded-[6px] overflow-hidden border border-[var(--divider)] bg-[var(--fill-primary)] flex items-center justify-center select-none"
  >
    <CoverContent {...props} initialsClassName="text-[10px] leading-[12px]" />
  </span>
);

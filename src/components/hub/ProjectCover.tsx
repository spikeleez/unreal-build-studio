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

/** Left side of a card: the project image dissolving into the card, or the initials of the project. */
export const ProjectCover: React.FC<ProjectCoverProps> = (props) => (
  <div
    aria-hidden="true"
    className={`absolute inset-y-0 left-0 w-[206px] @max-[960px]:w-[174px] @max-[760px]:w-[142px] @max-[560px]:w-[78px] overflow-hidden flex items-center justify-center pointer-events-none select-none ${
      props.thumbnailUrl ? "forge-card-cover" : ""
    }`}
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

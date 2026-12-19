import React from "react";
import { ElasticScrollArea } from "../MotionPrimitives";

/** Shared width of every project page, so all sections line up on the same centered column. */
export const PROJECT_PAGE_COLUMN = "w-full max-w-[1160px] mx-auto";

/**
 * Scrollable body of a project page. Page-level actions go in `actions`, right-aligned above
 * the content instead of in a footer.
 */
export const ProjectPageBody: React.FC<{
  children: React.ReactNode;
  actions?: React.ReactNode;
  gapClassName?: string;
}> = ({ children, actions, gapClassName = "gap-[16px]" }) => (
  <div className="h-full flex flex-col min-w-0 overflow-hidden">
    <ElasticScrollArea
      wrapperClassName="flex-1 min-h-0"
      className="px-[32px] pt-[20px] pb-[32px]"
      contentClassName={`flex flex-col ${gapClassName} ${PROJECT_PAGE_COLUMN}`}
    >
      {actions && <div className="flex items-center justify-end flex-wrap gap-[8px]">{actions}</div>}
      {children}
    </ElasticScrollArea>
  </div>
);

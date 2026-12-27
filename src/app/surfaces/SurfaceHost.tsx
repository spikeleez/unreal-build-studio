import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, X } from "lucide-react";
import { ForgeIconButton } from "../../components/ForgeIconButton";
import { ProjectAccentProvider, useCoverAccent, useProjectAccentProps } from "../../components/ProjectAccent";
import { ProjectCoverCard } from "../../components/ProjectCoverCard";
import { useMotionTokens } from "../../components/motion/MotionPreference";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useEscapeLayer } from "../../hooks/useEscapeLayer";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useI18n } from "../../i18n";
import { resolveSingleProjectCoverPalette } from "../../utils/projectCover";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";
import { SURFACE_REGISTRY, type SurfaceDefinition } from "./surfaceRegistry";
import type { SurfaceId, SurfaceProps, SurfaceRequest } from "./surfaceTypes";

/** From this width on, a panel sits beside the Hub instead of over it. */
export const PANEL_DOCK_QUERY = "(min-width: 1180px)";

interface SurfaceFrameProps {
  request: SurfaceRequest;
  definition: SurfaceDefinition<SurfaceId>;
  onClose: () => void;
}

function definitionOf(id: SurfaceId): SurfaceDefinition<SurfaceId> {
  return SURFACE_REGISTRY[id] as unknown as SurfaceDefinition<SurfaceId>;
}

const SurfaceHeader: React.FC<SurfaceFrameProps & { titleId: string }> = ({
  request,
  definition,
  onClose,
  titleId,
}) => {
  const { t } = useI18n();
  const { profile, profiles, hubProjects } = useWorkspace();
  const project = hubProjects.find((p) => p.profile.id === profile.id) ?? null;
  const palette = useMemo(
    () => resolveSingleProjectCoverPalette(profile, profiles),
    [profile, profiles]
  );
  const Icon = definition.icon;

  return (
    <header className="shrink-0 h-[60px] pl-[22px] pr-[14px] flex items-center gap-[12px]">
      {request.returnTo && (
        <ForgeIconButton label={t("Voltar", "Back")} onClick={onClose}>
          <ChevronLeft className="w-[16px] h-[16px]" />
        </ForgeIconButton>
      )}
      {definition.projectScoped ? (
        <ProjectCoverCard
          thumbnailUrl={project?.thumbnailUrl ?? null}
          projectName={project?.displayName ?? profile.name}
          palette={palette}
          size="xs"
        />
      ) : (
        <Icon className="w-[17px] h-[17px] shrink-0 text-[var(--profile-ink)]" />
      )}
      <h2
        id={titleId}
        className="m-0 min-w-0 flex-1 truncate text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]"
      >
        {t(definition.title.pt, definition.title.en)}
        {definition.projectScoped && (
          <span className="ml-[8px] text-[12.5px] font-normal text-[var(--label-secondary)]">
            {project?.displayName ?? profile.name}
          </span>
        )}
      </h2>
      {!request.returnTo && (
        <ForgeIconButton label={t("Fechar", "Close")} onClick={onClose}>
          <X className="w-[16px] h-[16px]" />
        </ForgeIconButton>
      )}
    </header>
  );
};

const SurfaceContent: React.FC<{
  request: SurfaceRequest;
  definition: SurfaceDefinition<SurfaceId>;
}> = ({ request, definition }) => {
  const Content = definition.component;
  const params = request.params as SurfaceProps["params"];
  return <Content params={params} />;
};

/** Follows the content height so the window grows and shrinks smoothly instead of jumping. */
function useContentHeight(contentKey: string): [React.RefObject<HTMLDivElement | null>, number | null] {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setHeight(element.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [contentKey]);

  return [ref, height];
}

const SurfaceWindow: React.FC<SurfaceFrameProps> = (props) => {
  const { request, definition, onClose } = props;
  const motionTokens = useMotionTokens();
  const accent = useProjectAccentProps();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [contentRef, contentHeight] = useContentHeight(request.id);
  const titleId = "surface-window-title";

  useDialogFocus(true, dialogRef);

  return (
    <motion.div
      {...motionTokens.backdrop}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 px-[24px] pt-[60px] pb-[28px]"
      style={{ backdropFilter: "blur(5px)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        ref={dialogRef}
        {...motionTokens.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`outline-none w-full max-h-full overflow-hidden rounded-[18px] border border-[var(--divider-strong)] forge-ambient-window shadow-[var(--shadow-popover)] flex flex-col ${accent.className}`}
        style={{ ...accent.style, maxWidth: definition.width }}
      >
        <SurfaceHeader {...props} titleId={titleId} />
        <motion.div
          initial={false}
          animate={{ height: contentHeight ?? "auto" }}
          transition={motionTokens.disclosure}
          className="min-h-0 overflow-y-auto overscroll-contain"
        >
          <div ref={contentRef} key={request.id} className="forge-choice-fade-in">
            <SurfaceContent request={request} definition={definition} />
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
};

const SurfacePanel: React.FC<SurfaceFrameProps> = (props) => {
  const { request, definition, onClose } = props;
  const motionTokens = useMotionTokens();
  const docked = useMediaQuery(PANEL_DOCK_QUERY);
  const titleId = "surface-panel-title";

  return (
    <>
      {!docked && (
        <motion.div
          {...motionTokens.backdrop}
          className="fixed inset-x-0 bottom-0 top-[44px] z-30 bg-black/30"
          onMouseDown={onClose}
        />
      )}
      <motion.aside
        {...motionTokens.panel}
        role="complementary"
        aria-labelledby={titleId}
        className="fixed right-[12px] bottom-[12px] top-[48px] z-40 max-w-[calc(100vw-24px)] overflow-hidden rounded-[18px] border border-[var(--divider-strong)] forge-ambient-window shadow-[var(--shadow-popover)] flex flex-col"
        style={{ width: definition.width }}
      >
        <SurfaceHeader {...props} titleId={titleId} />
        <div key={request.id} className="flex-1 min-h-0 overflow-y-auto overscroll-contain forge-choice-fade-in">
          <SurfaceContent request={request} definition={definition} />
        </div>
      </motion.aside>
    </>
  );
};

const FRAMES: Record<SurfaceDefinition<SurfaceId>["presentation"], React.FC<SurfaceFrameProps>> = {
  window: SurfaceWindow,
  panel: SurfacePanel,
};

/** Accent of the project being edited, for the window and for anything it opens. */
const SurfaceAccent: React.FC<{ projectScoped: boolean; children: React.ReactNode }> = ({
  projectScoped,
  children,
}) => {
  const { profile, profiles, hubProjects } = useWorkspace();
  const project = hubProjects.find((p) => p.profile.id === profile.id) ?? null;
  const palette = useMemo(
    () => resolveSingleProjectCoverPalette(profile, profiles),
    [profile, profiles]
  );
  const accent = useCoverAccent(project?.thumbnailUrl ?? null, palette);
  return (
    <ProjectAccentProvider accent={projectScoped ? accent : null}>{children}</ProjectAccentProvider>
  );
};

/** Draws the open surface. Replacing it keeps the same frame, so windows never stack or blink. */
export const SurfaceHost: React.FC = () => {
  const { surface, closeSurface } = useAppControllerContext().surfaces;
  const definition = surface ? definitionOf(surface.id) : null;
  useEscapeLayer(surface !== null, closeSurface);

  const Frame = definition ? FRAMES[definition.presentation] : null;
  return createPortal(
    <AnimatePresence>
      {surface && definition && Frame && (
        <SurfaceAccent key={definition.presentation} projectScoped={definition.projectScoped}>
          <Frame request={surface} definition={definition} onClose={closeSurface} />
        </SurfaceAccent>
      )}
    </AnimatePresence>,
    document.body
  );
};

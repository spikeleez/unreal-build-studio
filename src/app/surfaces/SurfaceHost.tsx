import React, { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, animate, motion, type AnimationPlaybackControls } from "motion/react";
import { ChevronLeft, X } from "lucide-react";
import { ForgeIconButton } from "../../components/ForgeIconButton";
import { ProjectCoverThumb } from "../../components/hub/ProjectCover";
import { PluginIcon } from "../../components/plugins/PluginIcon";
import { isCollapsingInside } from "../../components/motion/ForgeCollapse";
import { useMotionTokens } from "../../components/motion/MotionPreference";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useEscapeLayer } from "../../hooks/useEscapeLayer";
import { useLatestRef } from "../../hooks/useLatestRef";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useI18n } from "../../i18n";
import { useAppControllerContext, useWorkspace } from "../AppControllerContext";
import { PANEL_DOCK_QUERY } from "./panelLayout";
import { SURFACE_REGISTRY, type SurfaceDefinition } from "./surfaceRegistry";
import type { SurfaceId, SurfaceProps, SurfaceRequest } from "./surfaceTypes";

interface SurfaceFrameProps {
  request: SurfaceRequest;
  definition: SurfaceDefinition<SurfaceId>;
  onClose: () => void;
}

function definitionOf(id: SurfaceId): SurfaceDefinition<SurfaceId> {
  return SURFACE_REGISTRY[id] as unknown as SurfaceDefinition<SurfaceId>;
}

/** Image and name of what the surface edits, or null when it belongs to the whole app. */
function useSurfaceSubject(
  request: SurfaceRequest,
  definition: SurfaceDefinition<SurfaceId>
): { image: React.ReactNode; name: string } | null {
  const { profile, hubProjects, hubPlugins } = useWorkspace();

  if (definition.scope === "project") {
    const project = hubProjects.find((p) => p.profile.id === profile.id) ?? null;
    const name = project?.displayName ?? profile.name;
    return {
      name,
      image: <ProjectCoverThumb thumbnailUrl={project?.thumbnailUrl ?? null} projectName={name} />,
    };
  }
  if (request.id === "plugin") {
    const plugin = hubPlugins.find((p) => p.plugin.id === request.params.pluginId);
    return plugin
      ? {
          name: plugin.displayName,
          image: <PluginIcon iconUrl={plugin.iconUrl} className="shrink-0 w-[24px] h-[24px]" />,
        }
      : null;
  }
  return null;
}

const SurfaceHeader: React.FC<SurfaceFrameProps & { titleId: string }> = ({
  request,
  definition,
  onClose,
  titleId,
}) => {
  const { t } = useI18n();
  const subject = useSurfaceSubject(request, definition);
  const Icon = definition.icon;

  return (
    <header className="shrink-0 h-[60px] pl-[22px] pr-[14px] flex items-center gap-[12px]">
      {request.returnTo && (
        <ForgeIconButton label={t("Voltar", "Back")} onClick={onClose}>
          <ChevronLeft className="w-[16px] h-[16px]" />
        </ForgeIconButton>
      )}
      {subject?.image ?? (
        <Icon className="w-[17px] h-[17px] shrink-0 text-[var(--profile-ink)]" />
      )}
      <h2
        id={titleId}
        className="m-0 min-w-0 flex-1 truncate text-[15px] leading-[20px] font-semibold text-[var(--label-primary)]"
      >
        {t(definition.title.pt, definition.title.en)}
        {subject && (
          <span className="ml-[8px] text-[12.5px] font-normal text-[var(--label-secondary)]">
            {subject.name}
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

/**
 * Follows the content height so the window grows and shrinks smoothly instead of jumping. It writes
 * to the element, because drawing the whole surface again on every frame is what makes it stutter.
 */
function useFollowContentHeight(
  frameRef: React.RefObject<HTMLDivElement | null>,
  contentRef: React.RefObject<HTMLDivElement | null>,
  contentKey: string,
  enabled: boolean
): void {
  const { resize } = useMotionTokens();
  const resizeRef = useLatestRef(resize);
  const heightRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const content = contentRef.current;
    if (!frame || !content) return;
    if (!enabled) {
      heightRef.current = null;
      frame.style.height = "";
      return;
    }

    let controls: AnimationPlaybackControls | null = null;
    const apply = (height: number) => {
      heightRef.current = height;
      frame.style.height = `${height}px`;
    };
    const follow = () => {
      const target = content.offsetHeight;
      const current = heightRef.current;
      controls?.stop();
      if (current === null || isCollapsingInside(content)) {
        apply(target);
      } else if (current !== target) {
        controls = animate(current, target, {
          ...resizeRef.current(Math.abs(target - current)),
          onUpdate: apply,
        });
      }
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(content);
    return () => {
      observer.disconnect();
      controls?.stop();
    };
  }, [contentKey, contentRef, enabled, frameRef, resizeRef]);
}

const SurfaceWindow: React.FC<SurfaceFrameProps> = (props) => {
  const { request, definition, onClose } = props;
  const motionTokens = useMotionTokens();
  const dialogRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const titleId = "surface-window-title";

  useDialogFocus(true, dialogRef);
  useFollowContentHeight(frameRef, contentRef, request.id, definition.height === undefined);

  return (
    <motion.div
      {...motionTokens.backdrop}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 px-[24px] pt-[60px] pb-[28px]"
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
        className="outline-none w-full max-h-full overflow-hidden rounded-[18px] border border-[var(--divider-strong)] forge-floating-surface shadow-[var(--shadow-popover)] flex flex-col"
        style={{ maxWidth: definition.width, height: definition.height }}
      >
        <SurfaceHeader {...props} titleId={titleId} />
        <div ref={frameRef} className="min-h-0 overflow-y-auto overscroll-contain">
          <div ref={contentRef} key={request.id} className="forge-choice-fade-in">
            <SurfaceContent request={request} definition={definition} />
          </div>
        </div>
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
        className="fixed right-[12px] bottom-[12px] top-[48px] z-40 max-w-[calc(100vw-24px)] overflow-hidden rounded-[18px] border border-[var(--divider-strong)] forge-floating-surface shadow-[var(--shadow-popover)] flex flex-col"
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

/** Draws the open surface. Replacing it keeps the same frame, so windows never stack or blink. */
export const SurfaceHost: React.FC = () => {
  const { surface, closeSurface } = useAppControllerContext().surfaces;
  const definition = surface ? definitionOf(surface.id) : null;
  useEscapeLayer(surface !== null, closeSurface);

  const Frame = definition ? FRAMES[definition.presentation] : null;
  return createPortal(
    <AnimatePresence>
      {surface && definition && Frame && (
        <Frame
          key={definition.presentation}
          request={surface}
          definition={definition}
          onClose={closeSurface}
        />
      )}
    </AnimatePresence>,
    document.body
  );
};

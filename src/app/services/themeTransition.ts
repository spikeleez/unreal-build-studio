import { flushSync } from "react-dom";
import { readDocumentMotionLevel } from "../../components/motion/MotionPreference";
import { createMotionTokens } from "../../components/motion/motionTokens";
import type { ProfileAccentColor, ThemeMode } from "../../types/models";

type ViewTransitionDocument = Document & {
  startViewTransition?: (cb: () => void) => { finished: Promise<void> };
};

const FALLBACK_FADE_MS = 300;

async function runRootRevealTransition(
  mutateRoot: (root: HTMLElement) => void,
  origin: HTMLElement | null | undefined,
  applyState: () => void
): Promise<void> {
  const rect = origin?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : 112;
  const y = rect ? rect.top + rect.height / 2 : window.innerHeight - 64;
  const maxR = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const root = document.documentElement;
  root.style.setProperty("--theme-reveal-x", `${Math.round(x)}px`);
  root.style.setProperty("--theme-reveal-y", `${Math.round(y)}px`);
  root.style.setProperty("--theme-reveal-r", `${Math.ceil(maxR)}px`);

  const doc = document as ViewTransitionDocument;
  const { themeReveal } = createMotionTokens(readDocumentMotionLevel());

  if (typeof doc.startViewTransition === "function" && themeReveal) {
    root.classList.add("vt-theme-freeze");
    try {
      const transition = doc.startViewTransition(() => {
        mutateRoot(root);
        flushSync(applyState);
      });
      await transition.finished.catch(() => {});
    } finally {
      root.classList.remove("vt-theme-freeze");
    }
  } else {
    root.classList.add("theme-fade-fallback");
    mutateRoot(root);
    applyState();
    window.setTimeout(() => root.classList.remove("theme-fade-fallback"), FALLBACK_FADE_MS);
  }
}

export async function runThemeRevealTransition(
  theme: ThemeMode,
  origin: HTMLElement | null | undefined,
  applyThemeState: () => void
): Promise<void> {
  await runRootRevealTransition(
    (root) => root.setAttribute("data-theme", theme),
    origin,
    applyThemeState
  );
}

export async function runAccentRevealTransition(
  accent: ProfileAccentColor,
  origin: HTMLElement | null | undefined,
  applyAccentState: () => void
): Promise<void> {
  await runRootRevealTransition(
    (root) => root.setAttribute("data-accent", accent),
    origin,
    applyAccentState
  );
}

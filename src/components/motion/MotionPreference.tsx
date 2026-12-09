import React, { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { MotionConfig } from "motion/react";
import { createMotionTokens, type MotionTokens, type ResolvedMotionLevel } from "./motionTokens";

export const MOTION_LEVEL_ATTRIBUTE = "data-motion";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const STANDARD_TOKENS = createMotionTokens("standard");

const MotionTokensContext = createContext<MotionTokens>(STANDARD_TOKENS);

function subscribeToSystemReducedMotion(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function readSystemReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  );
}

export function useSystemPrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeToSystemReducedMotion, readSystemReducedMotion, () => false);
}

export function readDocumentMotionLevel(): ResolvedMotionLevel {
  if (typeof document === "undefined") return "standard";
  const value = document.documentElement.getAttribute(MOTION_LEVEL_ATTRIBUTE);
  if (value === "off" || value === "subtle" || value === "standard" || value === "expressive") {
    return value;
  }
  return readSystemReducedMotion() ? "subtle" : "standard";
}

export const MotionPreferenceProvider: React.FC<{
  level: ResolvedMotionLevel;
  children: React.ReactNode;
}> = ({ level, children }) => {
  const tokens = useMemo(() => createMotionTokens(level), [level]);

  useEffect(() => {
    document.documentElement.setAttribute(MOTION_LEVEL_ATTRIBUTE, level);
  }, [level]);

  return (
    <MotionTokensContext.Provider value={tokens}>
      <MotionConfig reducedMotion={tokens.reducedMotion}>{children}</MotionConfig>
    </MotionTokensContext.Provider>
  );
};

export function useMotionTokens(): MotionTokens {
  return useContext(MotionTokensContext);
}

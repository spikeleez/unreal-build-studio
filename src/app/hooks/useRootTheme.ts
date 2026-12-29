import { useEffect } from "react";
import type { ThemeMode } from "../../types/models";
import { applyRootTheme } from "../services/rootTheme";

/** Keeps the theme of the document in step with the settings. */
export function useRootTheme(theme: ThemeMode | undefined): void {
  useEffect(() => applyRootTheme(theme), [theme]);
}

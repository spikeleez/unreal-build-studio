import type { ThemeMode } from "../../types/models";
import { normalizeThemeMode } from "../../utils/format";

export function applyRootTheme(theme: ThemeMode | undefined): void {
  document.documentElement.setAttribute("data-theme", normalizeThemeMode(theme));
}

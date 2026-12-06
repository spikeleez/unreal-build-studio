import React, { createContext, useContext, useEffect, useMemo } from "react";
import type { AppLanguage } from "./types/models";

export interface I18nContextValue {
  lang: AppLanguage;
  isEn: boolean;
  dateLocale: string;
  t: (pt: string, en: string) => string;
}

export function normalizeLanguage(val?: string | null): AppLanguage {
  return val === "en" ? "en" : "pt-BR";
}

export function tx(lang: AppLanguage | undefined | null, pt: string, en: string): string {
  return lang === "en" ? en : pt;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "pt-BR",
  isEn: false,
  dateLocale: "pt-BR",
  t: (pt) => pt,
});

export const I18nProvider: React.FC<{
  language?: AppLanguage;
  children: React.ReactNode;
}> = ({ language, children }) => {
  const lang = normalizeLanguage(language);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      isEn: lang === "en",
      dateLocale: lang === "en" ? "en-US" : "pt-BR",
      t: (pt, en) => (lang === "en" ? en : pt),
    }),
    [lang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

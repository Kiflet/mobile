import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";

import am from "./am.json";
import en from "./en.json";

export type Language = "en" | "am";

/** Each language in its own words, for whoever can't read the other. */
export const languageNames = { am: "አማርኛ", en: "English" } as const;

export const resources = { en: { translation: en }, am: { translation: am } } as const;

export function asLanguage(code: string | null | undefined): Language {
  return code === "am" ? "am" : "en";
}

// The language to start in: the first of the phone's languages that the app
// has, else English. It is only suggested: the driver chooses, the first time
// the app starts (docs/design.md, section 10).
export function preferredLanguage(
  locales: readonly { languageCode: string | null }[],
): Language {
  const known = locales.find((l) => l.languageCode === "am" || l.languageCode === "en");
  return asLanguage(known?.languageCode);
}

export function startI18n(language: Language) {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    resources,
    lng: language,
    fallbackLng: "en",
    // React escapes what it shows.
    interpolation: { escapeValue: false },
    // The words are in the bundle, so they are ready before the first screen.
    initAsync: false,
  });
  return i18n;
}

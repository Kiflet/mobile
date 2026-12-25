import type { Db } from "@/data/db";
import { getMeta, setMeta, type ChosenLanguage } from "@/data/meta";
import { settingsOf } from "@/data/settings";

/**
 * Chooses the language on this phone, before signing in. The next driver to
 * sign in takes it with them: it was they who chose it.
 */
export function chooseLanguage(db: Db, code: ChosenLanguage["code"]): void {
  setMeta(db, "language", { code, fresh: true });
}

/**
 * Makes a leaving driver's language the phone's, so that they can read how to
 * sign in again. The next driver doesn't take it with them.
 */
export function keepLanguage(db: Db, driverId: string): void {
  const { language } = settingsOf(db, driverId);
  if (language) setMeta(db, "language", { code: language, fresh: false });
}

/** The driver's language, else the one chosen on this phone, else null. */
export function chosenLanguage(db: Db, driverId: string | null) {
  const theirs = driverId ? settingsOf(db, driverId).language : "";
  return theirs || (getMeta(db, "language")?.code ?? null);
}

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

/** The driver's language, else the one chosen on this phone, else null. */
export function chosenLanguage(db: Db, driverId: string | null) {
  const theirs = driverId ? settingsOf(db, driverId).language : "";
  return theirs || (getMeta(db, "language")?.code ?? null);
}

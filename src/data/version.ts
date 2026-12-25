import type { Db } from "./db";
import { dropMeta, getMeta, setMeta } from "./meta";

/**
 * Whether the server has refused this version of the app as too old. Kept by
 * version: once Kiflet is updated it is over, before the server has said so.
 */
export const isTooOld = (db: Db, appVersion: string) =>
  getMeta(db, "too_old") === appVersion;

/** The server has taken this version of the app, or refused it as too old. */
export function noteVersion(db: Db, appVersion: string, taken: boolean): void {
  if (taken !== isTooOld(db, appVersion)) return; // known already
  if (taken) dropMeta(db, "too_old");
  else setMeta(db, "too_old", appVersion);
}

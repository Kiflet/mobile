import type { Db } from "@/data/db";

/**
 * What an action needs: the database, the signed-in driver, and the phone's
 * clock, IDs and sync, which the tests replace.
 */
export interface Work {
  db: Db;
  driverId: string;
  now(): Date;
  /** A new UUID. */
  newId(): string;
  /** Asks the sync to run this soon, in milliseconds. */
  requestSync(inMs: number): void;
}

/** Soon after an action, so a few taps in a row go together. */
export const SYNC_SOON_MS = 800;

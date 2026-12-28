import { eq } from "drizzle-orm";

import type { Schema } from "@kiflet/api";

import type { Trip } from "@/domain/gps";

import { write, type Db } from "./db";
import { meta } from "./schema";

/**
 * The version of the server's objects this release reads. Raised by a release
 * that reads fields the loads stored by an older one don't have: each driver's
 * next sync is then a full download.
 */
export const SERVER_SCHEMA = 1;

/** What the phone keeps of who a driver is, from the sign-in and the sync. */
export type Profile = Schema<"DriverProfile">;

export type Trouble =
  /** No signal, or the server can't be reached. */
  | "no_answer"
  /** The server failed. */
  | "server"
  /** Too many requests. */
  | "busy"
  /** The company's account is paused. */
  | "paused"
  /** This version of the app is too old. */
  | "update";

/** How a driver's sync is going; what the sending pill shows. */
export interface SyncState {
  trouble: Trouble | null;
  /** Runs that failed since the last that didn't. */
  failures: number;
  /** The next run isn't before this. */
  retryAt: number | null;
  /** Slow round trips, or none getting through: smaller batches. */
  weak: boolean;
  /** How many times the batches were halved, the server refusing larger ones. */
  halvings: number;
  lastSyncAt: number | null;
  /** The server's clock less the phone's, in milliseconds. */
  clockOffset: number;
}

export const newSyncState: SyncState = {
  trouble: null,
  failures: 0,
  retryAt: null,
  weak: false,
  halvings: 0,
  lastSyncAt: null,
  clockOffset: 0,
};

/** The language chosen on this phone; `fresh` until a driver signs in. */
export interface ChosenLanguage {
  code: "en" | "am";
  fresh: boolean;
}

/** The colours the app is in: the phone's setting, or always one of them. */
export type Look = "phone" | "day" | "night";

/** Every key of `meta`, and what it holds, as JSON. */
interface Values {
  device_id: string;
  /** The driver signed in on this phone. */
  driver: string;
  /** Who was signed in last, when nobody is; `ended` when it wasn't they who left. */
  last_driver: { id: string; ended: boolean };
  language: ChosenLanguage;
  look: Look;
  config: { etag: string | null; config: unknown };
  lease: { holder: string; until: number };
  /** The notification tapped last, which Android may bring again. */
  tapped: string;
  /** The version of the app the server refused as too old (src/data/version.ts). */
  too_old: string;
  [profile: `profile:${string}`]: Profile;
  [sync: `sync:${string}`]: SyncState;
  /** Where the driver's trip is, for the next fix (src/domain/gps.ts). */
  [trip: `trip:${string}`]: Trip;
  /**
   * When a driver whose rows are still on the phone was first found to have
   * left it to another, by the server's clock.
   */
  [left: `left:${string}`]: number;
  /** When the server was last told where to notify this phone, in this sign-in. */
  [push: `push:${string}`]: number;
  /** Where the driver's next sync carries on from. Never read, only sent back. */
  [cursor: `cursor:${string}`]: { schema: number; cursor: string };
}

export function getMeta<K extends keyof Values>(db: Db, key: K): Values[K] | null {
  const row = db.select().from(meta).where(eq(meta.key, key)).get();
  return row ? (JSON.parse(row.value) as Values[K]) : null;
}

export function setMeta<K extends keyof Values>(db: Db, key: K, to: Values[K]): void {
  const value = JSON.stringify(to);
  db.insert(meta)
    .values({ key, value })
    .onConflictDoUpdate({ target: meta.key, set: { value } })
    .run();
}

export function dropMeta(db: Db, key: keyof Values): void {
  db.delete(meta).where(eq(meta.key, key)).run();
}

export function syncStateOf(db: Db, driverId: string): SyncState {
  return { ...newSyncState, ...getMeta(db, `sync:${driverId}`) };
}

/** Changes how the driver's sync is going, and returns it. */
export function changeSyncState(
  db: Db,
  driverId: string,
  change: (state: SyncState) => Partial<SyncState>,
): SyncState {
  return write(db, (tx) => {
    const state = syncStateOf(tx, driverId);
    const next = { ...state, ...change(state) };
    setMeta(tx, `sync:${driverId}`, next);
    return next;
  });
}

/** The cursor to send, empty for a full download. */
export function cursorOf(db: Db, driverId: string): string {
  const kept = getMeta(db, `cursor:${driverId}`);
  return kept?.schema === SERVER_SCHEMA ? kept.cursor : "";
}

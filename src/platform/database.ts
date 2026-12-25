import { drizzle } from "drizzle-orm/expo-sqlite";
import { addDatabaseChangeListener, openDatabaseSync } from "expo-sqlite";
import { Paths } from "expo-file-system";

import type { Db } from "@/data/db";
import { migrate } from "@/data/migrate";

/** The app's database, opened and migrated. Throws when the phone is full. */
export function openDatabase(): Db {
  // The change listener is what the screens' live reads wait on.
  const file = openDatabaseSync("kiflet.db", { enableChangeListener: true });
  try {
    file.execSync(`
      PRAGMA journal_mode = WAL;    -- the screens read while the sync writes
      PRAGMA synchronous = FULL;    -- a saved delivery outlives a dead battery
      PRAGMA busy_timeout = 5000;   -- wait for a background sync's runtime
    `);
    const db = drizzle(file);
    migrate(db);
    return db;
  } catch (error) {
    file.closeSync();
    throw error;
  }
}

/**
 * Calls `listener` after the database has changed: once for all of a
 * transaction, when it is over. Returns what stops it.
 */
export function onDatabaseChange(listener: () => void): () => void {
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const subscription = addDatabaseChangeListener(() => {
    waiting ??= setTimeout(() => {
      waiting = undefined;
      listener();
    });
  });
  return () => {
    clearTimeout(waiting);
    subscription.remove();
  };
}

/** What Kiflet keeps on the phone, in KB: the database, photos and all. */
export const storageKb = () => Math.round((Paths.document.size ?? 0) / 1024);

/** What is free on the phone, in KB. */
export const freeKb = () => Math.round(Paths.availableDiskSpace / 1024);

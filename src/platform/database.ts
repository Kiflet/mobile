import { drizzle } from "drizzle-orm/expo-sqlite";
import { openDatabaseSync } from "expo-sqlite";

import type { Db } from "@/data/db";
import { migrate } from "@/data/migrate";

function open(): Db {
  // The change listener is what the screens' live queries wait on.
  const file = openDatabaseSync("kiflet.db", { enableChangeListener: true });
  file.execSync(`
    PRAGMA journal_mode = WAL;    -- the screens read while the sync writes
    PRAGMA synchronous = FULL;    -- a saved delivery outlives a dead battery
    PRAGMA busy_timeout = 5000;   -- wait for the location task's runtime
  `);
  const db = drizzle(file);
  migrate(db);
  return db;
}

/** The app's database, opened and migrated when this is first imported. */
export const db = open();

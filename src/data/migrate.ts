import { sql } from "drizzle-orm";

import { rowOf, write, type Db } from "./db";
import { migrations } from "./migrations";

/**
 * Brings the database to this version's schema: all of it, or nothing.
 * SQLite's `user_version` counts the migrations done. When it is ahead of this
 * version's (an update rolled back), there is nothing to do: migrations only
 * add, so the older version still finds what it knows.
 */
export function migrate(db: Db, all: readonly (readonly string[])[] = migrations): void {
  write(db, (tx) => {
    const { user_version: done } = rowOf<{ user_version: number }>(
      tx,
      sql`PRAGMA user_version`,
    );
    if (done >= all.length) return;
    for (const statement of all.slice(done).flat()) tx.run(sql.raw(statement));
    tx.run(sql.raw(`PRAGMA user_version = ${all.length}`));
  });
}

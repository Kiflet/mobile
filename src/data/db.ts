import type { SQL } from "drizzle-orm";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";

/**
 * The database, or a transaction of it: expo-sqlite's on the phone
 * (src/platform/database.ts), better-sqlite3's in the tests. Both are
 * synchronous, so nothing else of the app runs inside a transaction.
 */
export type Db = BaseSQLiteDatabase<"sync", unknown>;

/**
 * Runs `fn` in one transaction that has the right to write from its start.
 * A background sync's runtime may write at the same time: a transaction that
 * read first and asked to write later could be refused.
 */
export function write<T>(db: Db, fn: (tx: Db) => T): T {
  // Drizzle types the callback's result as `T | (never if T is a promise)`.
  return db.transaction((tx) => fn(tx) as never, { behavior: "immediate" }) as T;
}

/**
 * The one row a raw query gives. Not with `get`, which lint refuses for raw
 * SQL: on the phone it takes the row and leaves the statement unfinished, and
 * SQLite can't rewrite its file (VACUUM) or empty its log while one is open.
 */
export function rowOf<T>(db: Db, query: SQL): T {
  return db.all<T>(query)[0]!;
}

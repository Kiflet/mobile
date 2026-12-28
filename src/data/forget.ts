import { eq, like, notInArray, sql } from "drizzle-orm";

import { rowOf, write, type Db } from "./db";
import { note } from "./diag";
import { dropMeta, getMeta, setMeta } from "./meta";
import { waitingCount } from "./outbox";
import {
  diagLog,
  drafts,
  files,
  messages,
  meta,
  notices,
  outbox,
  positions,
  settings,
  shipments,
  usage,
} from "./schema";

/** How long the work of a driver who left the phone is kept for them. */
const KEPT_MS = 30 * 24 * 60 * 60_000;

// Every table whose rows are a driver's.
const theirs = [shipments, outbox, positions, files, drafts, messages, notices, settings];

/** What the phone is, whoever drives with it. */
const PHONES_OWN = ["device_id", "language", "look", "config"];

/**
 * Deletes what is left of the drivers who left the phone 30 days ago or more,
 * now that another has it (docs/architecture.md, section 10). `now` is the
 * server's, and the days are counted from the first time it finds them gone:
 * a phone's clock may be years off, and must not cost a delivery. Returns
 * their files, for the caller to delete.
 */
export function forgetLongGone(db: Db, driverId: string, now: Date): string[] {
  return write(db, (tx) => {
    const others = tx
      .select({ key: meta.key })
      .from(meta)
      .where(like(meta.key, "profile:%"))
      .all()
      .map(({ key }) => key.slice("profile:".length))
      .filter((id) => id !== driverId);
    return others.flatMap((id) => {
      const since = getMeta(tx, `left:${id}`);
      if (since === null) setMeta(tx, `left:${id}`, now.getTime());
      if (since === null || now.getTime() - since < KEPT_MS) return [];
      note(tx, now, "driver_forgotten", `${waitingCount(tx, id)} waiting`);
      const theirFiles = eq(files.driverId, id);
      const uris = tx.select({ uri: files.uri }).from(files).where(theirFiles).all();
      for (const table of theirs) tx.delete(table).where(eq(table.driverId, id)).run();
      for (const kind of ["profile", "sync", "cursor", "left", "trip", "push"] as const) {
        dropMeta(tx, `${kind}:${id}`);
      }
      return uris.map(({ uri }) => uri);
    });
  });
}

/**
 * Deletes every driver and all that is theirs. What is left is the phone's own:
 * its ID, its language and colours, and the server's config. Returns the files,
 * for the caller to delete.
 */
export function forgetAll(db: Db, now: Date): string[] {
  const uris = write(db, (tx) => {
    const all = tx.select({ uri: files.uri }).from(files).all();
    for (const table of [...theirs, usage, diagLog]) tx.delete(table).run();
    tx.delete(meta).where(notInArray(meta.key, PHONES_OWN)).run();
    note(tx, now, "all_deleted");
    return all.map(({ uri }) => uri);
  });
  try {
    // Deleted rows stay in the file until it is written anew.
    db.run(sql`VACUUM`);
    rowOf(db, sql`PRAGMA wal_checkpoint(TRUNCATE)`);
  } catch (error) {
    // A full phone has no room for that. They are gone from the app all the same.
    note(db, now, "vacuum_failed", String(error));
  }
  return uris;
}

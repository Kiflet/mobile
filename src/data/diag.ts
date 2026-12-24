import { desc, lte, sql } from "drizzle-orm";

import type { Db } from "./db";
import { diagLog, usage } from "./schema";

const KEPT = 500;

/**
 * Notes something that happened, for support. Codes, counts and IDs only:
 * never a customer's name, number or address, nor the driver's token.
 */
export function note(db: Db, at: Date, kind: string, detail?: string): void {
  db.insert(diagLog).values({ at, kind, detail }).run();
  const oldest = db
    .select({ seq: diagLog.seq })
    .from(diagLog)
    .orderBy(desc(diagLog.seq))
    .limit(1)
    .offset(KEPT)
    .get();
  if (oldest) db.delete(diagLog).where(lte(diagLog.seq, oldest.seq)).run();
}

/** Adds to the data the app used on this day. */
export function countBytes(db: Db, now: Date, up: number, down: number): void {
  db.insert(usage)
    .values({ day: now.toISOString().slice(0, 10), bytesUp: up, bytesDown: down })
    .onConflictDoUpdate({
      target: usage.day,
      set: {
        bytesUp: sql`${usage.bytesUp} + ${up}`,
        bytesDown: sql`${usage.bytesDown} + ${down}`,
      },
    })
    .run();
}

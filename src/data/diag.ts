import { desc, like, lte, sql, sum } from "drizzle-orm";

import { dateOf } from "@/domain/time";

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

/**
 * Notes what went wrong, if it can: on a full phone it can't, and that must not
 * hide the problem itself. Never inside a transaction, which would carry on.
 */
export function tryNote(...what: Parameters<typeof note>): void {
  try {
    note(...what);
  } catch {
    // The phone is full.
  }
}

/** Adds to the data the app used on this day. */
export function countBytes(db: Db, now: Date, up: number, down: number): void {
  db.insert(usage)
    .values({ day: dateOf(now), bytesUp: up, bytesDown: down })
    .onConflictDoUpdate({
      target: usage.day,
      set: {
        bytesUp: sql`${usage.bytesUp} + ${up}`,
        bytesDown: sql`${usage.bytesDown} + ${down}`,
      },
    })
    .run();
}

/** The bytes the app sent and received today, and this month. */
export function dataUsed(db: Db, now: Date): { today: number; month: number } {
  const day = dateOf(now);
  const during = (days: string) => {
    const used = db
      .select({ up: sum(usage.bytesUp), down: sum(usage.bytesDown) })
      .from(usage)
      .where(like(usage.day, `${days}%`))
      .get();
    return Number(used?.up ?? 0) + Number(used?.down ?? 0);
  };
  return { today: during(day), month: during(day.slice(0, 7)) };
}

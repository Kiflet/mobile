import { and, asc, count, eq, max } from "drizzle-orm";

import type { OutboxEntry, OutboxItem } from "@/domain/outbox";

import type { Db } from "./db";
import { outbox } from "./schema";

type NewItem = OutboxEntry & {
  clientId: string;
  driverId: string;
  shipmentId: string;
  now: Date;
  sendAfter?: Date;
};

const ofLoad = (driverId: string, shipmentId: string) =>
  and(eq(outbox.driverId, driverId), eq(outbox.shipmentId, shipmentId));

/**
 * Adds an item after the others. Its time is always later than that of the
 * load's items still waiting: the server applies a sync's moves by their
 * times, and a phone's clock may have been set back between two of them.
 */
export function append(tx: Db, item: NewItem): void {
  const { now, sendAfter, ...row } = item;
  const last = tx
    .select({ at: max(outbox.recordedAt) })
    .from(outbox)
    .where(ofLoad(item.driverId, item.shipmentId))
    .get();
  const after = last?.at ? last.at.getTime() + 1 : 0;
  const recordedAt = new Date(Math.max(now.getTime(), after));
  tx.insert(outbox)
    .values({ ...row, recordedAt, sendAfter })
    .run();
}

/** A load's items not yet confirmed, in the order they were recorded. */
export function waitingFor(db: Db, driverId: string, shipmentId: string): OutboxItem[] {
  // A row's payload is of its kind: append takes them together.
  return db
    .select({
      clientId: outbox.clientId,
      shipmentId: outbox.shipmentId,
      kind: outbox.kind,
      payload: outbox.payload,
      recordedAt: outbox.recordedAt,
      sendAfter: outbox.sendAfter,
    })
    .from(outbox)
    .where(ofLoad(driverId, shipmentId))
    .orderBy(asc(outbox.seq))
    .all() as OutboxItem[];
}

/** How many things the driver did that the server hasn't answered for. */
export function waitingCount(db: Db, driverId: string): number {
  const mine = eq(outbox.driverId, driverId);
  return db.select({ n: count() }).from(outbox).where(mine).get()?.n ?? 0;
}

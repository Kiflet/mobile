import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";

import type { Db } from "./db";
import { syncStateOf } from "./meta";
import { waitingFor } from "./outbox";
import { messages, shipments } from "./schema";

export type Message = typeof messages.$inferSelect;

/** What the office wrote and the driver hasn't seen, newest first. */
export function unseenMessages(db: Db, driverId: string): Message[] {
  return db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.driverId, driverId),
        isNull(messages.seenAt),
        isNotNull(messages.from),
      ),
    )
    .orderBy(desc(messages.at))
    .all();
}

/**
 * What the office and the driver wrote about a load, oldest first, the
 * driver's own not yet sent among them. All by the server's clock: the
 * driver's were timed by the phone's, which may be hours off.
 */
export function conversationOf(db: Db, driverId: string, shipmentId: string) {
  const { clockOffset } = syncStateOf(db, driverId);
  const sent = db
    .select()
    .from(messages)
    .where(and(eq(messages.driverId, driverId), eq(messages.shipmentId, shipmentId)))
    .all()
    .map(({ id, from, kind, note, body, at, seenAt }) => {
      const isNew = from !== null && seenAt === null;
      return { id, from, kind, note, body, at, isNew, waiting: false };
    });
  const waiting = waitingFor(db, driverId, shipmentId).flatMap((item) =>
    item.kind === "message"
      ? {
          id: item.clientId,
          from: null,
          kind: null,
          note: null,
          body: item.payload.text,
          at: item.recordedAt,
          isNew: false,
          waiting: true,
        }
      : [],
  );
  return [...sent, ...waiting]
    .map((message) =>
      message.from === null
        ? { ...message, at: new Date(message.at.getTime() + clockOffset) }
        : message,
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** A load's messages, or one that can't be opened with its load, as a line of the list. */
export interface Talk {
  /** The newest that is new, or the newest of all. */
  message: Pick<Message, "id" | "from" | "kind" | "note" | "body" | "at">;
  /** The load whose messages it opens; null when that load isn't on the phone. */
  shipmentId: string | null;
  /** Empty for what the office wrote to every driver. */
  ref: string;
  isNew: boolean;
}

/** Everything written, newest first: a line for each load. */
export function talksOf(db: Db, driverId: string): Talk[] {
  const loads = db
    .select({ id: shipments.id, ref: shipments.ref })
    .from(shipments)
    .where(and(eq(shipments.driverId, driverId), isNull(shipments.removedReason)))
    .all();
  const talks = loads.flatMap(({ id, ref }): Talk[] => {
    const all = conversationOf(db, driverId, id);
    const unread = all.findLast((message) => message.isNew);
    const message = unread ?? all.at(-1);
    return message ? [{ message, shipmentId: id, ref, isNew: !!unread }] : [];
  });
  const open = new Set(loads.map(({ id }) => id));
  const alone = db
    .select()
    .from(messages)
    .where(and(eq(messages.driverId, driverId), isNotNull(messages.from)))
    .all()
    .filter(({ shipmentId }) => !shipmentId || !open.has(shipmentId))
    .map((message) => ({
      message,
      shipmentId: null,
      ref: message.trackingNumber?.split("-").at(-1) ?? "",
      isNew: message.seenAt === null,
    }));
  return [...talks, ...alone].sort(
    (a, b) => b.message.at.getTime() - a.message.at.getTime(),
  );
}

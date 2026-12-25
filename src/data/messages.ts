import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";

import type { Db } from "./db";
import { syncStateOf } from "./meta";
import { waitingFor } from "./outbox";
import { messages } from "./schema";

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

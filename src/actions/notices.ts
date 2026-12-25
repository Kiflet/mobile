import { and, eq, isNull } from "drizzle-orm";

import { messages, notices } from "@/data/schema";

import type { Work } from "./work";

/** The driver has read a notice. */
export function dismiss(work: Work, id: string): void {
  work.db
    .delete(notices)
    .where(and(eq(notices.id, id), eq(notices.driverId, work.driverId)))
    .run();
}

/** The driver has opened a load's messages. */
export function markAllSeen(work: Work, shipmentId: string): void {
  work.db
    .update(messages)
    .set({ seenAt: work.now() })
    .where(
      and(
        eq(messages.driverId, work.driverId),
        eq(messages.shipmentId, shipmentId),
        isNull(messages.seenAt),
      ),
    )
    .run();
}

/** The driver has read a message from the office. */
export function markSeen(work: Work, id: string): void {
  work.db
    .update(messages)
    .set({ seenAt: work.now() })
    .where(and(eq(messages.id, id), eq(messages.driverId, work.driverId)))
    .run();
}

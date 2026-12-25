import { and, eq } from "drizzle-orm";

import { outbox } from "@/data/schema";
import type { WaitingMove } from "@/domain/sms";

import type { Work } from "./work";

/**
 * Remembers that the driver opened a text for a move, or didn't want to. The
 * move still goes with the next sync: whether the text was ever sent, only the
 * phone's messages know.
 */
export function answerSmsOffer(
  work: Work,
  clientId: string,
  sms: NonNullable<WaitingMove["sms"]>,
): void {
  work.db
    .update(outbox)
    .set({ sms })
    .where(and(eq(outbox.clientId, clientId), eq(outbox.driverId, work.driverId)))
    .run();
}

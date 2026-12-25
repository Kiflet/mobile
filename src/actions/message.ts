import { write } from "@/data/db";
import { append } from "@/data/outbox";

import { SYNC_SOON_MS, type Work } from "./work";

/** The server refuses a longer one for good. */
export const MESSAGE_MOST = 1000;

/** Writes to the office about a load. Returns the message's ID. */
export function sendMessage(work: Work, shipmentId: string, text: string): string {
  const body = text.trim();
  // The server refuses an empty one for good; the screen doesn't offer it.
  if (!body) throw new Error("sendMessage: nothing written");
  const clientId = work.newId();
  write(work.db, (tx) =>
    append(tx, {
      kind: "message",
      payload: { text: body },
      clientId,
      driverId: work.driverId,
      shipmentId,
      now: work.now(),
    }),
  );
  work.requestSync(SYNC_SOON_MS);
  return clientId;
}

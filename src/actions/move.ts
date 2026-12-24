import { and, eq } from "drizzle-orm";

import { write } from "@/data/db";
import { loadOf } from "@/data/loads";
import { append, waitingFor } from "@/data/outbox";
import { outbox } from "@/data/schema";
import { UNDO_MS, undoOver, type Place } from "@/domain/outbox";

import type { Work } from "./work";

export interface Move {
  shipmentId: string;
  /** The status it leads to: one the server's config offers for the load. */
  to: string;
  /** Why, for a delay or a problem: a code from the config. */
  reason?: string;
  note?: string;
  place: Place | null;
}

/**
 * Moves a load on: Start trip, I've arrived, Back on the road, a delay or a
 * problem. Returns the ID `undo` takes, or null when the load is there already
 * (a second tap).
 */
export function move(work: Work, { shipmentId, to, place, ...why }: Move): string | null {
  const reason = why.reason ?? "";
  const note = why.note?.trim() ?? "";
  const clientId = write(work.db, (tx) => {
    const load = loadOf(tx, work.driverId, shipmentId);
    if (!load) throw new Error("move: the load is not on this phone");
    if (load.status === to && (load.statusReason ?? "") === reason && !note) return null;
    const id = work.newId();
    const now = work.now();
    append(tx, {
      kind: "status",
      payload: { to, reason, note, place },
      clientId: id,
      driverId: work.driverId,
      shipmentId,
      now,
      sendAfter: new Date(now.getTime() + UNDO_MS),
    });
    return id;
  });
  if (clientId) work.requestSync(UNDO_MS);
  return clientId;
}

/**
 * Takes a move back, as if it was never made. False once it may have been
 * sent, or when the load has moved on since.
 */
export function undo(work: Work, clientId: string): boolean {
  return write(work.db, (tx) => {
    const mine = and(eq(outbox.clientId, clientId), eq(outbox.driverId, work.driverId));
    const item = tx.select().from(outbox).where(mine).get();
    if (!item || undoOver(item.sendAfter, work.now())) return false;
    const last = waitingFor(tx, work.driverId, item.shipmentId)
      .filter((other) => other.kind !== "message")
      .at(-1);
    if (last?.clientId !== clientId) return false;
    tx.delete(outbox).where(mine).run();
    return true;
  });
}

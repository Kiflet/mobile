import { and, eq, isNull } from "drizzle-orm";

import { moveToText, smsFor, type WaitingMove } from "@/domain/sms";

import { configOf } from "./config";
import type { Db } from "./db";
import { getMeta, syncStateOf } from "./meta";
import { waitingFor } from "./outbox";
import { shipments } from "./schema";

/** The number a driver texts; empty when there is none. */
export const smsNumberOf = (db: Db, driverId: string) =>
  getMeta(db, `profile:${driverId}`)?.sms_number || configOf(db).sms_number;

/** A move that has waited too long for data, and the text that tells of it. */
export interface SmsOffer {
  move: WaitingMove;
  number: string;
  /** The server's part of the text; the reason goes after it. */
  command: string;
}

/**
 * What the driver can tell the office by SMS now: one move of each load, or of
 * one load. Nothing while the company's account is paused, which a text
 * doesn't get past.
 */
export function smsOffers(
  db: Db,
  driverId: string,
  now: Date,
  shipmentId?: string,
): SmsOffer[] {
  const number = smsNumberOf(db, driverId);
  const { trouble, lastSyncAt } = syncStateOf(db, driverId);
  if (!number || trouble === "paused") return [];
  const config = configOf(db);
  const loads = db
    .select({ id: shipments.id, ref: shipments.ref, status: shipments.status })
    .from(shipments)
    .where(
      and(
        eq(shipments.driverId, driverId),
        isNull(shipments.removedReason),
        shipmentId ? eq(shipments.id, shipmentId) : undefined,
      ),
    )
    .all();
  return loads.flatMap(({ id, ref, status }) => {
    const waiting = waitingFor(db, driverId, id);
    const move = moveToText(config, status, waiting, { now, lastSyncAt });
    const command = move && smsFor(config, move.payload.to, ref);
    return command ? [{ move, number, command }] : [];
  });
}

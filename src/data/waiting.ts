import { count, eq, ne, type SQL } from "drizzle-orm";

import type { OutboxItem } from "@/domain/outbox";

import type { Db } from "./db";
import { waitingFor } from "./outbox";
import { drafts, files, outbox, shipments } from "./schema";

/** One thing the driver did that the office doesn't know of yet. */
export type Waiting = OutboxItem & {
  /** Its load's reference; empty when the load has left the phone. */
  ref: string;
  /** A delivery's photos, and its files with the signature. */
  photos: number;
  files: number;
  /** How many of the files the server has. */
  filesSent: number;
};

/** All of it, in the order it was done. */
export function waitingOf(db: Db, driverId: string): Waiting[] {
  const loads = db
    .select({ id: shipments.id, ref: shipments.ref })
    .from(shipments)
    .where(eq(shipments.driverId, driverId))
    .all();
  const refs = new Map(loads.map(({ id, ref }) => [id, ref]));
  const all = db.select().from(files).where(eq(files.driverId, driverId)).all();
  return waitingFor(db, driverId).map((item) => {
    const its = all.filter(({ owner }) => owner === item.clientId);
    return {
      ...item,
      ref: refs.get(item.shipmentId) ?? "",
      photos: its.filter(({ kind }) => kind === "photo").length,
      files: its.length,
      filesSent: its.filter(({ state }) => state === "uploaded").length,
    };
  });
}

/** What would be lost with the phone's data, whichever driver did it. */
export function unsentOnPhone(db: Db, driverId: string) {
  const items = (where: SQL) =>
    db.select({ n: count() }).from(outbox).where(where).get()?.n ?? 0;
  const begun = (where?: SQL) =>
    db.select({ n: count() }).from(drafts).where(where).get()?.n ?? 0;
  return {
    deliveries: items(eq(outbox.kind, "pod")),
    /** Moves and messages. */
    updates: items(ne(outbox.kind, "pod")),
    /** Deliveries begun and not saved. */
    drafts: begun(),
    /** Some of it is another driver's. */
    others:
      items(ne(outbox.driverId, driverId)) + begun(ne(drafts.driverId, driverId)) > 0,
  };
}

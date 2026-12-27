import { and, asc, eq } from "drizzle-orm";

import type { Db } from "./db";
import { drafts, files } from "./schema";

/** The owner of the files of a delivery not yet saved. */
export const draftOwner = (shipmentId: string) => `draft:${shipmentId}`;

export const draftIs = (driverId: string, shipmentId: string) =>
  and(eq(drafts.driverId, driverId), eq(drafts.shipmentId, shipmentId));

export const filesOfDraft = (driverId: string, shipmentId: string) =>
  and(eq(files.driverId, driverId), eq(files.owner, draftOwner(shipmentId)));

/** The delivery the driver began on this load, if they did. */
export function draftOf(db: Db, driverId: string, shipmentId: string) {
  const draft = db.select().from(drafts).where(draftIs(driverId, shipmentId)).get();
  if (!draft) return null;
  const its = db
    .select()
    .from(files)
    .where(filesOfDraft(driverId, shipmentId))
    .orderBy(asc(files.takenAt))
    .all();
  return {
    form: draft.form,
    photos: its.filter(({ kind }) => kind === "photo"),
    signature: its.find(({ kind }) => kind === "signature") ?? null,
  };
}

/** The loads whose delivery the driver began and hasn't saved. */
export function draftLoads(db: Db, driverId: string): Set<string> {
  const mine = eq(drafts.driverId, driverId);
  const rows = db.select({ id: drafts.shipmentId }).from(drafts).where(mine).all();
  return new Set(rows.map(({ id }) => id));
}

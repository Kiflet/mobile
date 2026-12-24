import { and, eq } from "drizzle-orm";

import { write } from "@/data/db";
import { loadOf } from "@/data/loads";
import { append, waitingFor } from "@/data/outbox";
import { drafts, files } from "@/data/schema";
import { missingFrom, type DeliveryForm } from "@/domain/delivery";
import type { Place } from "@/domain/outbox";

import { SYNC_SOON_MS, type Work } from "./work";

/** The owner of the files of a delivery not yet saved. */
export const draftOwner = (shipmentId: string) => `draft:${shipmentId}`;

export interface Delivery {
  shipmentId: string;
  form: DeliveryForm;
  place: Place | null;
}

/**
 * Saves a delivery: the load becomes delivered, the draft's photos and
 * signature become the delivery's, and the draft goes, all or nothing.
 * Returns its ID; a second tap gets the first one's.
 */
export function deliver(work: Work, { shipmentId, form, place }: Delivery): string {
  const clientId = write(work.db, (tx) => {
    if (!loadOf(tx, work.driverId, shipmentId)) {
      throw new Error("deliver: the load is not on this phone");
    }
    const saved = waitingFor(tx, work.driverId, shipmentId).find((i) => i.kind === "pod");
    if (saved) return saved.clientId;

    const ofDraft = and(
      eq(files.driverId, work.driverId),
      eq(files.owner, draftOwner(shipmentId)),
    );
    const kinds = tx.select({ kind: files.kind }).from(files).where(ofDraft).all();
    const missing = missingFrom(
      form,
      kinds.some((file) => file.kind === "signature"),
    );
    // The screen asks for these first.
    if (missing.length) throw new Error(`deliver: missing ${missing.join(", ")}`);

    const id = work.newId();
    append(tx, {
      kind: "pod",
      payload: {
        recipientName: form.recipientName.trim(),
        recipientPhone: form.recipientPhone.trim(),
        notes: form.notes.trim(),
        locationReason: form.locationReason,
        place,
      },
      clientId: id,
      driverId: work.driverId,
      shipmentId,
      now: work.now(),
    });
    tx.update(files).set({ owner: id }).where(ofDraft).run();
    tx.delete(drafts)
      .where(and(eq(drafts.driverId, work.driverId), eq(drafts.shipmentId, shipmentId)))
      .run();
    return id;
  });
  work.requestSync(SYNC_SOON_MS);
  return clientId;
}

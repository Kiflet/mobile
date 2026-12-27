import { write } from "@/data/db";
import { draftIs, filesOfDraft } from "@/data/drafts";
import { loadOf } from "@/data/loads";
import { append, waitingFor } from "@/data/outbox";
import { drafts, files } from "@/data/schema";
import { problemsOf, type DeliveryForm } from "@/domain/delivery";
import type { Place } from "@/domain/outbox";

import { SYNC_SOON_MS, type Work } from "./work";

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

    const ofDraft = filesOfDraft(work.driverId, shipmentId);
    const kinds = tx.select({ kind: files.kind }).from(files).where(ofDraft).all();
    const signed = kinds.some((file) => file.kind === "signature");
    // The screen asks for all of it first; only it knows whether it is far, and
    // gives no reason when it isn't.
    const problems = problemsOf(form, { signed, far: form.locationReason !== "" });
    if (problems.length) throw new Error(`deliver: without ${problems.join(", ")}`);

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
    tx.delete(drafts).where(draftIs(work.driverId, shipmentId)).run();
    return id;
  });
  work.requestSync(SYNC_SOON_MS);
  return clientId;
}

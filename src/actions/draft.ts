import { and, eq } from "drizzle-orm";

import { write, type Db } from "@/data/db";
import { draftIs, draftOwner, filesOfDraft } from "@/data/drafts";
import { drafts, files } from "@/data/schema";
import { emptyForm, type Draft } from "@/domain/delivery";
import type { Place } from "@/domain/outbox";

import type { Work } from "./work";

// A delivery being recorded, kept as it is filled in: a phone short of memory
// may close Kiflet at any moment (docs/architecture.md, section 7). What each
// returns are the files the caller deletes, once the database has let go of them.

/** A file on the phone, as the upload tells the server of it. */
export interface KeptFile {
  uri: string;
  bytes: number;
  md5: string;
}

export interface NewFile extends KeptFile {
  kind: "photo" | "signature";
  takenAt: Date;
  place: Place | null;
}

/** Keeps what changed in the form. The first change begins the draft. */
export function saveDraft(work: Work, shipmentId: string, change: Partial<Draft>): void {
  write(work.db, (tx) => keep(tx, work, shipmentId, change));
}

function keep(tx: Db, work: Work, shipmentId: string, change: Partial<Draft>) {
  const { driverId } = work;
  const before = tx
    .select({ form: drafts.form })
    .from(drafts)
    .where(draftIs(driverId, shipmentId))
    .get();
  const now = {
    form: { ...emptyForm, ...before?.form, ...change },
    updatedAt: work.now(),
  };
  tx.insert(drafts)
    .values({ driverId, shipmentId, ...now })
    .onConflictDoUpdate({ target: [drafts.driverId, drafts.shipmentId], set: now })
    .run();
}

/** Adds a photo, or the signature in place of the one before. */
export function addToDraft(work: Work, shipmentId: string, file: NewFile): string[] {
  const { driverId } = work;
  const { place, ...row } = file;
  return write(work.db, (tx) => {
    const isSignature = file.kind === "signature";
    const gone = isSignature
      ? tx
          .delete(files)
          .where(and(filesOfDraft(driverId, shipmentId), eq(files.kind, file.kind)))
          .returning({ uri: files.uri })
          .all()
      : [];
    keep(tx, work, shipmentId, isSignature ? { strokes: [] } : {});
    tx.insert(files)
      .values({
        ...row,
        id: work.newId(),
        driverId,
        owner: draftOwner(shipmentId),
        lat: place?.lat,
        lng: place?.lng,
      })
      .run();
    return gone.map(({ uri }) => uri);
  });
}

export function removePhoto(work: Work, shipmentId: string, id: string): string[] {
  const gone = work.db
    .delete(files)
    .where(and(filesOfDraft(work.driverId, shipmentId), eq(files.id, id)))
    .returning({ uri: files.uri })
    .all();
  return gone.map(({ uri }) => uri);
}

/** Throws the draft away, with its photos and signature. */
export function dropDraft(work: Work, shipmentId: string): string[] {
  return write(work.db, (tx) => {
    const gone = tx
      .delete(files)
      .where(filesOfDraft(work.driverId, shipmentId))
      .returning({ uri: files.uri })
      .all();
    tx.delete(drafts).where(draftIs(work.driverId, shipmentId)).run();
    return gone.map(({ uri }) => uri);
  });
}

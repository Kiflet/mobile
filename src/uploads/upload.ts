import { and, asc, eq, inArray, ne } from "drizzle-orm";

import type { Api } from "@/api/client";
import type { Db } from "@/data/db";
import { files, outbox } from "@/data/schema";

export interface UploadWork {
  db: Db;
  api: Pick<Api, "prepareUploads" | "upload">;
  /** A file's bytes, from the phone's storage. */
  readFile(uri: string): Promise<Uint8Array<ArrayBuffer>>;
}

/** The saved deliveries whose files the server doesn't have yet, oldest first. */
export function deliveriesToUpload(db: Db, driverId: string): string[] {
  const local = db
    .select({ owner: files.owner })
    .from(files)
    .where(and(eq(files.driverId, driverId), ne(files.state, "uploaded")));
  return db
    .select({ id: outbox.clientId })
    .from(outbox)
    .where(and(eq(outbox.driverId, driverId), inArray(outbox.clientId, local)))
    .orderBy(asc(outbox.seq))
    .all()
    .map(({ id }) => id);
}

/**
 * Uploads a delivery's files (docs/architecture.md, section 7): the server
 * gives each a storage key and an address, bound to its size and MD5, and the
 * file goes there. What was uploaded stays so when a later file fails, and
 * asking again for the same file gives the same key.
 */
export async function uploadDelivery(
  { db, api, readFile }: UploadWork,
  token: string,
  delivery: string,
): Promise<void> {
  const waiting = db
    .select()
    .from(files)
    .where(and(eq(files.owner, delivery), ne(files.state, "uploaded")))
    .orderBy(asc(files.takenAt))
    .all();
  const { uploads } = await api.prepareUploads(
    token,
    waiting.map(({ kind, bytes, md5 }) => ({ kind, size: bytes, md5 })),
  );
  for (const [i, file] of waiting.entries()) {
    const ticket = uploads[i];
    if (!ticket) throw new Error("upload: a file got no ticket");
    if (!ticket.stored) await api.upload(ticket, await readFile(file.uri));
    db.update(files)
      .set({ state: "uploaded", storageKey: ticket.key })
      .where(eq(files.id, file.id))
      .run();
  }
}

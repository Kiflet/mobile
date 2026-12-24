import type { Schema } from "@kiflet/api";
import { and, desc, eq, isNotNull, lt, lte, notInArray } from "drizzle-orm";

import { write, type Db } from "@/data/db";
import { note } from "@/data/diag";
import { SERVER_SCHEMA, newSyncState, setMeta, type SyncState } from "@/data/meta";
import {
  drafts,
  files,
  messages,
  notices,
  outbox,
  positions,
  settings,
  shipments,
} from "@/data/schema";
import { isFinished, type Config } from "@/domain/config";
import type { OutboxItem } from "@/domain/outbox";

import { serverSettings, type Batch } from "./request";

type Response = Schema<"SyncResponse">;

/** How long the phone keeps a load after it is over, as the server does. */
const FINISHED_KEPT_MS = 7 * 24 * 60 * 60 * 1000;
/** The newest messages the phone keeps. */
const MESSAGES_KEPT = 100;
/** Why a load is gone when the server only says that it is. */
const UNSAID = "unknown";

export interface Applied {
  /** The office's messages new to this phone, for a notification. */
  received: Schema<"DriverMessage">[];
  /** Items refused for now: sent again on a later run. */
  later: string[];
  /** Files on the phone that nothing needs any more. */
  spent: string[];
}

export interface ApplyOptions {
  driverId: string;
  batch: Batch;
  config: Config;
  /** When the answer came, by the phone's clock. */
  now: Date;
  /** What the sync has learned of the connection. */
  state: Pick<SyncState, "weak" | "halvings">;
}

/** Applies an answer: all of it, or nothing (docs/architecture.md, section 5). */
export function applyResponse(db: Db, answer: Response, options: ApplyOptions): Applied {
  const { driverId, batch, now } = options;
  return write(db, (tx) => {
    const { later, spent, told } = applyResults(tx, answer, options);

    if (batch.lastPosition !== null) {
      tx.delete(positions)
        .where(
          and(eq(positions.driverId, driverId), lte(positions.seq, batch.lastPosition)),
        )
        .run();
    }

    for (const load of answer.shipments ?? []) keepLoad(tx, driverId, load);
    for (const { id, reason } of answer.removed ?? []) {
      const gone = takeAway(tx, driverId, id, reason);
      // The office's message tells of a cancellation, and a refusal of this
      // answer has said why already.
      if (gone && reason !== "cancelled" && !told.has(id)) {
        tell(tx, driverId, now, {
          id: `removed:${driverId}:${id}`,
          shipmentRef: gone.ref,
          kind: "removal",
          code: reason,
        });
      }
    }
    if (answer.full) {
      const held = new Set((answer.shipments ?? []).map((load) => load.id));
      for (const { id } of loadsOf(tx, driverId)) {
        if (!held.has(id)) takeAway(tx, driverId, id, UNSAID);
      }
    }
    tidy(tx, options, new Date(answer.server_time));

    const received = applyMessages(tx, driverId, answer.messages ?? []);
    confirmSettings(tx, driverId, batch);
    if (answer.driver) {
      setMeta(tx, `profile:${driverId}`, answer.driver);
      adoptSettings(tx, driverId, answer.driver.settings, now);
    }

    setMeta(tx, `cursor:${driverId}`, { schema: SERVER_SCHEMA, cursor: answer.cursor });
    setMeta(tx, `sync:${driverId}`, {
      ...newSyncState,
      ...options.state,
      lastSyncAt: now.getTime(),
      clockOffset: Date.parse(answer.server_time) - now.getTime(),
    });
    // The last week's, on a phone the driver is new to, are nothing new.
    return { received: batch.body.since ? received : [], later, spent };
  });
}

/**
 * What became of each item. Accepted or refused for good, it leaves the
 * outbox, and a refusal leaves a notice; refused for now, it stays.
 */
function applyResults(tx: Db, answer: Response, { driverId, now }: ApplyOptions) {
  const later: string[] = [];
  const spent: string[] = [];
  /** The loads the driver was told of. */
  const told = new Set<string>();

  for (const result of answer.results ?? []) {
    const mine = and(
      eq(outbox.clientId, result.client_id),
      eq(outbox.driverId, driverId),
    );
    const item = tx.select().from(outbox).where(mine).get() as
      (OutboxItem & { attempts: number }) | undefined;
    if (!item) continue;
    const code = result.code ?? "";
    const ofItem = and(eq(files.driverId, driverId), eq(files.owner, item.clientId));

    if (!result.ok && result.retry) {
      later.push(item.clientId);
      tx.update(outbox)
        .set({ attempts: item.attempts + 1, lastError: code })
        .where(mine)
        .run();
      // Storage doesn't have them after all.
      if (code === "files_missing") {
        tx.update(files).set({ state: "local", storageKey: null }).where(ofItem).run();
      }
      continue;
    }

    tx.delete(outbox).where(mine).run();
    if (item.kind === "pod") {
      spent.push(...tx.delete(files).where(ofItem).returning().all().map(uriOf));
    }
    if (!result.ok) {
      told.add(item.shipmentId);
      tell(tx, driverId, now, {
        id: item.clientId,
        shipmentRef: loadRef(tx, driverId, item.shipmentId),
        kind: "refusal",
        code,
        message: result.message,
      });
      note(tx, now, "refused", `${item.kind} ${item.clientId}: ${code}`);
    } else if (item.kind === "message") {
      // From here on it is one of the load's messages, as the driver's own.
      const { clientId: id, shipmentId, payload, recordedAt } = item;
      const own = { driverId, id, shipmentId, body: payload.text, at: recordedAt };
      tx.insert(messages)
        .values({ ...own, seenAt: now })
        .onConflictDoNothing()
        .run();
    }
  }
  return { later, spent, told };
}

const uriOf = (file: { uri: string }) => file.uri;

const loadIs = (driverId: string, id: string) =>
  and(eq(shipments.driverId, driverId), eq(shipments.id, id));

const loadsOf = (tx: Db, driverId: string) =>
  tx.select().from(shipments).where(eq(shipments.driverId, driverId)).all();

const loadRef = (tx: Db, driverId: string, id: string) =>
  tx.select().from(shipments).where(loadIs(driverId, id)).get()?.ref ?? null;

function tell(
  tx: Db,
  driverId: string,
  at: Date,
  notice: Omit<typeof notices.$inferInsert, "driverId" | "at">,
) {
  const { id, ...rest } = notice;
  tx.insert(notices)
    .values({ id, driverId, at, ...rest })
    .onConflictDoUpdate({ target: notices.id, set: { at, ...rest } })
    .run();
}

const date = (time: string | null | undefined) => (time ? new Date(time) : null);

function keepLoad(tx: Db, driverId: string, load: Schema<"DriverShipment">) {
  const row = {
    trackingNumber: load.tracking_number,
    ref: load.ref,
    status: load.status,
    statusReason: load.status_reason || null,
    priority: load.priority,
    eta: date(load.eta),
    deliveredAt: date(load.delivered_at),
    updatedAt: new Date(load.updated_at),
    json: load,
    removedReason: null,
  };
  tx.insert(shipments)
    .values({ driverId, id: load.id, ...row })
    .onConflictDoUpdate({ target: [shipments.driverId, shipments.id], set: row })
    .run();
}

/** Whether something of the driver's on a load would be lost with it. */
function isNeeded(tx: Db, driverId: string, id: string): boolean {
  const waiting = tx
    .select({ seq: outbox.seq })
    .from(outbox)
    .where(and(eq(outbox.driverId, driverId), eq(outbox.shipmentId, id)))
    .get();
  if (waiting) return true;
  const draft = tx
    .select({ at: drafts.updatedAt })
    .from(drafts)
    .where(and(eq(drafts.driverId, driverId), eq(drafts.shipmentId, id)))
    .get();
  return draft !== undefined;
}

/**
 * A load the driver no longer has goes, with its messages. One with a delivery
 * draft or something not yet sent stays, marked, until that is settled.
 * Returns the load, if it was on the phone and not already marked.
 */
function takeAway(tx: Db, driverId: string, id: string, reason: string) {
  const load = tx.select().from(shipments).where(loadIs(driverId, id)).get();
  if (!load) return null;
  if (isNeeded(tx, driverId, id)) {
    tx.update(shipments).set({ removedReason: reason }).where(loadIs(driverId, id)).run();
    return load.removedReason ? null : load;
  }
  tx.delete(shipments).where(loadIs(driverId, id)).run();
  tx.delete(messages)
    .where(and(eq(messages.driverId, driverId), eq(messages.shipmentId, id)))
    .run();
  return load.removedReason ? null : load;
}

/**
 * Lets go of what was only waiting: loads taken away whose last item has been
 * answered, and those over for a week. The server doesn't name either again.
 */
function tidy(tx: Db, { driverId, config }: ApplyOptions, serverTime: Date) {
  const mine = eq(shipments.driverId, driverId);
  const taken = tx
    .select()
    .from(shipments)
    .where(and(mine, isNotNull(shipments.removedReason)))
    .all();
  const weekAgo = new Date(serverTime.getTime() - FINISHED_KEPT_MS);
  const old = tx
    .select()
    .from(shipments)
    .where(and(mine, lt(shipments.updatedAt, weekAgo)))
    .all()
    .filter((load) => isFinished(config, load.status));
  for (const { id } of [...taken, ...old]) {
    if (isNeeded(tx, driverId, id)) continue;
    tx.delete(shipments).where(loadIs(driverId, id)).run();
  }
}

/** Keeps the office's new messages, and returns those the phone hadn't. */
function applyMessages(tx: Db, driverId: string, sent: Schema<"DriverMessage">[]) {
  const received = sent.filter((m) => {
    const row = {
      driverId,
      id: m.id,
      shipmentId: m.shipment_id || null,
      trackingNumber: m.tracking_number || null,
      kind: m.kind ?? null,
      from: m.from,
      body: m.text,
      note: m.note ?? null,
      at: new Date(m.at),
    };
    return tx.insert(messages).values(row).onConflictDoNothing().returning().all().length;
  });
  const mine = eq(messages.driverId, driverId);
  const newest = tx
    .select({ id: messages.id })
    .from(messages)
    .where(mine)
    .orderBy(desc(messages.at))
    .limit(MESSAGES_KEPT);
  tx.delete(messages)
    .where(and(mine, notInArray(messages.id, newest)))
    .run();
  return received;
}

/** The server has the settings sent, unless the driver changed them again. */
function confirmSettings(tx: Db, driverId: string, batch: Batch) {
  for (const { key, value } of batch.settings) {
    tx.update(settings)
      .set({ confirmed: true })
      .where(
        and(
          eq(settings.driverId, driverId),
          eq(settings.key, key),
          eq(settings.value, value),
        ),
      )
      .run();
  }
}

/** The server's value for each setting the driver hasn't changed here since. */
function adoptSettings(
  tx: Db,
  driverId: string,
  theirs: Schema<"DriverSettings">,
  changedAt: Date,
) {
  for (const [key, name] of Object.entries(serverSettings)) {
    const value = theirs[name];
    if (value === "") continue; // no language chosen yet, on any phone
    tx.insert(settings)
      .values({ driverId, key, value, changedAt, confirmed: true })
      .onConflictDoUpdate({
        target: [settings.driverId, settings.key],
        set: { value, changedAt },
        setWhere: eq(settings.confirmed, true),
      })
      .run();
  }
}

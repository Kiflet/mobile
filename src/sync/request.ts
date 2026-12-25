import type { Schema } from "@kiflet/api";
import { and, asc, count, eq, inArray } from "drizzle-orm";

import type { Db } from "@/data/db";
import { cursorOf, type SyncState } from "@/data/meta";
import { waitingCount } from "@/data/outbox";
import { files, outbox, positions, settings } from "@/data/schema";
import { settingsOf, type Settings } from "@/data/settings";
import type { Config } from "@/domain/config";
import { undoOver, type OutboxItem, type Place } from "@/domain/outbox";

/** What the phone says of itself with each sync. */
export interface Device {
  /** Its charge, from 0 to 1, when known. */
  battery: number | null;
  charging: boolean;
  /** What Kiflet keeps on it. */
  storageKb: number | null;
}

// The server takes 200 moves, 20 deliveries, 100 messages and 5,000 positions
// in a request, and leaves the rest unanswered. Positions are held well under
// that so that a round trip stays short, more so on a weak signal.
const LIMITS = { status: 200, pod: 20, message: 100 } as const;
const POSITIONS = 2000;
const POSITIONS_WEAK = 500;

/** The server's name for each setting it keeps. Sharing goes as `tracking_paused`. */
export const serverSettings = {
  language: "language",
  batterySaver: "battery_saver",
  vibrate: "vibrate",
} as const satisfies Partial<
  Record<keyof Settings, keyof NonNullable<Schema<"SettingsChange">>>
>;

/** A request, and what of the phone's is in it, to be let go of once answered. */
export interface Batch {
  body: Schema<"SyncRequest">;
  /** The last position in it; the ones before it are in it too. */
  lastPosition: number | null;
  settings: { key: string; value: string | boolean }[];
}

export interface BatchOptions {
  driverId: string;
  deviceId: string;
  appVersion: string;
  device: Device;
  config: Config;
  state: SyncState;
  now: Date;
  /** Items the server asked to have again later: not in this run. */
  notNow: ReadonlySet<string>;
}

/**
 * The driver's items that may go now, in the order they were recorded. One
 * that can't go yet (its Undo isn't over, its photos aren't uploaded, there is
 * no more room) holds back the later ones of the same load, and only those.
 */
export function ready(
  db: Db,
  options: Pick<BatchOptions, "driverId" | "now" | "notNow" | "state">,
): OutboxItem[] {
  const { driverId, now, notNow, state } = options;
  const rows = db
    .select()
    .from(outbox)
    .where(eq(outbox.driverId, driverId))
    .orderBy(asc(outbox.seq))
    .all() as (OutboxItem & { seq: number })[];
  const uploading = new Set(
    db
      .selectDistinct({ owner: files.owner })
      .from(files)
      .where(
        and(eq(files.driverId, driverId), inArray(files.state, ["local", "uploading"])),
      )
      .all()
      .map((file) => file.owner),
  );
  const room = {
    status: fewer(LIMITS.status, state),
    pod: fewer(LIMITS.pod, state),
    message: fewer(LIMITS.message, state),
  };
  const held = new Set<string>();
  return rows.filter((item) => {
    if (held.has(item.shipmentId)) return false;
    const goes =
      room[item.kind] > 0 &&
      undoOver(item.sendAfter, now) &&
      !uploading.has(item.clientId) &&
      !notNow.has(item.clientId);
    if (goes) room[item.kind]--;
    else held.add(item.shipmentId);
    return goes;
  });
}

const fewer = (limit: number, { halvings }: SyncState) =>
  Math.max(1, Math.floor(limit / 2 ** halvings));

/** Whether a sync sent now would carry something of the driver's. */
export function hasMore(db: Db, options: BatchOptions): boolean {
  return ready(db, options).length > 0 || waitingPositions(db, options.driverId) > 0;
}

/** How long until a move's Undo is over and it may go; null with none waiting. */
export function nextUndo(db: Db, driverId: string, now: Date): number | null {
  const waiting = db
    .select({ sendAfter: outbox.sendAfter })
    .from(outbox)
    .where(eq(outbox.driverId, driverId))
    .all()
    .filter(({ sendAfter }) => !undoOver(sendAfter, now))
    .map(({ sendAfter }) => Number(sendAfter) - now.getTime());
  return waiting.length > 0 ? Math.min(...waiting) : null;
}

export function waitingPositions(db: Db, driverId: string): number {
  const mine = eq(positions.driverId, driverId);
  return db.select({ n: count() }).from(positions).where(mine).get()?.n ?? 0;
}

/** Everything that may go now, with what the phone says of itself. */
export function buildRequest(db: Db, options: BatchOptions): Batch {
  const { driverId, device, config, state, now } = options;
  const items = ready(db, options);
  const chosen = settingsOf(db, driverId);

  const trip = db
    .select()
    .from(positions)
    .where(eq(positions.driverId, driverId))
    .orderBy(asc(positions.seq))
    .limit(fewer(state.weak ? POSITIONS_WEAK : POSITIONS, state))
    .all();

  const changed = db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(and(eq(settings.driverId, driverId), eq(settings.confirmed, false)))
    .all();
  const change = Object.fromEntries(
    changed
      .filter(({ key }) => key in serverSettings)
      .map(({ key, value }) => [
        serverSettings[key as keyof typeof serverSettings],
        value,
      ]),
  );

  const { saving_below_battery: low } = config.gps;
  const batteryLow = device.battery !== null && device.battery < low && !device.charging;

  return {
    body: {
      device_id: options.deviceId,
      app_version: options.appVersion,
      device_time: now.toISOString(),
      battery: device.battery === null ? null : Math.round(device.battery * 100),
      pending: waitingCount(db, driverId),
      storage_kb: device.storageKb,
      tracking_paused: !chosen.shareLocation,
      power_saving: chosen.batterySaver || batteryLow,
      ...(Object.keys(change).length > 0 && { settings: change }),
      since: cursorOf(db, driverId),
      statuses: items.flatMap((item) => (item.kind === "status" ? [status(item)] : [])),
      pods: items.flatMap((item) => (item.kind === "pod" ? [delivery(db, item)] : [])),
      messages: items.flatMap((item) => (item.kind === "message" ? [message(item)] : [])),
      locations: trip.map((p) => ({
        client_id: p.clientId,
        ...(p.shipmentId !== null && { shipment_id: p.shipmentId }),
        lat: p.lat,
        lng: p.lng,
        accuracy: p.accuracyM,
        speed: p.speedKph,
        heading: p.heading,
        battery: p.battery,
        recorded_at: p.recordedAt.toISOString(),
      })),
    },
    lastPosition: trip.at(-1)?.seq ?? null,
    settings: changed,
  };
}

type Of<Kind extends OutboxItem["kind"]> = Extract<OutboxItem, { kind: Kind }>;

const common = (item: OutboxItem) => ({
  client_id: item.clientId,
  shipment_id: item.shipmentId,
  recorded_at: item.recordedAt.toISOString(),
});
const at = (place: Place | null) => ({
  lat: place?.lat ?? null,
  lng: place?.lng ?? null,
});

function status(item: Of<"status">): Schema<"SyncStatus"> {
  const { to, reason, note, place } = item.payload;
  return { ...common(item), status: to, reason, note, ...at(place) };
}

function message(item: Of<"message">): Schema<"SyncMessage"> {
  return { ...common(item), text: item.payload.text };
}

/** A delivery names its files by the keys they were uploaded under. */
function delivery(db: Db, item: Of<"pod">): Schema<"SyncPOD"> {
  const { recipientName, recipientPhone, notes, locationReason, place } = item.payload;
  const uploaded = db
    .select()
    .from(files)
    .where(eq(files.owner, item.clientId))
    .orderBy(asc(files.takenAt))
    .all()
    .map((file) => ({
      kind: file.kind,
      sent: {
        key: file.storageKey ?? "",
        taken_at: file.takenAt.toISOString(),
        ...(file.lat !== null && file.lng !== null && { lat: file.lat, lng: file.lng }),
      } satisfies Schema<"SyncPODFile">,
    }));
  const signature = uploaded.find((file) => file.kind === "signature")?.sent;
  return {
    ...common(item),
    recipient_name: recipientName,
    recipient_phone: recipientPhone,
    notes,
    location_reason: locationReason,
    ...at(place),
    ...(signature && { signature_file: signature }),
    photo_files: uploaded.filter((file) => file.kind === "photo").map(({ sent }) => sent),
  };
}

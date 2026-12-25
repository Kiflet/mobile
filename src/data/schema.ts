// The database on the phone (docs/architecture.md, section 4). After a change
// here, `npm run db:migration -- <name>` writes the migration.
//
// Migrations only add: an update can be rolled back to a version older than a
// migration that has already run, and that version must still open the
// database. A test refuses anything else.
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

import type { DeliveryForm } from "@/domain/delivery";
import type { OutboxPayload } from "@/domain/outbox";

const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const flag = (name: string) => integer(name, { mode: "boolean" });

/**
 * The loads, as the server last sent them. The columns are what the app
 * filters, sorts and changes; the rest is read from `json`, the server's whole
 * object, so a new field of the server's needs no migration.
 *
 * Two drivers sharing a phone can both hold a load that went from one to the
 * other, so a load is keyed by its driver too.
 */
export const shipments = sqliteTable(
  "shipments",
  {
    driverId: text("driver_id").notNull(),
    id: text("id").notNull(),
    trackingNumber: text("tracking_number").notNull(),
    ref: text("ref").notNull(),
    status: text("status").notNull(),
    statusReason: text("status_reason"),
    priority: text("priority").notNull(),
    eta: time("eta"),
    deliveredAt: time("delivered_at"),
    updatedAt: time("updated_at").notNull(),
    json: text("json", { mode: "json" }).$type<unknown>().notNull(),
    /**
     * Why the office took the load off the driver, on one the phone still
     * keeps: it has a delivery draft or something not yet sent. Null on every
     * other load.
     */
    removedReason: text("removed_reason"),
  },
  (t) => [primaryKey({ columns: [t.driverId, t.id] })],
);

/** What the driver did and the server hasn't answered for yet, in order. */
export const outbox = sqliteTable(
  "outbox",
  {
    // Never reused, so the order holds after rows are deleted.
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    clientId: text("client_id").notNull().unique(),
    driverId: text("driver_id").notNull(),
    kind: text("kind", { enum: ["status", "pod", "message"] }).notNull(),
    shipmentId: text("shipment_id").notNull(),
    payload: text("payload", { mode: "json" }).$type<OutboxPayload>().notNull(),
    recordedAt: time("recorded_at").notNull(),
    /** When a move's Undo is over; null for what can't be undone. */
    sendAfter: time("send_after"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    /** What the driver did when offered to send the move by SMS. */
    sms: text("sms", { enum: ["opened", "declined"] }),
  },
  (t) => [index("outbox_load").on(t.driverId, t.shipmentId, t.seq)],
);

/** The trip, until the server has it. */
export const positions = sqliteTable("positions", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  clientId: text("client_id").notNull(),
  driverId: text("driver_id").notNull(),
  shipmentId: text("shipment_id"),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  accuracyM: real("accuracy_m"),
  speedKph: real("speed_kph"),
  heading: real("heading"),
  battery: integer("battery"),
  mocked: flag("mocked").notNull().default(false),
  recordedAt: time("recorded_at").notNull(),
});

/** The photos and signatures of deliveries; the files are beside the database. */
export const files = sqliteTable(
  "files",
  {
    id: text("id").primaryKey(),
    driverId: text("driver_id").notNull(),
    /** The draft it belongs to (draftOwner), then the delivery's client_id. */
    owner: text("owner").notNull(),
    kind: text("kind", { enum: ["photo", "signature"] }).notNull(),
    uri: text("uri").notNull(),
    bytes: integer("bytes").notNull(),
    md5: text("md5").notNull(),
    takenAt: time("taken_at").notNull(),
    lat: real("lat"),
    lng: real("lng"),
    storageKey: text("storage_key"),
    state: text("state", { enum: ["local", "uploading", "uploaded"] })
      .notNull()
      .default("local"),
  },
  (t) => [index("files_owner").on(t.driverId, t.owner)],
);

/** Deliveries being recorded. */
export const drafts = sqliteTable(
  "drafts",
  {
    driverId: text("driver_id").notNull(),
    shipmentId: text("shipment_id").notNull(),
    form: text("form", { mode: "json" }).$type<DeliveryForm>().notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.driverId, t.shipmentId] })],
);

/** From the office, and the driver's own once the server has them. */
export const messages = sqliteTable(
  "messages",
  {
    driverId: text("driver_id").notNull(),
    id: text("id").notNull(),
    shipmentId: text("shipment_id"),
    /** The load may have left the phone before its message does. */
    trackingNumber: text("tracking_number"),
    kind: text("kind"),
    /** Who in the office wrote it; null for the driver's own. */
    from: text("from"),
    body: text("body").notNull(),
    note: text("note"),
    at: time("at").notNull(),
    seenAt: time("seen_at"),
  },
  (t) => [primaryKey({ columns: [t.driverId, t.id] })],
);

/** What the driver must be told, shown until they dismiss it. */
export const notices = sqliteTable("notices", {
  /** The refused item's client_id, or `removed:` and the load. */
  id: text("id").primaryKey(),
  driverId: text("driver_id").notNull(),
  shipmentRef: text("shipment_ref"),
  /** Its words are the config's labels of this kind and code. */
  kind: text("kind", { enum: ["refusal", "removal"] }),
  code: text("code").notNull(),
  /** The server's own words, for a code the app doesn't know. */
  message: text("message"),
  at: time("at").notNull(),
});

/** What each driver chose; one not confirmed goes with the next sync. */
export const settings = sqliteTable(
  "settings",
  {
    driverId: text("driver_id").notNull(),
    key: text("key").notNull(),
    value: text("value", { mode: "json" }).$type<string | boolean>().notNull(),
    changedAt: time("changed_at").notNull(),
    confirmed: flag("confirmed").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.driverId, t.key] })],
);

/** Single values: the cursors, the config, the device's ID, the sync's lease. */
export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** The last things that happened, for support. Never a customer's details. */
export const diagLog = sqliteTable("diag_log", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  at: time("at").notNull(),
  kind: text("kind").notNull(),
  detail: text("detail"),
});

/** The data the app used, by day. */
export const usage = sqliteTable("usage", {
  day: text("day").primaryKey(),
  bytesUp: integer("bytes_up").notNull().default(0),
  bytesDown: integer("bytes_down").notNull().default(0),
});

import { asc, sql } from "drizzle-orm";

import { deliver } from "@/actions/deliver";
import { move } from "@/actions/move";
import { draftOwner } from "@/data/drafts";
import { loadOf } from "@/data/loads";
import { syncStateOf } from "@/data/meta";
import { waitingCount } from "@/data/outbox";
import { drafts, files, notices } from "@/data/schema";
import { signIn } from "@/session/session";
import { runSync, type Why } from "@/sync/engine";

import { Phone } from "./phone";
import { aLoad, aProfile } from "./server";

export const MINUTE = 60_000;

export const form = {
  recipientName: "Almaz",
  recipientPhone: "",
  notes: "",
  locationReason: "",
};

/** A driver at work: a phone they are signed in on, and what they do with it. */
export class Driver extends Phone {
  static async signedIn(...how: ConstructorParameters<typeof Phone>) {
    const phone = new Driver(...how);
    await signIn(phone, "0912345601", "2580");
    return phone;
  }

  sync(why: Why = "asked") {
    return runSync(this, why);
  }

  /** The first sync, bringing these loads. */
  async receive(...loads: Parameters<typeof aLoad>[0][]) {
    this.server.next({ shipments: loads.map(aLoad), driver: aProfile() });
    await this.sync();
  }

  /** Starts the trip, with the Undo over. */
  depart(shipmentId = "load-1") {
    const id = move(this, { shipmentId, to: "in_transit", place: null })!;
    this.wait(5000);
    return id;
  }

  /** Begins to record a delivery: who, a photo and a signature. */
  startDraft(shipmentId = "load-1") {
    const { driverId, clock } = this;
    this.db.insert(drafts).values({ driverId, shipmentId, form, updatedAt: clock }).run();
    for (const kind of ["photo", "signature"] as const) {
      const id = `${kind}-${shipmentId}`;
      const file = { uri: `file:///${id}`, bytes: 10, md5: id, takenAt: clock };
      const owner = draftOwner(shipmentId);
      this.db
        .insert(files)
        .values({ id, driverId, owner, kind, ...file, lat: 7.05, lng: 38.47 })
        .run();
    }
  }

  deliver(shipmentId = "load-1") {
    this.startDraft(shipmentId);
    return deliver(this, { shipmentId, form, place: { lat: 7.05, lng: 38.47 } });
  }

  /** Records a position a minute. */
  drive(minutes: number, driverId = this.driverId, shipmentId = "load-1") {
    const from = this.now().getTime();
    this.db.run(sql`
      WITH RECURSIVE minute(value) AS
        (SELECT 0 UNION ALL SELECT value + 1 FROM minute WHERE value < ${minutes - 1})
      INSERT INTO positions
        (client_id, driver_id, shipment_id, lat, lng, speed_kph, recorded_at)
      SELECT ${driverId} || '-p' || value, ${driverId}, ${shipmentId},
        8 + value / 1e5, 39, 60, ${from} + value * ${MINUTE}
      FROM minute`);
  }

  load(id = "load-1") {
    return loadOf(this.db, this.driverId, id);
  }

  /** How many things wait to be sent. */
  get waiting() {
    return waitingCount(this.db, this.driverId);
  }

  get state() {
    return syncStateOf(this.db, this.driverId);
  }

  /** The notices the driver sees. */
  get told() {
    return this.db.select().from(notices).orderBy(asc(notices.code)).all();
  }

  get lastSent() {
    return this.server.sent().at(-1)!;
  }
}

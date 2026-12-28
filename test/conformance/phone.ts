import { createHash, randomUUID } from "node:crypto";

import type { Schema } from "@kiflet/api";

import { deliver } from "@/actions/deliver";
import { draftOwner } from "@/data/drafts";
import { move } from "@/actions/move";
import { setMeta } from "@/data/meta";
import { drafts, files, outbox } from "@/data/schema";
import { signIn, type Token } from "@/session/session";

import { Driver, form } from "../driver";
import { url } from "./office";

// The smallest of each that is one.
const photo = Buffer.from(
  "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=",
  "base64",
);
const signature = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const sessions = new Map<number, Token>();

/** A phone whose server is the real one, over the real network. */
export class RealPhone extends Driver {
  /** How far its clock is off, in milliseconds. */
  skew = 0;
  /** The next answer is lost on the way back. */
  loseNext = false;
  /** How many positions the server has said it stored. */
  stored = 0;
  private readonly storage = new Map<string, Buffer>();

  constructor() {
    super(":memory:", {
      baseUrl: `${url}/api/v1`,
      fetch: async (input, init) => {
        const answer = await fetch(input, init);
        if (this.loseNext) {
          this.loseNext = false;
          await answer.arrayBuffer();
          throw new TypeError("Network request failed");
        }
        if (answer.ok && answer.url.endsWith("/driver/sync")) {
          const said = (await answer.clone().json()) as Schema<"SyncResponse">;
          this.stored += said.locations_stored;
        }
        return answer;
      },
    });
    this.now = () => new Date(Date.now() + this.skew);
    this.newId = () => randomUUID();
    this.readFile = async (uri) => new Uint8Array(this.storage.get(uri)!);
  }

  /** One of the demo company's drivers, 1 to 5, signing in on a new phone. */
  static async signsIn(n: number): Promise<RealPhone> {
    const phone = new RealPhone();
    phone.driverId = await signIn(phone, `091234560${n}`, "2580");
    sessions.set(n, phone.tokens.kept!);
    await phone.sync();
    return phone;
  }

  /**
   * The same, with the session the driver has already if they have one: the
   * server takes 30 sign-ins a minute, and each ends the driver's last.
   */
  static async of(n: number): Promise<RealPhone> {
    const session = sessions.get(n);
    if (!session) return RealPhone.signsIn(n);
    const phone = new RealPhone();
    phone.driverId = session.driverId;
    phone.tokens.kept = session;
    setMeta(phone.db, "driver", session.driverId);
    await phone.sync();
    return phone;
  }

  override wait(ms: number) {
    this.skew += ms;
  }

  /** The moves' Undo is over, without the 5 seconds. */
  undoOver() {
    this.db.update(outbox).set({ sendAfter: null }).run();
  }

  override depart(shipmentId: string) {
    const id = move(this, { shipmentId, to: "in_transit", place: null })!;
    this.undoOver();
    return id;
  }

  override startDraft(shipmentId: string) {
    const { driverId } = this;
    const now = this.now();
    this.db.insert(drafts).values({ driverId, shipmentId, form, updatedAt: now }).run();
    for (const [kind, bytes] of Object.entries({ photo, signature })) {
      const id = randomUUID();
      this.storage.set(id, bytes);
      this.db
        .insert(files)
        .values({
          id,
          driverId,
          owner: draftOwner(shipmentId),
          kind: kind as "photo" | "signature",
          uri: id,
          bytes: bytes.length,
          md5: createHash("md5").update(bytes).digest("hex"),
          takenAt: now,
        })
        .run();
    }
  }

  override deliver(shipmentId: string) {
    this.startDraft(shipmentId);
    return deliver(this, { shipmentId, form, place: { lat: 7.05, lng: 38.47 } });
  }
}

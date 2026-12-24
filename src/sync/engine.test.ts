import { sql } from "drizzle-orm";

import { changeSetting } from "@/actions/settings";
import { sendMessage } from "@/actions/message";
import { move, undo } from "@/actions/move";
import { SERVER_SCHEMA, getMeta, setMeta } from "@/data/meta";
import { files, messages } from "@/data/schema";
import { settingsOf } from "@/data/settings";

import { Driver, MINUTE } from "../../test/driver";
import { aLoad, aMessage, aProfile } from "../../test/server";

let phone: Driver;
beforeEach(async () => {
  phone = await Driver.signedIn();
});

describe("what a sync brings", () => {
  test("the loads, the messages, the driver and the cursor for next time", async () => {
    phone.server.next({
      shipments: [aLoad()],
      messages: [aMessage()],
      driver: aProfile({
        settings: { language: "am", battery_saver: true, vibrate: false },
      }),
    });
    expect(await phone.sync()).toBe(5 * MINUTE); // saving battery
    expect(phone.load()).toMatchObject({
      ref: "7K3M",
      status: "assigned",
      pending: false,
    });
    expect(phone.load()?.eta).toEqual(new Date("2026-11-20T15:00:00Z"));
    expect(phone.db.select().from(messages).all()).toMatchObject([
      { id: "message-1", from: "Dispatch", trackingNumber: "ET-20261119-7K3M" },
    ]);
    expect(getMeta(phone.db, "profile:driver-1")?.office_phone).toBe("0116000000");
    expect(settingsOf(phone.db, "driver-1")).toMatchObject({
      language: "am",
      batterySaver: true,
      vibrate: false,
    });
    expect(phone.state).toMatchObject({
      trouble: null,
      lastSyncAt: phone.clock.getTime(),
    });

    await phone.sync();
    expect(phone.server.sent().map((request) => request.since)).toEqual(["", "cursor-1"]);
  });

  test("new messages are told once, and last week's not at all on a new phone", async () => {
    phone.server.next({ messages: [aMessage({ id: "old" })] });
    await phone.sync();
    expect(phone.heard).toEqual([]);
    phone.server.next({ messages: [aMessage({ id: "old" }), aMessage({ id: "new" })] });
    await phone.sync();
    expect(phone.heard.map(({ id }) => id)).toEqual(["new"]);
  });

  test("the config, whenever the server names another", async () => {
    await phone.sync();
    await phone.sync();
    expect(phone.server.sent("/driver/config")).toHaveLength(1);
    phone.server.config.sync_interval_s = 90;
    phone.server.etag = '"config-2"';
    expect(await phone.sync()).toBe(90_000);
    expect(phone.server.sent("/driver/config")).toHaveLength(2);
  });

  test("a config that can't be fetched doesn't fail the sync", async () => {
    phone.server.refuse("/driver/config", 500, "internal");
    phone.server.next({ shipments: [aLoad()] });
    expect(await phone.sync()).toBe(MINUTE);
    expect(phone.load()).toBeDefined();
    await phone.sync();
    expect(getMeta(phone.db, "config")?.etag).toBe('"config-1"');
  });

  test("more, at once, when there is more", async () => {
    phone.server.next({ shipments: [aLoad()], more: true });
    phone.server.next({ shipments: [aLoad({ id: "load-2", ref: "4FJ8" })] });
    await phone.sync();
    expect(phone.server.sent().map((request) => request.since)).toEqual(["", "cursor-1"]);
    expect(phone.load("load-2")).toMatchObject({ ref: "4FJ8" });
  });

  test("a server that always has more doesn't keep the phone at it for ever", async () => {
    for (let i = 0; i < 60; i++) phone.server.next({ more: true });
    await phone.sync();
    expect(phone.server.sent()).toHaveLength(50);
  });

  test("everything again, once a release reads fields the stored loads lack", async () => {
    await phone.sync();
    setMeta(phone.db, "cursor:driver-1", { schema: SERVER_SCHEMA - 1, cursor: "old" });
    await phone.sync();
    expect(phone.lastSent.since).toBe("");
  });
});

describe("what the driver did", () => {
  test("goes with its ID, and leaves the outbox once accepted", async () => {
    await phone.receive({});
    const id = phone.depart();
    sendMessage(phone, "load-1", "On my way");
    expect(phone.load()).toMatchObject({ status: "in_transit", pending: true });
    phone.server.next({ shipments: [aLoad({ status: "in_transit" })] });
    await phone.sync();
    expect(phone.lastSent).toMatchObject({
      pending: 2,
      statuses: [{ client_id: id, shipment_id: "load-1", status: "in_transit" }],
      messages: [{ text: "On my way" }],
    });
    expect(phone.waiting).toBe(0);
    expect(phone.load()).toMatchObject({ status: "in_transit", pending: false });
    // The driver's own message is kept, as sent.
    expect(phone.db.select().from(messages).all()).toMatchObject([
      { body: "On my way", from: null },
    ]);
  });

  test("a lost answer: the same item goes again, and is taken once", async () => {
    await phone.receive({});
    const id = phone.depart();
    phone.server.loseAnswer();
    expect(await phone.sync()).toBe(30_000);
    expect(phone.waiting).toBe(1);
    expect(phone.state).toMatchObject({ trouble: "no_answer", failures: 1 });
    await phone.sync();
    expect(phone.server.accepted.get(id)).toBe(2); // the same ID, twice
    expect(phone.waiting).toBe(0);
    expect(phone.told).toEqual([]);
  });

  test("a move waits for its Undo, and holds back what came after it", async () => {
    await phone.receive({}, { id: "load-2", ref: "4FJ8" });
    const id = move(phone, { shipmentId: "load-1", to: "in_transit", place: null })!;
    sendMessage(phone, "load-1", "On my way");
    sendMessage(phone, "load-2", "Is it ready?");
    expect(await phone.sync()).toBe(5000); // when the Undo is over
    expect(phone.lastSent.statuses).toEqual([]);
    expect(phone.lastSent.messages).toMatchObject([{ text: "Is it ready?" }]);
    expect(undo(phone, id)).toBe(true);
    await phone.sync();
    expect(phone.lastSent).toMatchObject({
      statuses: [],
      messages: [{ text: "On my way" }],
    });
  });

  test("a phone whose clock was set back sends its move all the same", async () => {
    await phone.receive({});
    move(phone, { shipmentId: "load-1", to: "in_transit", place: null });
    phone.wait(-6 * 60 * MINUTE);
    await phone.sync();
    expect(phone.lastSent.statuses).toHaveLength(1);
    expect(phone.lastSent.device_time).toBe(phone.clock.toISOString());
  });

  test.each([
    "cancelled",
    "reassigned",
    "stale",
    "held_for_review",
    "not_found",
    "invalid",
  ])("refused for good as %s: it goes, with a notice", async (code) => {
    await phone.receive({});
    const id = phone.depart();
    phone.server.refusals.set(id, { code, message: "In the server's words" });
    await phone.sync();
    expect(phone.waiting).toBe(0);
    expect(phone.load()).toMatchObject({ status: "assigned", pending: false });
    expect(phone.told).toMatchObject([
      {
        id,
        kind: "refusal",
        code,
        shipmentRef: "7K3M",
        message: "In the server's words",
      },
    ]);
  });

  test("refused for now: it stays, unseen, and goes on the next run", async () => {
    await phone.receive({});
    const id = phone.depart();
    phone.server.refusals.set(id, { retry: true, code: "server_error" });
    const before = phone.server.sent().length;
    expect(await phone.sync()).toBe(MINUTE);
    expect(phone.server.sent()).toHaveLength(before + 1); // not again and again
    expect(phone.load()).toMatchObject({ status: "in_transit", pending: true });
    expect(phone.told).toEqual([]);
    phone.server.refusals.clear();
    await phone.sync();
    expect(phone.waiting).toBe(0);
  });

  test("an item the server gave no answer for stays for the next run", async () => {
    await phone.receive({});
    phone.depart();
    phone.server.next({ results: [] });
    const before = phone.server.sent().length;
    await phone.sync();
    expect(phone.waiting).toBe(1);
    expect(phone.server.sent()).toHaveLength(before + 1);
    await phone.sync();
    expect(phone.waiting).toBe(0);
  });

  test("what is recorded while a sync is on its way goes in the same run", async () => {
    await phone.receive({});
    sendMessage(phone, "load-1", "Leaving");
    phone.server.meanwhile(() => sendMessage(phone, "load-1", "Fuel first"));
    await phone.sync();
    const sent = phone.server.sent().map(({ messages }) => messages?.map((m) => m.text));
    expect(sent).toEqual([[], ["Leaving"], ["Fuel first"]]);
    expect(phone.waiting).toBe(0);
  });

  test("more moves than a request holds go in several, in order", async () => {
    await phone.receive({});
    phone.db.run(sql`
      WITH RECURSIVE nth(value) AS
        (SELECT 0 UNION ALL SELECT value + 1 FROM nth WHERE value < 229)
      INSERT INTO outbox (client_id, driver_id, kind, shipment_id, payload, recorded_at)
      SELECT 'm' || value, 'driver-1', 'status', 'load-1',
        json_object('to', 'delayed', 'reason', 'r' || value, 'note', '', 'place', NULL),
        ${phone.clock.getTime()} + value
      FROM nth`);
    await phone.sync();
    const sent = phone.server.sent().slice(1);
    expect(sent.map((request) => request.statuses?.length)).toEqual([200, 30]);
    const reasons = sent.flatMap((request) => request.statuses!.map((s) => s.reason));
    expect(reasons).toEqual(Array.from({ length: 230 }, (_, i) => `r${i}`));
  });
});

describe("a delivery", () => {
  test("goes once its files are uploaded, naming them by their keys", async () => {
    await phone.receive({ status: "arrived" });
    const id = phone.deliver();
    await phone.sync();
    expect(phone.server.sent("/photo-load-1")).toEqual(["file:///photo-load-1"]);
    expect(phone.lastSent.pods).toMatchObject([
      {
        client_id: id,
        recipient_name: "Almaz",
        signature_file: { key: "key-of-signature-load-1", lat: 7.05 },
        photo_files: [{ key: "key-of-photo-load-1" }],
      },
    ]);
    // Nothing of the driver's token goes to storage.
    const upload = phone.server.calls.find((call) => call.path === "/photo-load-1");
    expect(upload?.headers.get("Authorization")).toBeNull();
    expect(phone.waiting).toBe(0);
    expect(phone.db.select().from(files).all()).toEqual([]);
    expect(phone.deleted).toHaveLength(2);
  });

  test("whose files can't be taken holds back its own load only", async () => {
    await phone.receive({ status: "arrived" }, { id: "load-2", ref: "4FJ8" });
    phone.deliver();
    sendMessage(phone, "load-1", "Delivered");
    const other = phone.depart("load-2");
    phone.server.refuse("/driver/uploads", 400, "validation_error");
    expect(await phone.sync()).toBe(MINUTE);
    expect(phone.lastSent).toMatchObject({ pods: [], messages: [] });
    expect(phone.server.accepted.has(other)).toBe(true);
    await phone.sync();
    expect(phone.waiting).toBe(0);
  });

  test("goes on from the files already uploaded after the signal is lost", async () => {
    await phone.receive({ status: "arrived" });
    phone.deliver();
    phone.server.noSignal("/signature-load-1");
    expect(await phone.sync()).toBe(30_000);
    expect(phone.waiting).toBe(1);
    await phone.sync();
    expect(phone.server.sent("/photo-load-1")).toHaveLength(1);
    expect(phone.server.sent("/signature-load-1")).toHaveLength(2);
    expect(phone.waiting).toBe(0);
  });

  test("whose files storage lost has them uploaded again", async () => {
    await phone.receive({ status: "arrived" });
    const id = phone.deliver();
    phone.server.refusals.set(id, { retry: true, code: "files_missing" });
    await phone.sync();
    expect(phone.waiting).toBe(1);
    phone.server.refusals.clear();
    await phone.sync();
    expect(phone.server.sent("/photo-load-1")).toHaveLength(2);
    expect(phone.waiting).toBe(0);
    expect(phone.told).toEqual([]);
  });
});

describe("the driver's settings", () => {
  test("changed here win until the server has them", async () => {
    await phone.receive({});
    changeSetting(phone, "language", "am");
    changeSetting(phone, "vibrate", false);
    const theirs = { language: "en", battery_saver: true, vibrate: true } as const;
    phone.server.loseAnswer();
    await phone.sync();
    phone.server.next({ driver: aProfile({ settings: theirs }) });
    await phone.sync();
    expect(phone.lastSent.settings).toEqual({ language: "am", vibrate: false });
    // This answer was written with the change, and what came with it is newer.
    phone.server.next({ driver: aProfile({ settings: { ...theirs, language: "am" } }) });
    await phone.sync();
    expect(phone.lastSent.settings).toBeUndefined();
    expect(settingsOf(phone.db, "driver-1")).toMatchObject({
      language: "am",
      batterySaver: true,
    });
  });

  test("changed again while the sync was on its way go again", async () => {
    await phone.receive({});
    changeSetting(phone, "language", "am");
    phone.server.meanwhile(() => changeSetting(phone, "language", "en"));
    phone.server.next({ driver: aProfile() });
    await phone.sync();
    expect(settingsOf(phone.db, "driver-1").language).toBe("en");
    await phone.sync();
    expect(phone.lastSent.settings).toEqual({ language: "en" });
  });

  test("not sharing the location is said with every sync", async () => {
    changeSetting(phone, "shareLocation", false);
    await phone.sync();
    await phone.sync();
    expect(phone.server.sent().map((request) => request.tracking_paused)).toEqual([
      true,
      true,
    ]);
    expect(phone.lastSent.settings).toBeUndefined();
  });

  test("the phone saves power by the driver's choice, or on a low battery", async () => {
    await phone.sync();
    phone.battery = { battery: 0.15, charging: false, storageKb: null };
    await phone.sync();
    phone.battery = { battery: 0.15, charging: true, storageKb: null };
    await phone.sync();
    changeSetting(phone, "batterySaver", true);
    await phone.sync();
    const sent = phone.server.sent().map((r) => [r.battery, r.power_saving]);
    expect(sent).toEqual([
      [80, false],
      [15, true],
      [15, false],
      [15, true],
    ]);
  });
});

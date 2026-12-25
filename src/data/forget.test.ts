import { eq } from "drizzle-orm";

import { sendMessage } from "@/actions/message";
import { chooseLanguage } from "@/session/language";
import { deleteEverything, signIn, signOut, signedInDriver } from "@/session/session";

import { Driver } from "../../test/driver";
import { aLoad, aProfile } from "../../test/server";
import { getMeta, setMeta } from "./meta";
import { waitingCount } from "./outbox";
import { diagLog, files, messages, outbox, shipments } from "./schema";
import { unsentOnPhone, waitingOf } from "./waiting";

const DAY = 24 * 60 * 60_000;

/** The first driver leaves with a move and a delivery unsent; another signs in. */
async function sharedPhone() {
  const phone = await Driver.signedIn();
  await phone.receive({ id: "load-1", status: "assigned" });
  phone.depart();
  phone.deliver();
  await signOut(phone);
  await anotherSignsIn(phone);
  return phone;
}

async function anotherSignsIn(phone: Driver) {
  phone.server.driverId = "driver-2";
  await signIn(phone, "0912345602", "1357");
  phone.driverId = "driver-2";
  await phone.sync();
}

const kept = (phone: Driver) => waitingCount(phone.db, "driver-1");

test("another driver's unsent work is kept for 30 days, then deleted, and noted", async () => {
  const phone = await sharedPhone();
  phone.wait(30 * DAY - 60_000);
  await phone.sync();
  expect(kept(phone)).toBe(2);
  expect(phone.deleted).toEqual([]);

  phone.wait(60_000);
  await phone.sync();
  expect(kept(phone)).toBe(0);
  expect(
    phone.db.select().from(shipments).where(eq(shipments.driverId, "driver-1")).all(),
  ).toHaveLength(0);
  expect(getMeta(phone.db, "profile:driver-1")).toBeNull();
  expect(phone.deleted.sort()).toEqual([
    "file:///photo-load-1",
    "file:///signature-load-1",
  ]);
  const notes = phone.db.select().from(diagLog).all();
  expect(notes.find(({ kind }) => kind === "driver_forgotten")?.detail).toBe("2 waiting");
  expect(signedInDriver(phone.db)).toBe("driver-2");
});

test("a clock that is years off deletes nothing", async () => {
  const phone = await sharedPhone();
  const server = phone.now();
  phone.server.clock = () => server;
  phone.wait(900 * DAY);
  await phone.sync();
  expect(kept(phone)).toBe(2);
});

test("nor does signing out while the phone thinks it is 1970", async () => {
  const phone = await Driver.signedIn();
  await phone.receive({ id: "load-1", status: "assigned" });
  phone.depart();
  const right = phone.now().getTime();
  phone.server.clock = () => new Date(right);
  phone.wait(-right);
  await signOut(phone);
  phone.wait(right);
  await anotherSignsIn(phone);
  await phone.sync();
  expect(kept(phone)).toBe(1);
});

test("a driver who came back before then is not forgotten later", async () => {
  const phone = await sharedPhone();
  phone.wait(20 * DAY);
  await signOut(phone);
  phone.server.driverId = "driver-1";
  await signIn(phone, "0912345601", "2580");
  expect(getMeta(phone.db, "left:driver-1")).toBeNull();
  phone.driverId = "driver-1";
  await phone.sync();
  // Driver 2 left 20 days in: their time has only begun.
  phone.wait(15 * DAY);
  await phone.sync();
  expect(getMeta(phone.db, "profile:driver-2")).not.toBeNull();
});

test("deleting everything leaves only what is the phone's own", async () => {
  const phone = await sharedPhone();
  await phone.receive({ id: "load-2" });
  chooseLanguage(phone.db, "am");
  setMeta(phone.db, "look", "night");
  const device = getMeta(phone.db, "device_id");
  await deleteEverything(phone);

  for (const table of [outbox, shipments, files, messages]) {
    expect(phone.db.select().from(table).all()).toEqual([]);
  }
  expect(signedInDriver(phone.db)).toBeNull();
  expect(phone.tokens.kept).toBeNull();
  expect(phone.deleted).toHaveLength(2);
  expect(getMeta(phone.db, "device_id")).toBe(device);
  expect(getMeta(phone.db, "language")?.code).toBe("am");
  expect(getMeta(phone.db, "look")).toBe("night");
  expect(getMeta(phone.db, "config")).not.toBeNull();
  // The next driver starts as on a new phone.
  await signIn(phone, "0912345602", "1357");
  await phone.receive({ id: "load-3" });
  expect(phone.lastSent.since ?? "").toBe("");
  expect(phone.load("load-3")).toBeTruthy();
});

test("an answer that comes after everything was deleted brings nothing back", async () => {
  const phone = await Driver.signedIn();
  await phone.receive({ id: "load-1" });
  phone.server.next({ shipments: [aLoad({ id: "load-2" })], driver: aProfile() });
  const syncing = phone.sync();
  const deleting = deleteEverything(phone);
  await Promise.all([syncing, deleting]);
  expect(phone.db.select().from(shipments).all()).toEqual([]);
  expect(getMeta(phone.db, "profile:driver-1")).toBeNull();
  expect(getMeta(phone.db, "cursor:driver-1")).toBeNull();
});

test("nor when the driver has signed in again by then: the loads come whole", async () => {
  const phone = await Driver.signedIn();
  await phone.receive({ id: "load-1" });
  let answer = () => {};
  const late = new Promise<void>((resolve) => (answer = resolve));
  const ask = phone.api.sync;
  jest.spyOn(phone.api, "sync").mockImplementationOnce(async (...request) => {
    const answered = await ask(...request);
    await late;
    return answered;
  });
  const syncing = phone.sync();
  await deleteEverything(phone);
  await signIn(phone, "0912345601", "2580");
  answer();
  await syncing;
  expect(getMeta(phone.db, "cursor:driver-1")).toBeNull();
  await phone.receive({ id: "load-1" });
  expect(phone.lastSent.since ?? "").toBe("");
});

test("what waits is told by load, with a delivery's files", async () => {
  const phone = await Driver.signedIn();
  await phone.receive({ id: "load-1", status: "assigned" });
  phone.depart();
  phone.deliver();
  sendMessage(phone, "load-1", "At the gate");
  const [move, delivery, message] = waitingOf(phone.db, "driver-1");
  expect(move).toMatchObject({ kind: "status", ref: "7K3M", files: 0 });
  expect(delivery).toMatchObject({ kind: "pod", photos: 1, files: 2, filesSent: 0 });
  expect(message).toMatchObject({ kind: "message", payload: { text: "At the gate" } });
  phone.db.update(files).set({ state: "uploaded" }).where(eq(files.kind, "photo")).run();
  expect(waitingOf(phone.db, "driver-1")[1]?.filesSent).toBe(1);

  const lost = { deliveries: 1, updates: 2, drafts: 0 };
  expect(unsentOnPhone(phone.db, "driver-1")).toEqual({ ...lost, others: false });
  expect(unsentOnPhone(phone.db, "driver-2")).toEqual({ ...lost, others: true });
});

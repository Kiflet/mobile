import { asc } from "drizzle-orm";

import { Driver } from "../../test/driver";
import { chooseSetting } from "./settings";
import { placeNow, recordFix, thin, tripOf, type Position } from "./positions";
import { diagLog, positions } from "./schema";

const MINUTE = 60_000;
const now = { shipmentId: "load-1", saving: false, battery: 0.614 };

const fix = (phone: Driver, change: Partial<Position> = {}): Position => ({
  lat: 8.6,
  lng: 39.1,
  accuracyM: 12,
  speedKph: 62.5,
  heading: 90,
  mocked: false,
  at: phone.now().getTime(),
  ...change,
});
const rows = (phone: Driver) =>
  phone.db.select().from(positions).orderBy(asc(positions.seq)).all();

test("a fix is kept with its load, and sent with the next sync", async () => {
  const phone = await Driver.signedIn();
  await phone.receive({ id: "load-1", status: "in_transit" });
  recordFix(phone, fix(phone), now);
  expect(rows(phone)).toEqual([
    expect.objectContaining({
      driverId: "driver-1",
      shipmentId: "load-1",
      speedKph: 62.5,
      battery: 61,
      recordedAt: phone.now(),
    }),
  ]);
  await phone.sync();
  expect(phone.server.sent().at(-1)?.locations).toEqual([
    expect.objectContaining({ shipment_id: "load-1", lat: 8.6, battery: 61 }),
  ]);
  expect(rows(phone)).toEqual([]);
});

test("a move is made where the truck was last seen, if lately, and shared", async () => {
  const phone = await Driver.signedIn();
  const place = () => placeNow(phone.db, "driver-1", phone.now());
  expect(place()).toBeNull();
  recordFix(phone, fix(phone), now);
  phone.wait(10 * MINUTE);
  expect(place()).toEqual({ lat: 8.6, lng: 39.1 });
  chooseSetting(phone.db, "driver-1", "shareLocation", false, phone.now());
  expect(place()).toBeNull();
  chooseSetting(phone.db, "driver-1", "shareLocation", true, phone.now());
  phone.wait(1000);
  expect(place()).toBeNull();
});

test("the trip is remembered from one fix to the next, for each driver", async () => {
  const phone = await Driver.signedIn();
  recordFix(phone, fix(phone), now);
  phone.wait(20_000);
  recordFix(phone, fix(phone, { lat: 8.61 }), now);
  expect(rows(phone)).toHaveLength(1);
  expect(tripOf(phone.db, "driver-1").anchor?.lat).toBe(8.61);
  expect(tripOf(phone.db, "driver-2").anchor).toBeNull();
});

test("over the most a phone keeps, the older half is thinned to one every 5 minutes", async () => {
  const phone = await Driver.signedIn();
  phone.drive(100);
  const before = rows(phone);
  thin(phone.db, "driver-1", phone.now(), 100);
  expect(rows(phone)).toHaveLength(100);

  thin(phone.db, "driver-1", phone.now(), 99);
  const left = rows(phone);
  const newer = before.slice(50);
  expect(left.slice(-newer.length)).toEqual(newer);
  const older = left.slice(0, -newer.length).map((p) => p.recordedAt.getTime());
  expect(older.length).toBeGreaterThanOrEqual(10);
  expect(older.length).toBeLessThanOrEqual(11);
  for (const [i, at] of older.slice(1).entries()) {
    expect(at - (older[i] ?? 0)).toBeLessThanOrEqual(5 * MINUTE);
  }
  const notes = phone.db.select().from(diagLog).all();
  expect(notes).toContainEqual(
    expect.objectContaining({
      kind: "positions_thinned",
      detail: String(100 - left.length),
    }),
  );
});

test("another driver's positions are left as they are", async () => {
  const phone = await Driver.signedIn();
  phone.drive(50, "driver-2");
  phone.drive(20);
  thin(phone.db, "driver-1", phone.now(), 10);
  expect(rows(phone).filter((p) => p.driverId === "driver-2")).toHaveLength(50);
});

test("thinned as far as it goes, the oldest go, and the newest never do", async () => {
  const phone = await Driver.signedIn();
  phone.drive(300);
  for (let i = 0; i < 6; i++) thin(phone.db, "driver-1", phone.now(), 40);
  const left = rows(phone);
  expect(left.length).toBeLessThanOrEqual(40);
  expect(left.at(-1)?.clientId).toBe("driver-1-p299");
});

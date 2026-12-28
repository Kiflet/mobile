import { asc } from "drizzle-orm";

import { changeSetting } from "@/actions/settings";
import { meta, positions, shipments } from "@/data/schema";
import type { Position } from "@/data/positions";
import type { Asked, Recording } from "@/domain/gps";
import { after } from "@/domain/timers";
import { deleteEverything, signOut } from "@/session/session";

import { Driver } from "../../test/driver";
import { createRecorder, type Gps, type Notice } from "./recorder";

const MINUTE = 60_000;

/** The phone's location, which the test moves. */
class FakeGps implements Gps {
  why: Awaited<ReturnType<Gps["blocked"]>> = null;
  onScreen = true;
  /** It has Google's services, and starts while it is turned off. */
  startsOff = true;
  running = false;
  asked: Asked[] = [];
  notices: string[] = [];
  stops = 0;
  onFix: ((fix: Position) => void) | null = null;

  blocked = async () => this.why;
  isRunning = () => this.running;
  start = async (asked: Asked, notice: Notice, onFix: (fix: Position) => void) => {
    if (!this.running && !this.onScreen) throw new Error("not on screen");
    if (this.why === "off" && !this.startsOff) throw new Error("unavailable");
    this.running = true;
    this.asked.push(asked);
    this.notices.push(notice.body);
    this.onFix = onFix;
  };
  stop = async () => {
    this.running = false;
    this.onFix = null;
    this.stops++;
  };
}

/** A signed-in driver, with these loads, whose trip is looked at. */
async function trip(...loads: { id: string; status: string }[]) {
  const phone = await Driver.signedIn();
  await phone.receive(...loads);
  const gps = new FakeGps();
  const told: (Recording | null)[] = [];
  const errors: unknown[] = [];
  const recorder = createRecorder({
    ...phone,
    now: phone.now,
    gps,
    power: async () => phone.battery,
    notice: (recording) => ({ title: "Kiflet", body: recording }),
    tell: (recording) => void told.push(recording),
    onError: (error) => void errors.push(error),
  });
  await recorder.look();
  /** So many minutes later the truck is so many metres along. */
  async function fix(minutes: number, metres: number, change: Partial<Position> = {}) {
    phone.wait(minutes * MINUTE);
    gps.onFix?.({
      lat: 8.6 + metres / 111_195,
      lng: 39.1,
      accuracyM: 10,
      speedKph: null,
      heading: null,
      mocked: false,
      at: phone.now().getTime(),
      ...change,
    });
    await jest.advanceTimersByTimeAsync(0);
  }
  const kept = () => phone.db.select().from(positions).orderBy(asc(positions.seq)).all();
  return { phone, gps, told, errors, recorder, fix, kept };
}

beforeEach(() => void jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("whether there is a trip to record", () => {
  test("not without a load, and what an earlier run left running is stopped", async () => {
    const { gps, told, recorder } = await trip();
    expect(told).toEqual([null]);
    expect(gps.stops).toBe(1);
    await recorder.look();
    expect(gps.stops).toBe(1);
  });

  test("from when a load is assigned, until it is finished", async () => {
    const { phone, gps, told, recorder } = await trip({
      id: "load-1",
      status: "assigned",
    });
    expect(gps.asked).toEqual([{ exact: true, everyS: 60 }]);
    phone.db.update(shipments).set({ status: "cancelled" }).run();
    await recorder.look();
    expect(gps.running).toBe(false);
    expect(told).toEqual(["recording", null]);
  });

  test("the positions are the load's that is on the road", async () => {
    const { fix, kept } = await trip(
      { id: "load-1", status: "assigned" },
      { id: "load-2", status: "in_transit" },
    );
    await fix(0, 0);
    expect(kept().map((p) => p.shipmentId)).toEqual(["load-2"]);
  });

  test("not once the driver has signed out, nor for the next one", async () => {
    const { phone, gps, told, recorder } = await trip({
      id: "load-1",
      status: "in_transit",
    });
    await signOut(phone);
    await recorder.look();
    expect(gps.running).toBe(false);
    expect(told.at(-1)).toBeNull();
  });

  test("not while the driver doesn't share their location", async () => {
    const { phone, gps, told, recorder, fix, kept } = await trip({
      id: "load-1",
      status: "in_transit",
    });
    changeSetting(phone, "shareLocation", false);
    await fix(0, 0); // One that was on its way.
    expect(kept()).toEqual([]);
    expect(gps.running).toBe(false);
    changeSetting(phone, "shareLocation", true);
    await recorder.look();
    expect(gps.running).toBe(true);
    expect(told).toEqual(["recording", "paused", "recording"]);
  });
});

describe("what is asked of the phone", () => {
  const load = { id: "load-1", status: "in_transit" };

  test("parked, little; exact again when the truck moves, off screen too", async () => {
    const { gps, told, fix } = await trip(load);
    gps.onScreen = false;
    await fix(0, 0);
    await fix(10, 0);
    expect(gps.asked.at(-1)).toEqual({ exact: false, everyS: 300 });
    await fix(5, 400);
    expect(gps.asked.at(-1)).toEqual({ exact: true, everyS: 60 });
    expect(told).toEqual(["recording", "parked", "recording"]);
    expect(gps.notices).toEqual(["recording", "parked", "recording"]);
  });

  test("nothing new while nothing changes", async () => {
    const { gps, fix, recorder } = await trip(load);
    await fix(0, 0);
    await fix(1, 900);
    await recorder.look();
    expect(gps.asked).toHaveLength(1);
  });

  test("its notification again, once the driver allows notifications", async () => {
    const { gps, recorder } = await trip({ id: "load-1", status: "in_transit" });
    await recorder.showNotice();
    expect(gps.notices).toEqual(["recording", "recording"]);
    await recorder.look();
    expect(gps.notices).toHaveLength(2);
  });

  test("little on a low battery, until it charges", async () => {
    const { phone, gps, told, fix } = await trip(load);
    phone.battery = { ...phone.battery, battery: 0.15 };
    await fix(1, 0);
    expect(gps.asked.at(-1)).toEqual({ exact: false, everyS: 900 });
    phone.battery = { ...phone.battery, charging: true };
    await fix(15, 9000);
    expect(told).toEqual(["recording", "saving", "recording"]);
  });
});

describe("what stands in the way", () => {
  const load = { id: "load-1", status: "in_transit" };

  test.each(["denied", "imprecise"] as const)("%s: nothing is recorded", async (why) => {
    const { gps, told, recorder } = await trip(load);
    gps.why = why;
    await recorder.look();
    expect(gps.running).toBe(false);
    gps.why = null;
    await recorder.look();
    expect(told).toEqual(["recording", why, "recording"]);
  });

  test("the phone's location off: it says so, and goes on by itself after", async () => {
    const { gps, told, recorder, fix, kept } = await trip(load);
    gps.why = "off";
    await recorder.look();
    expect(gps.running).toBe(true);
    expect(gps.notices.at(-1)).toBe("off");
    gps.why = null;
    await fix(3, 0);
    expect(kept()).toHaveLength(1);
    expect(told).toEqual(["recording", "off", "recording"]);
  });

  test("off on a phone that can't start then: it says so, and starts once it is on", async () => {
    const { gps, told, errors, recorder } = await trip(load);
    gps.running = false;
    gps.startsOff = false;
    gps.why = "off";
    await recorder.look();
    expect(told.at(-1)).toBe("off");
    expect(gps.running).toBe(false);
    await jest.advanceTimersByTimeAsync(5000);
    gps.why = null;
    await jest.advanceTimersByTimeAsync(5000);
    expect(gps.running).toBe(true);
    expect(told).toEqual(["recording", "off", "recording"]);
    expect(errors).toEqual([]);
  });

  test("Android ended it: it starts again once the app is on screen", async () => {
    const { gps, told, errors, recorder } = await trip(load);
    gps.running = false;
    gps.onScreen = false;
    await recorder.look();
    await recorder.look();
    expect(told.at(-1)).toBe("stopped");
    expect(errors).toHaveLength(1);
    gps.onScreen = true;
    await jest.advanceTimersByTimeAsync(5000);
    expect(told.at(-1)).toBe("recording");
  });

  test("where it was parked before that is past", async () => {
    const { gps, told, recorder, fix } = await trip(load);
    await fix(0, 0);
    await fix(10, 0);
    expect(told.at(-1)).toBe("parked");
    gps.running = false;
    await recorder.look();
    expect(gps.asked.at(-1)).toEqual({ exact: true, everyS: 60 });
  });
});

test("a fix that comes as everything is deleted leaves nothing behind", async () => {
  const { phone, fix, kept } = await trip({ id: "load-1", status: "in_transit" });
  const last = fix(0, 0);
  deleteEverything(phone);
  await last;
  expect(kept()).toEqual([]);
  const left = phone.db.select().from(meta).all();
  expect(left.filter(({ key }) => key.startsWith("trip:"))).toEqual([]);
});

test("where the truck was an hour ago isn't where it is", async () => {
  const { phone, fix, kept } = await trip({ id: "load-1", status: "in_transit" });
  await fix(0, 0, { at: phone.now().getTime() - 60 * MINUTE });
  expect(kept()).toEqual([]);
});

test("the time a position is kept with is by the phone's clock, however wrong", async () => {
  const { phone, fix, kept } = await trip({ id: "load-1", status: "in_transit" });
  const server = phone.now();
  phone.server.clock = () => server;
  phone.wait(-300 * MINUTE);
  await phone.sync();
  await fix(0, 0, { at: server.getTime() - 5000 });
  expect(kept()[0]?.recordedAt).toEqual(new Date(phone.now().getTime() - 5000));
});

test("off screen, where Android's timers stand still, each fix rings those due", async () => {
  const { fix } = await trip({ id: "load-1", status: "in_transit" });
  const rung: string[] = [];
  after(MINUTE, () => rung.push("a minute"));
  after(60 * MINUTE, () => rung.push("an hour"));
  // The phone's clock goes on; the timers, which this doesn't advance, don't.
  jest.setSystemTime(Date.now() + 2 * MINUTE);
  await fix(2, 0);
  expect(rung).toEqual(["a minute"]);
  await jest.advanceTimersByTimeAsync(2 * MINUTE);
  expect(rung).toEqual(["a minute"]);
});

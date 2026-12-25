import { defaultConfig } from "./config";
import { askFor, ageOf, isSaving, metresBetween, newTrip, onFix, type Fix } from "./gps";

const rules = defaultConfig.gps;
const MINUTE = 60_000;
/** Metres north of Mojo, as degrees. */
const north = (metres: number) => 8.6 + metres / 111_195;

/** Drives a trip: each fix is so many minutes in, so many metres along. */
function drive(
  fixes: [minute: number, metres: number, accuracyM?: number][],
  saving = false,
) {
  let trip = newTrip;
  const kept: number[] = [];
  const parked: number[] = [];
  for (const [minute, metres, accuracyM = 10] of fixes) {
    const fix: Fix = { lat: north(metres), lng: 39.1, accuracyM, at: minute * MINUTE };
    const next = onFix(rules, trip, fix, saving);
    trip = next.trip;
    if (next.keep) kept.push(minute);
    if (trip.parked) parked.push(minute);
  }
  return { trip, kept, parked };
}
const minutes = (from: number, to: number, metres: (minute: number) => number) =>
  Array.from({ length: to - from + 1 }, (_, i): [number, number] => [
    from + i,
    metres(from + i),
  ]);

test("distances", () => {
  const addis = { lat: 9.03, lng: 38.74 };
  const djibouti = { lat: 11.59, lng: 43.15 };
  expect(metresBetween(addis, addis)).toBe(0);
  expect(metresBetween(addis, djibouti) / 1000).toBeCloseTo(560, -1);
  expect(
    metresBetween({ lat: north(0), lng: 39 }, { lat: north(75), lng: 39 }),
  ).toBeCloseTo(75, 1);
});

describe("moving", () => {
  test("on the road, a position a minute", () => {
    expect(drive(minutes(0, 5, (m) => m * 900)).kept).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("more often than that is no use", () => {
    expect(
      drive([
        [0, 0],
        [0.5, 450],
        [1, 900],
        [1.2, 1100],
        [2, 1800],
      ]).kept,
    ).toEqual([0, 1, 2]);
  });

  test("a fix that comes a little early is that minute's", () => {
    expect(
      drive([
        [0, 0],
        [0.95, 800],
        [1.95, 1600],
      ]).kept,
    ).toEqual([0, 0.95, 1.95]);
  });

  test("in a queue, one every five minutes", () => {
    expect(drive(minutes(0, 9, (m) => m * 5)).kept).toEqual([0, 5]);
  });

  test("too vague a fix changes nothing", () => {
    const { trip, kept } = drive([
      [0, 0],
      [1, 3000, 501],
    ]);
    expect(kept).toEqual([0]);
    expect(trip.anchor?.at).toBe(0);
    expect(
      drive([
        [0, 0],
        [1, 3000, 500],
      ]).kept,
    ).toEqual([0, 1]);
  });
});

describe("parked", () => {
  test("after ten minutes within 75 m of where the truck stopped", () => {
    const { parked, kept } = drive(minutes(0, 12, (m) => (m % 2) * 40));
    expect(parked[0]).toBe(10);
    expect(kept).toEqual([0, 5, 10]);
  });

  test("a slow road isn't parked", () => {
    expect(drive(minutes(0, 30, (m) => m * 20)).parked).toEqual([]);
  });

  test("a vague fix isn't the truck leaving, 150 m is", () => {
    const stopped = minutes(0, 10, () => 0);
    expect(drive([...stopped, [15, 400, 450]]).trip.parked).toBe(true);
    expect(drive([...stopped, [15, 140]]).trip.parked).toBe(true);
    const left = drive([...stopped, [15, 160]]);
    expect(left.trip.parked).toBe(false);
    expect(left.kept.at(-1)).toBe(15);
  });

  test("each check is kept, so the office sees that the phone is well", () => {
    const { kept } = drive([
      ...minutes(0, 10, () => 0),
      [15, 0],
      [20, 0],
      [22, 0],
      [25, 0],
    ]);
    expect(kept.slice(-4)).toEqual([10, 15, 20, 25]);
  });
});

describe("battery saver", () => {
  test("one every 15 minutes, as vague as 3 km", () => {
    const road = minutes(0, 31, (m) => m * 900).map(
      ([m, metres]): [number, number, number] => [m, metres, 2500],
    );
    expect(drive(road, true).kept).toEqual([0, 14, 28]);
    expect(drive([[0, 0, 3001]], true).kept).toEqual([]);
  });

  test("is chosen, or comes with a low battery that isn't charging", () => {
    const now = { chosen: false, battery: 0.5, charging: false };
    expect(isSaving(rules, now)).toBe(false);
    expect(isSaving(rules, { ...now, chosen: true })).toBe(true);
    expect(isSaving(rules, { ...now, battery: 0.19 })).toBe(true);
    expect(isSaving(rules, { ...now, battery: 0.19, charging: true })).toBe(false);
    expect(isSaving(rules, { ...now, battery: null })).toBe(false);
  });
});

test("a phone whose clock is set back goes on recording", () => {
  const { kept, trip } = drive([
    [600, 0],
    [601, 900],
    [0, 1800],
    [1, 2700],
  ]);
  expect(kept).toEqual([600, 601, 0, 1]);
  expect(trip.parked).toBe(false);
});

test("what is asked of the phone: exact on the road, little when parked or saving", () => {
  const parked = { ...newTrip, parked: true };
  expect(askFor(rules, newTrip, false)).toEqual({ exact: true, everyS: 60 });
  expect(askFor(rules, parked, false)).toEqual({ exact: false, everyS: 300 });
  expect(askFor(rules, newTrip, true)).toEqual({ exact: false, everyS: 900 });
  expect(askFor(rules, parked, true)).toEqual({ exact: false, everyS: 900 });
});

test("a fix's age, by the satellites' clock or the phone's, wrong or not", () => {
  const server = Date.UTC(2026, 11, 25, 12);
  const phone = Date.UTC(1970, 0, 1, 3);
  const age = 20_000;
  expect(ageOf(server - age, server, 0)).toBe(age);
  expect(ageOf(server - age, phone, server - phone)).toBe(age);
  expect(ageOf(phone - age, phone, server - phone)).toBe(age);
});

test("a fix from just before the last one isn't a clock set back", () => {
  expect(
    drive([
      [0, 0],
      [1, 900],
      [0.8, 700],
    ]).kept,
  ).toEqual([0, 1]);
});

import { clockOf, dayOf } from "./time";

// 20 November 2026, a Friday, 00:30 in Addis Ababa: still the 19th in UTC.
const now = new Date("2026-11-19T21:30:00Z");

test("times are Addis Ababa's, in 24 hours", () => {
  expect(clockOf(now)).toBe("00:30");
  expect(clockOf(new Date("2026-11-20T13:05:00Z"))).toBe("16:05");
});

test.each([
  ["2026-11-19T20:59:00Z", { kind: "yesterday" }],
  ["2026-11-19T21:00:00Z", { kind: "today" }],
  ["2026-11-20T20:59:00Z", { kind: "today" }],
  ["2026-11-20T21:00:00Z", { kind: "tomorrow" }],
  ["2026-11-22T09:00:00Z", { kind: "weekday", weekday: "sun" }],
  ["2026-11-26T09:00:00Z", { kind: "weekday", weekday: "thu" }],
  ["2026-11-27T09:00:00Z", { kind: "date", weekday: "fri", date: 27, month: "nov" }],
  ["2026-11-18T09:00:00Z", { kind: "date", weekday: "wed", date: 18, month: "nov" }],
  ["2026-12-31T21:30:00Z", { kind: "date", weekday: "fri", date: 1, month: "jan" }],
])("%s is named as a driver would", (at, day) => {
  expect(dayOf(new Date(at), now)).toEqual(day);
});

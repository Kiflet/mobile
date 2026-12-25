// Ethiopia has one time zone, without summer time, and it is every company's.
// Worked out here and not by Intl, which isn't the same on every Android.
const ADDIS_ABABA_MS = 3 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** The date and time on a clock in Addis Ababa, read with the UTC getters. */
const there = (at: Date) => new Date(at.getTime() + ADDIS_ABABA_MS);
const dayNumber = (at: Date) => Math.floor(there(at).getTime() / DAY_MS);

const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
// prettier-ignore
const months = [
  "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
] as const;

/** A day as a driver would name it. */
export type Day =
  | { kind: "yesterday" | "today" | "tomorrow" }
  /** Within the coming days, when its name is enough. */
  | { kind: "weekday"; weekday: (typeof weekdays)[number] }
  | {
      kind: "date";
      weekday: (typeof weekdays)[number];
      date: number;
      month: (typeof months)[number];
    };

export function dayOf(at: Date, now: Date): Day {
  const days = dayNumber(at) - dayNumber(now);
  if (days === 0) return { kind: "today" };
  if (days === 1) return { kind: "tomorrow" };
  if (days === -1) return { kind: "yesterday" };
  const local = there(at);
  const weekday = weekdays[local.getUTCDay()]!;
  if (days > 1 && days < 7) return { kind: "weekday", weekday };
  const month = months[local.getUTCMonth()]!;
  return { kind: "date", weekday, date: local.getUTCDate(), month };
}

/** "2026-11-20": the day it is in Ethiopia. */
export const dateOf = (at: Date) => there(at).toISOString().slice(0, 10);

/** "16:00": 24 hours, in both languages (docs/design.md, section 13). */
export function clockOf(at: Date): string {
  return there(at).toISOString().slice(11, 16);
}

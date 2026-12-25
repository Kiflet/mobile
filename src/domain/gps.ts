import type { Config } from "./config";

type Rules = Config["gps"];

export interface Fix {
  lat: number;
  lng: number;
  /** Within so many metres of there; null when the phone doesn't say. */
  accuracyM: number | null;
  /** By the phone's clock, in milliseconds. */
  at: number;
}

/** What is remembered of the trip from one fix to the next. */
export interface Trip {
  /** Where the truck is standing, or was when it last moved on. */
  anchor: Fix | null;
  /** The last position kept. */
  last: Fix | null;
  parked: boolean;
}

export const newTrip: Trip = { anchor: null, last: null, parked: false };

/** What to ask of the phone's location until the next change. */
export interface Asked {
  /** By satellite; else from the network, which costs little. */
  exact: boolean;
  everyS: number;
}

/** How a trip is being recorded, or why it isn't (docs/design.md, section 8). */
export type Recording =
  | "recording"
  | "parked"
  | "saving"
  /** The driver doesn't share their location. */
  | "paused"
  /** The driver hasn't allowed it. */
  | "denied"
  /** Allowed, but only roughly: within kilometres. */
  | "imprecise"
  /** The phone's location is turned off. */
  | "off"
  /** The phone wouldn't start it. */
  | "stopped";

/**
 * A fix asked for every minute comes a little early now and then; it is that
 * minute's all the same, not one to drop until the next.
 */
const EARLY = 0.9;

/** How far apart two places are, in metres. */
export function metresBetween(
  a: Pick<Fix, "lat" | "lng">,
  b: Pick<Fix, "lat" | "lng">,
): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * How long ago a fix was taken, in milliseconds. Its own time is by the
 * satellites' clock, or by the phone's when it comes from the network, and
 * nothing says which; on a phone whose clock is wrong, by as much as the
 * server found it to be, one of the two makes the fix absurdly old or new.
 */
export const ageOf = (at: number, now: number, clockOffset: number): number =>
  Math.min(Math.abs(now - at), Math.abs(now + clockOffset - at));

/** Chosen by the driver, or by a low battery that isn't charging. */
export const isSaving = (
  rules: Rules,
  now: { chosen: boolean; battery: number | null; charging: boolean },
): boolean =>
  now.chosen ||
  (now.battery !== null && now.battery < rules.saving_below_battery && !now.charging);

export function askFor(
  rules: Rules,
  { parked }: Pick<Trip, "parked">,
  saving: boolean,
): Asked {
  const [moving, check] = saving
    ? [rules.saving_interval_s, rules.saving_parked_check_s]
    : [rules.interval_s, rules.parked_check_s];
  return { exact: !saving && !parked, everyS: parked ? check : moving };
}

/**
 * What a new fix makes of the trip, and whether it is one to keep
 * (docs/architecture.md, section 6). Moving, that is one a minute once the
 * truck has gone some way, and one every five minutes at least; parked, each
 * of the few that are asked for.
 */
export function onFix(
  rules: Rules,
  trip: Trip,
  fix: Fix,
  saving: boolean,
): { trip: Trip; keep: boolean } {
  const vague = fix.accuracyM ?? 0;
  if (vague > (saving ? rules.saving_max_accuracy_m : rules.max_accuracy_m)) {
    return { trip, keep: false };
  }
  /** Long before what is remembered: the phone's clock was set back. */
  const since = (then: Fix | null) => {
    const seconds = then === null ? Infinity : (fix.at - then.at) / 1000;
    return seconds < -rules.interval_s ? Infinity : Math.max(0, seconds);
  };
  const isAwayFrom = (place: Fix, metres: number) =>
    metresBetween(place, fix) > Math.max(metres, vague);
  const waited = since(trip.last);
  const kept = (next: Omit<Trip, "last">, keep: boolean) => ({
    trip: { ...next, last: keep ? fix : trip.last },
    keep,
  });

  if (trip.parked && trip.anchor) {
    if (isAwayFrom(trip.anchor, rules.parked_left_m)) {
      return kept({ parked: false, anchor: fix }, true);
    }
    const check = askFor(rules, trip, saving).everyS;
    return kept({ parked: true, anchor: trip.anchor }, waited >= check * EARLY);
  }

  const stood = since(trip.anchor);
  const moved =
    trip.anchor === null || stood === Infinity || isAwayFrom(trip.anchor, rules.moved_m);
  const anchor = moved ? fix : trip.anchor;
  if (!moved && stood >= rules.parked_after_s) {
    return kept({ parked: true, anchor }, true);
  }
  const keep = saving
    ? waited >= rules.saving_interval_s * EARLY
    : waited >= rules.max_interval_s * EARLY ||
      (waited >= rules.interval_s * EARLY &&
        (trip.last === null || metresBetween(trip.last, fix) > rules.moved_m));
  return kept({ parked: false, anchor }, keep);
}

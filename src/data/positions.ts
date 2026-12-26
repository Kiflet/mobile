import { and, asc, count, eq, inArray, notInArray, sql } from "drizzle-orm";

import { newTrip, onFix, type Fix, type Trip } from "@/domain/gps";
import type { Place } from "@/domain/outbox";

import { configOf } from "./config";
import { write, type Db } from "./db";
import { note } from "./diag";
import { getMeta, setMeta } from "./meta";
import { positions } from "./schema";
import { settingsOf } from "./settings";

/** Two weeks at one a minute, about 3 MB. */
const MOST = 20_000;
/** A move is made where the truck was last seen, if that was so long ago. */
const RECENT_MS = 10 * 60_000;
/** The oldest are thinned to one in so long. */
const THINNED_MS = 5 * 60_000;

/** What the phone's location gives, with what else is sent of it. */
export interface Position extends Fix {
  speedKph: number | null;
  heading: number | null;
  /** Another app made it up. */
  mocked: boolean;
}

export interface RecordWork {
  db: Db;
  driverId: string;
  newId(): string;
}

export const tripOf = (db: Db, driverId: string): Trip =>
  getMeta(db, `trip:${driverId}`) ?? newTrip;

/** Where the driver is, for what they do there; null when that isn't known. */
export function placeNow(db: Db, driverId: string, now: Date): Place | null {
  const { last } = tripOf(db, driverId);
  if (!last || !settingsOf(db, driverId).shareLocation) return null;
  if (Math.abs(now.getTime() - last.at) > RECENT_MS) return null;
  return { lat: last.lat, lng: last.lng };
}

/** Recording starts again: where the truck was parked, or on its way, is past. */
export function restTrip(db: Db, driverId: string): void {
  const { last } = tripOf(db, driverId);
  setMeta(db, `trip:${driverId}`, { ...newTrip, last });
}

/**
 * Takes a fix: keeps it for the office when it is one to keep, and remembers
 * where the trip is. Never goes near the network. Returns the trip.
 */
export function recordFix(
  { db, driverId, newId }: RecordWork,
  position: Position,
  now: { shipmentId: string; saving: boolean; battery: number | null },
): Trip {
  return write(db, (tx) => {
    const { lat, lng, accuracyM, at, ...rest } = position;
    const fix = { lat, lng, accuracyM, at };
    const { gps } = configOf(tx);
    const { trip, keep } = onFix(gps, tripOf(tx, driverId), fix, now.saving);
    setMeta(tx, `trip:${driverId}`, trip);
    if (!keep) return trip;
    tx.insert(positions)
      .values({
        ...rest,
        clientId: newId(),
        driverId,
        shipmentId: now.shipmentId,
        lat,
        lng,
        accuracyM,
        battery: now.battery === null ? null : Math.round(now.battery * 100),
        recordedAt: new Date(at),
      })
      .run();
    thin(tx, driverId, new Date(at));
    return trip;
  });
}

/**
 * On a phone that finds no data for weeks: of the older half, one every five
 * minutes stays. Thinned already, that half is over a month old, which is more
 * than the server takes: then the oldest go.
 */
export function thin(db: Db, driverId: string, now: Date, most = MOST): void {
  const theirs = eq(positions.driverId, driverId);
  const held = () =>
    db.select({ n: count() }).from(positions).where(theirs).all()[0]?.n ?? 0;
  /** The oldest so many. */
  const oldest = (n: number) =>
    inArray(
      positions.seq,
      db
        .select({ seq: positions.seq })
        .from(positions)
        .where(theirs)
        .orderBy(asc(positions.seq))
        .limit(n),
    );
  const before = held();
  if (before <= most) return;
  const older = oldest(Math.floor(before / 2));
  const stay = db
    .select({ seq: sql<number>`min(${positions.seq})` })
    .from(positions)
    .where(older)
    // Cast, since a number given to SQLite may arrive as a decimal.
    .groupBy(sql`cast(${positions.recordedAt} / ${THINNED_MS} as integer)`);
  db.delete(positions)
    .where(and(older, notInArray(positions.seq, stay)))
    .run();
  const over = held() - most;
  if (over > 0) db.delete(positions).where(oldest(over)).run();
  note(db, now, "positions_thinned", String(before - held()));
}

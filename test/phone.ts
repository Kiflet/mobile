import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";

import type { Work } from "@/actions/work";
import type { Db } from "@/data/db";
import { migrate } from "@/data/migrate";
import { shipments } from "@/data/schema";

/** A phone in memory: the real schema, a clock the test moves, counted IDs. */
export class Phone implements Work {
  readonly db: Db;
  driverId = "driver-1";
  clock = new Date("2026-11-20T08:00:00Z");
  /** How soon each action asked for a sync, in milliseconds. */
  readonly syncs: number[] = [];
  private ids = 0;

  constructor(file = ":memory:") {
    this.db = drizzle(new Database(file));
    migrate(this.db);
  }

  now = () => new Date(this.clock);
  newId = () => `id-${++this.ids}`;
  requestSync = (inMs: number) => void this.syncs.push(inMs);

  /** Moves the clock, back when negative. */
  wait(ms: number) {
    this.clock = new Date(this.clock.getTime() + ms);
  }

  /** A load the server sent. */
  addLoad(load: Partial<typeof shipments.$inferInsert> = {}): string {
    const id = load.id ?? "load-1";
    this.db
      .insert(shipments)
      .values({
        driverId: this.driverId,
        id,
        trackingNumber: "ET-20261119-7K3M",
        ref: "7K3M",
        status: "assigned",
        priority: "normal",
        updatedAt: this.clock,
        json: {},
        ...load,
      })
      .run();
    return id;
  }
}

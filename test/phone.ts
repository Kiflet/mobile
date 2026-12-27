import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";

import type { Schema } from "@kiflet/api";

import type { Work } from "@/actions/work";
import { createApi, type ApiOptions } from "@/api/client";
import type { Db } from "@/data/db";
import { migrate } from "@/data/migrate";
import { countBytes } from "@/data/diag";
import { shipments } from "@/data/schema";
import { noteVersion } from "@/data/version";
import type { Place } from "@/domain/outbox";
import type { Token, TokenStore } from "@/session/session";
import type { SyncWork } from "@/sync/engine";
import type { Device } from "@/sync/request";

import { FakeServer } from "./server";

/** Where a phone in memory keeps its token. */
export class Tokens implements TokenStore {
  kept: Token | null = null;
  get = async () => this.kept;
  set = async (token: Token) => void (this.kept = token);
  clear = async () => void (this.kept = null);
}

/**
 * A phone in memory: the real schema and API client, a clock the test moves,
 * counted IDs, and a server of its own unless it is given another's address.
 */
export class Phone implements Work, SyncWork {
  readonly db: Db;
  readonly server = new FakeServer();
  readonly tokens = new Tokens();
  readonly api;
  appVersion = "0.1.0";
  battery: Device = { battery: 0.8, charging: false, storageKb: 340 };
  /** What the office wrote, as the phone would have told the driver. */
  readonly heard: Schema<"DriverMessage">[] = [];
  readonly deleted: string[] = [];
  /** Where the phone is when it looks; null when it can't tell. */
  place: Place | null = null;
  readonly looked: { knownS: number; waitS: number }[] = [];
  driverId = "driver-1";
  clock = new Date("2026-11-20T08:00:00Z");
  /** How soon each action asked for a sync, in milliseconds. */
  readonly syncs: number[] = [];
  private ids = 0;

  constructor(file = ":memory:", server?: Pick<ApiOptions, "baseUrl" | "fetch">) {
    this.db = drizzle(new Database(file));
    migrate(this.db);
    this.server.clock = this.now;
    this.api = createApi({
      baseUrl: "https://kiflet.example/api/v1",
      fetch: this.server.fetch,
      app: { version: this.appVersion, build: "1", platform: "android" },
      language: () => "am",
      onBytes: (up, down) => countBytes(this.db, this.clock, up, down),
      onVersion: (taken) => noteVersion(this.db, this.appVersion, taken),
      ...server,
    });
  }

  now = () => new Date(this.clock);
  newId = () => `id-${++this.ids}`;
  requestSync = (inMs: number) => void this.syncs.push(inMs);
  random = () => 0.5;
  device = async () => this.battery;
  readFile = async (uri: string) => new TextEncoder().encode(uri);
  onMessages = (messages: Schema<"DriverMessage">[]) => void this.heard.push(...messages);
  deleteFiles = (uris: string[]) => void this.deleted.push(...uris);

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

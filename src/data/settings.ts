import { eq } from "drizzle-orm";

import type { Db } from "./db";
import { settings } from "./schema";

/** The driver's choices, which follow them to another phone. */
export interface Settings {
  /** Empty until the driver chooses one: the phone's. */
  language: "en" | "am" | "";
  batterySaver: boolean;
  vibrate: boolean;
  shareLocation: boolean;
}

export const defaultSettings: Settings = {
  language: "",
  batterySaver: false,
  vibrate: true,
  shareLocation: true,
};

/** Keeps a choice the driver just made. It goes to the server with the next sync. */
export function chooseSetting<K extends keyof Settings>(
  db: Db,
  driverId: string,
  key: K,
  value: Settings[K],
  now: Date,
): void {
  const change = { value, changedAt: now, confirmed: false };
  db.insert(settings)
    .values({ driverId, key, ...change })
    .onConflictDoUpdate({ target: [settings.driverId, settings.key], set: change })
    .run();
}

export function settingsOf(db: Db, driverId: string): Settings {
  const rows = db.select().from(settings).where(eq(settings.driverId, driverId)).all();
  return {
    ...defaultSettings,
    ...Object.fromEntries(rows.map((row) => [row.key, row.value])),
  };
}

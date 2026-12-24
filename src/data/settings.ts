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

export function settingsOf(db: Db, driverId: string): Settings {
  const rows = db.select().from(settings).where(eq(settings.driverId, driverId)).all();
  return {
    ...defaultSettings,
    ...Object.fromEntries(rows.map((row) => [row.key, row.value])),
  };
}

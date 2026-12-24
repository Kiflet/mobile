import { settings } from "@/data/schema";
import type { Settings } from "@/data/settings";

import { SYNC_SOON_MS, type Work } from "./work";

/**
 * Changes a setting. It holds at once, goes with the next sync, and until the
 * server has it, the server's copy doesn't replace it.
 */
export function changeSetting<K extends keyof Settings>(
  work: Work,
  key: K,
  value: Settings[K],
): void {
  const change = { value, changedAt: work.now(), confirmed: false };
  work.db
    .insert(settings)
    .values({ driverId: work.driverId, key, ...change })
    .onConflictDoUpdate({ target: [settings.driverId, settings.key], set: change })
    .run();
  work.requestSync(SYNC_SOON_MS);
}

import { chooseSetting, type Settings } from "@/data/settings";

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
  chooseSetting(work.db, work.driverId, key, value, work.now());
  work.requestSync(SYNC_SOON_MS);
}

import { write, type Db } from "@/data/db";
import { dropMeta, getMeta, setMeta } from "@/data/meta";

import { waitLeft } from "./backoff";

/** Longer than any one request, before each of which it is renewed. */
const LEASE_MS = 2 * 60_000;

/**
 * The app and its background sync can run at once, each with a sync engine of
 * its own; only the holder of the lease syncs. Takes it, or renews it. Returns
 * 0, or how long another holds it: at most until a holder that died loses it.
 */
export function takeLease(db: Db, holder: string, now: Date): number {
  return write(db, (tx) => {
    const lease = getMeta(tx, "lease");
    if (lease && lease.holder !== holder) {
      const left = waitLeft(lease.until, now, LEASE_MS);
      if (left > 0) return left;
    }
    setMeta(tx, "lease", { holder, until: now.getTime() + LEASE_MS });
    return 0;
  });
}

export function releaseLease(db: Db, holder: string): void {
  write(db, (tx) => {
    if (getMeta(tx, "lease")?.holder === holder) dropMeta(tx, "lease");
  });
}

import type { OutboxItem } from "./outbox";

/** The part of a load the driver's own moves change. */
export interface LoadState {
  status: string;
  statusReason: string | null;
  deliveredAt: Date | null;
}

/**
 * The load as the driver sees it: the server's copy with their moves and
 * delivery not yet confirmed applied on top, in the order they were made, and
 * whether there are any. `waiting` is the load's part of the outbox, in order.
 */
export function effective<L extends LoadState>(
  load: L,
  waiting: readonly OutboxItem[],
): L & { pending: boolean } {
  const seen = { ...load, pending: false };
  for (const item of waiting) {
    if (item.kind === "status") {
      seen.status = item.payload.to;
      seen.statusReason = item.payload.reason || null;
    } else if (item.kind === "pod") {
      seen.status = "delivered";
      seen.statusReason = null;
      seen.deliveredAt = item.recordedAt;
    } else {
      continue; // a message changes nothing on the load
    }
    seen.pending = true;
  }
  return seen;
}

import type { Config } from "./config";

export type Move = Config["moves"][string][number];

/** The reasons to choose from for a move to this status; null when it needs none. */
export function reasonsFor(config: Config, to: string) {
  if (to === "delayed") return config.delay_reasons;
  if (to === "issue") return config.issue_reasons;
  return null;
}

/** The reason that says nothing by itself: the driver writes what happened. */
export const OTHER = "other";

/** Where recording the delivery leads: a form of its own, not one tap. */
export const DELIVERED = "delivered";

/** Whether the server would take a delivery of a load in this status. */
export const mayDeliver = (config: Config, status: string): boolean =>
  config.moves[status]?.some(({ to }) => to === DELIVERED) ?? false;

/**
 * Whether a delivery begun on this load is no longer the next thing to do on
 * it, so that Home must show it apart: the load was taken off the driver, or is
 * over.
 */
export const isLeftOver = (
  config: Config,
  load: { status: string; removedReason: string | null },
): boolean => load.removedReason !== null || !mayDeliver(config, load.status);

/** A load's buttons, in the server's order: the next step, then the others. */
export function buttonsFor(config: Config, status: string) {
  const [main = null, ...others] = config.moves[status] ?? [];
  return { main, others };
}

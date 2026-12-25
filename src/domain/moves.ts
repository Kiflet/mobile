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

/**
 * A load's buttons, in the server's order: the next step, which is the main
 * one, and the others. Recording the delivery is left out until it has its
 * screen (M5); nothing takes its place as the main one.
 */
export function buttonsFor(config: Config, status: string) {
  const [first, ...others] = config.moves[status] ?? [];
  const hasScreen = (move: Move | undefined) => move && move.to !== "delivered";
  return {
    main: (hasScreen(first) && first) || null,
    others: others.filter(hasScreen),
  };
}

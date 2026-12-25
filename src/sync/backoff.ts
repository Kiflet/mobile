const MINUTE = 60_000;
const STEPS = [MINUTE / 2, MINUTE, 2 * MINUTE, 5 * MINUTE, 10 * MINUTE] as const;

/** How long a paused company's app, or one too old, waits to ask again. */
export const TOLD_TO_WAIT_MS = 10 * MINUTE;

/**
 * How long to wait after this many failures in a row: 30 s, 1, 2, 5 and 10
 * minutes, then every 10, each up to a fifth more or less, so that phones that
 * lost the signal together don't come back together.
 */
export function backoffMs(failures: number, random: () => number): number {
  const step = STEPS[Math.min(failures, STEPS.length) - 1] ?? STEPS[0];
  return Math.round(step * (0.8 + 0.4 * random()));
}

/**
 * How long until `at`, or 0 when it has come. One further off than the wait
 * can ever be means the phone's clock was set back since: it has come too.
 */
export function waitLeft(at: number | null, now: Date, longest: number): number {
  if (at === null) return 0;
  const left = at - now.getTime();
  return left > longest ? 0 : Math.max(0, left);
}

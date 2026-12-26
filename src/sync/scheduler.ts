import { after } from "@/domain/timers";

import type { Next, Why } from "./engine";

export interface Scheduler {
  /** Runs this soon, unless a run is due sooner. */
  request(inMs: number): void;
  /** Runs now, for this reason. Resolves when the run is over. */
  run(why: Why): Promise<void>;
}

/** After a run that broke in a way the engine didn't expect. */
const BROKEN_MS = 5 * 60_000;

/**
 * Runs the sync, one run at a time, and again when each run says. What is
 * asked for during a run is looked at once it is over.
 */
export function createScheduler(
  sync: (why: Why) => Promise<Next>,
  onError: (error: unknown) => void,
  onRunning: (running: boolean) => void = () => undefined,
): Scheduler {
  let cancel = () => undefined as void;
  let dueAt = Infinity;
  let running: Promise<void> | null = null;
  let again = false;

  // By performance.now(), which setting the phone's clock doesn't move.
  function request(inMs: number) {
    const at = performance.now() + inMs;
    if (at >= dueAt) return;
    cancel();
    dueAt = at;
    cancel = after(inMs, () => {
      dueAt = Infinity;
      void run("due");
    });
  }

  async function run(why: Why): Promise<void> {
    if (running) {
      if (why === "due") again = true;
      else await running.then(() => run(why));
      return;
    }
    again = false;
    onRunning(true);
    running = sync(why)
      .catch((error: unknown) => {
        onError(error);
        return BROKEN_MS;
      })
      .then((next) => {
        running = null;
        onRunning(false);
        if (next !== null) request(again ? 0 : next);
      });
    await running;
  }
  return { request, run };
}

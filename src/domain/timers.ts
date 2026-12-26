interface Timer {
  /** By performance.now(), which setting the phone's clock doesn't move. */
  dueAt: number;
  /** By the phone's clock, which goes on while the phone sleeps. */
  dueOn: number;
  ring(): void;
}

const waiting = new Set<Timer>();

/**
 * Calls `ring` in so many milliseconds; returns what stops it. Unlike
 * setTimeout alone, it rings with the app off screen too, where Android's
 * timers in React Native stand still: at the next `ringDue`.
 */
export function after(ms: number, ring: () => void): () => void {
  const stop = () => {
    clearTimeout(native);
    waiting.delete(timer);
  };
  const timer: Timer = {
    dueAt: performance.now() + ms,
    dueOn: Date.now() + ms,
    ring() {
      stop();
      ring();
    },
  };
  const native = setTimeout(timer.ring, ms);
  waiting.add(timer);
  return stop;
}

/** Rings what is due. Called with each position, which come off screen too. */
export function ringDue(): void {
  for (const timer of [...waiting]) {
    const due = performance.now() >= timer.dueAt || Date.now() >= timer.dueOn;
    if (due && waiting.has(timer)) timer.ring();
  }
}

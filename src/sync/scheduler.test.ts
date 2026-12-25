import type { Next, Why } from "./engine";
import { backoffMs } from "./backoff";
import { createScheduler } from "./scheduler";

let runs: Why[];
let finish: ((next: Next) => void)[];
const errors: unknown[] = [];
const start = () =>
  createScheduler(
    (why) => {
      runs.push(why);
      return new Promise((resolve) => finish.push(resolve));
    },
    (error) => errors.push(error),
  );
/** The run under way is over, and says when to run again. */
async function over(next: Next) {
  finish.shift()?.(next);
  await jest.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  jest.useFakeTimers();
  runs = [];
  finish = [];
});
afterEach(() => jest.useRealTimers());

test("runs at the soonest time asked for, once", async () => {
  const scheduler = start();
  scheduler.request(60_000);
  scheduler.request(800);
  scheduler.request(5000);
  await jest.advanceTimersByTimeAsync(799);
  expect(runs).toEqual([]);
  await jest.advanceTimersByTimeAsync(1);
  expect(runs).toEqual(["due"]);
  await over(60_000);
  await jest.advanceTimersByTimeAsync(59_999);
  expect(runs).toHaveLength(1);
  await jest.advanceTimersByTimeAsync(1);
  expect(runs).toHaveLength(2);
});

test("what is asked for during a run comes after it, not beside it", async () => {
  const scheduler = start();
  void scheduler.run("woken");
  scheduler.request(800);
  await jest.advanceTimersByTimeAsync(10_000);
  expect(runs).toEqual(["woken"]);
  await over(60_000);
  expect(runs).toEqual(["woken", "due"]);
});

test("Send now during a run runs again as soon as it is over", async () => {
  const scheduler = start();
  void scheduler.run("due");
  let sent = false;
  void scheduler.run("asked").then(() => (sent = true));
  await over(60_000);
  expect(runs).toEqual(["due", "asked"]);
  expect(sent).toBe(false);
  await over(60_000);
  expect(sent).toBe(true);
});

test("stops when nobody is signed in, until asked again", async () => {
  const scheduler = start();
  void scheduler.run("woken");
  await over(null);
  await jest.advanceTimersByTimeAsync(3_600_000);
  expect(runs).toEqual(["woken"]);
  void scheduler.run("woken");
  expect(runs).toHaveLength(2);
});

test("a run that breaks is told of, and tried again", async () => {
  const broken = new Error("disk full");
  let tries = 0;
  const scheduler = createScheduler(
    () => (++tries === 1 ? Promise.reject(broken) : Promise.resolve(null)),
    (error) => errors.push(error),
  );
  await scheduler.run("due");
  expect(errors).toEqual([broken]);
  await jest.advanceTimersByTimeAsync(5 * 60_000);
  expect(tries).toBe(2);
});

test("phones that failed together don't come back together", () => {
  expect([0, 0.5, 1].map((at) => backoffMs(1, () => at))).toEqual([
    24_000, 30_000, 36_000,
  ]);
  expect(backoffMs(40, () => 1)).toBe(12 * 60_000);
});

import { defaultConfig } from "./config";
import { sendingOf, sortLoads } from "./home";

const config = {
  ...defaultConfig,
  moves: { assigned: [{ to: "in_transit", move: "in_transit" }], delivered: [] },
};
const hour = (h: number) => new Date(Date.UTC(2026, 10, 20, h));
const load = (id: string, status: string, change = {}) => ({
  id,
  status,
  priority: "normal",
  eta: null as Date | null,
  updatedAt: hour(6),
  ...change,
});
const ids = (loads: { id: string }[]) => loads.map(({ id }) => id).join(" ");

describe("Home's lists", () => {
  test("next: the most urgent first, then the soonest due", () => {
    const { next } = sortLoads(config, [
      load("undated", "assigned"),
      load("later", "assigned", { eta: hour(15) }),
      load("sooner", "assigned", { eta: hour(9) }),
      load("high", "assigned", { priority: "high" }),
      load("urgent", "assigned", { priority: "urgent", eta: hour(20) }),
      load("new-word", "assigned", { priority: "whenever", eta: hour(8) }),
    ]);
    expect(ids(next)).toBe("urgent high new-word sooner later undated");
  });

  test("done: what the server has no move for, the latest first", () => {
    const { done, road } = sortLoads(config, [
      load("old", "delivered"),
      load("new", "delivered", { updatedAt: hour(8) }),
    ]);
    expect(ids(done)).toBe("new old");
    expect(road).toEqual([]);
  });

  test("on the road: everything else, a status newer than the app too", () => {
    const { road } = sortLoads(config, [
      load("moving", "in_transit", { eta: hour(9) }),
      load("customs", "at_customs", { eta: hour(8) }),
    ]);
    expect(ids(road)).toBe("customs moving");
  });
});

describe("the sending pill", () => {
  const fine = { trouble: null, weak: false } as const;
  const on = { waiting: 0, syncing: false, connected: true, state: fine };

  test.each([
    ["sent", {}],
    // Every minute's look for news isn't something the driver waits for.
    ["sent", { syncing: true }],
    ["sending", { waiting: 2, syncing: true }],
    ["waiting", { waiting: 2 }],
    ["noSignal", { connected: false }],
    ["noSignal", { waiting: 2, connected: false, syncing: true }],
    ["weak", { waiting: 2, state: { trouble: null, weak: true } }],
    ["sent", { state: { trouble: null, weak: true } }],
    ["server", { waiting: 2, state: { trouble: "no_answer", weak: false } }],
    ["weak", { waiting: 2, state: { trouble: "no_answer", weak: true } }],
    ["server", { state: { trouble: "server", weak: false } }],
    ["waiting", { waiting: 1, state: { trouble: "busy", weak: false } }],
    [
      "paused",
      { waiting: 2, connected: false, state: { trouble: "paused", weak: false } },
    ],
    ["update", { state: { trouble: "update", weak: false } }],
  ] as const)("says %s for %j", (words, now) => {
    expect(sendingOf({ ...on, ...now })).toBe(words);
  });
});

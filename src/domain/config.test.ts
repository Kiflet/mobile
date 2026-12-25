import { defaultConfig, isFinished, labelOf, readConfig } from "./config";

test("the server's config is taken as it is, new fields and all", () => {
  const theirs = { ...defaultConfig, max_photos: 5, a_later_field: [1] };
  expect(readConfig(theirs)).toEqual({ config: theirs, problems: [] });
});

test("a field missing or making no sense falls back, and is named", () => {
  const { sync_interval_s: _, ...rest } = defaultConfig;
  const { config, problems } = readConfig({
    ...rest,
    max_photos: "3",
    photo_quality: -1,
    moves: [],
    labels: null,
    gps: { ...defaultConfig.gps, interval_s: 0, moved_m: 100 },
  });
  const gps = { ...defaultConfig.gps, moved_m: 100 };
  expect(config).toEqual({ ...defaultConfig, gps });
  expect(problems.sort()).toEqual([
    "gps.interval_s",
    "labels",
    "max_photos",
    "moves",
    "photo_quality",
    "sync_interval_s",
  ]);
});

test.each([null, undefined, "", 3, []])("%p is no config: the defaults serve", (raw) => {
  expect(readConfig(raw).config).toEqual(defaultConfig);
});

test("a code reads in the driver's language, and a new one is still shown", () => {
  const config = {
    ...defaultConfig,
    labels: {
      en: { status: { arrived: "Arrived", parked: "Parked" } },
      am: { status: { arrived: "ደርሷል" } },
    },
  };
  expect(labelOf(config, "am", "status", "arrived")).toBe("ደርሷል");
  expect(labelOf(config, "am", "status", "parked")).toBe("Parked");
  expect(labelOf(config, "am", "refusal", "new", "The server's words")).toBe(
    "The server's words",
  );
  expect(labelOf(config, "en", "status", "customs_hold")).toBe("customs_hold");
});

test("a load is over when no move leads on; an unknown status isn't", () => {
  const moves = { assigned: [{ to: "in_transit", move: "start" }], delivered: [] };
  const config = { ...defaultConfig, moves };
  expect(isFinished(config, "delivered")).toBe(true);
  expect(isFinished(config, "assigned")).toBe(false);
  expect(isFinished(config, "customs_hold")).toBe(false);
});

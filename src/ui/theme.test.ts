import { themes, type, type Colors } from "./theme";

// WCAG 2's contrast ratio.
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

type Pair = [keyof Colors, keyof Colors];

const surfaces = ["ground", "surface", "sunk"] as const;

describe.each(["day", "night"] as const)("by %s", (name) => {
  const colors = themes[name];
  const tooFaint = (pairs: Pair[], least: number) =>
    pairs.filter(([a, b]) => contrast(colors[a], colors[b]) < least);

  test("what a driver must read in bright sun is 7:1", () => {
    const pairs: Pair[] = [
      ...surfaces.map((s): Pair => ["ink", s]),
      ["on-green", "green"],
      ["on-late", "late"],
      ["white", "bar"],
      ["ink", "late-soft"],
      ["ink", "bad-soft"],
    ];
    expect(tooFaint(pairs, 7)).toEqual([]);
  });

  test("every other text colour is at least 4.5:1", () => {
    const pairs: Pair[] = [
      ...surfaces.map((s): Pair => ["mute", s]),
      ["green", "surface"],
      ["green-deep", "green-soft"],
      ["late-ink", "late-soft"],
      ["bad-ink", "bad-soft"],
      ["on-bad", "bad"],
      ["mute", "sunk"],
      ["white", "plate"],
    ];
    expect(tooFaint(pairs, 4.5)).toEqual([]);
  });

  test("the edges of what can be pressed, and the road, are 3:1", () => {
    const pairs: Pair[] = [
      ["edge", "ground"],
      ["edge", "surface"],
      ["line", "road"],
      ["truck", "road"],
      ["late", "road"],
    ];
    expect(tooFaint(pairs, 3)).toEqual([]);
  });
});

test("a line has room for the tails of its letters", () => {
  // Barlow's and Barlow Condensed's own numbers, as shares of the size: a line
  // is 1 above the baseline and 0.2 below, and j goes down to 0.208. Android
  // takes half of what the line height adds or lacks from the bottom, and draws
  // nothing below it.
  const below = ({ leading }: { leading: number }) => 0.2 + (leading - 1.2) / 2;
  for (const role of Object.values(type)) expect(below(role)).toBeGreaterThan(0.21);
});

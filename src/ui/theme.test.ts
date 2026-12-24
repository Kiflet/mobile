import { mix, themes, type Colors } from "./theme";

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

test("mix is the stylesheet's color-mix", () => {
  expect(mix("#000000", "#ffffff", 0.1)).toBe("#e6e6e6");
  expect(mix("#17663a", "#ffffff", 1)).toBe("#17663a");
});

describe.each(["desk", "night"] as const)("%s", (name) => {
  const colors = themes[name];
  const surfaces = ["bg", "surface", "surface2"] as const;

  test("its text reads in bright sun: 7:1", () => {
    for (const s of surfaces)
      expect(contrast(colors.text, colors[s])).toBeGreaterThanOrEqual(7);
    expect(contrast(colors.onAccent, colors.accent)).toBeGreaterThanOrEqual(7);
  });

  test("every other text colour is at least 4.5:1", () => {
    const pairs: [keyof Colors, keyof Colors][] = [
      ...surfaces.map((s): [keyof Colors, keyof Colors] => ["muted", s]),
      ["good", "goodBg"],
      ["warn", "warnBg"],
      ["bad", "badBg"],
      ["info", "infoBg"],
    ];
    for (const [text, behind] of pairs) {
      const ratio = contrast(colors[text], colors[behind]);
      expect([text, behind, ratio >= 4.5]).toEqual([text, behind, true]);
    }
  });
});

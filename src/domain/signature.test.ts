import { isSigned, pathOf, type Stroke } from "./signature";

const line = (...points: Stroke["points"]): Stroke => ({ w: 300, h: 200, points });

test("a stroke is drawn as it was", () => {
  expect(pathOf(line([1, 2], [3.25, 4], [5, 6]), { w: 300, h: 200 })).toBe(
    "M1 2 L3.3 4 5 6",
  );
});

test("on a phone turned round it keeps its shape, as large as fits", () => {
  // Twice as wide, but only half as tall: half the size.
  expect(pathOf(line([100, 100], [200, 50]), { w: 600, h: 100 })).toBe("M50 50 L100 25");
});

test("a dot can be seen", () => {
  expect(pathOf(line([7, 8]), { w: 300, h: 200 })).toBe("M7 8 L7 8");
});

test("a signature is more than a dot or two", () => {
  expect(isSigned([])).toBe(false);
  expect(isSigned([line([7, 8]), line([90, 90], [95, 90])])).toBe(false);
  expect(isSigned([line([10, 10], [40, 10]), line([10, 50], [10, 80])])).toBe(true);
});

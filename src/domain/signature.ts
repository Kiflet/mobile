/** One line drawn without lifting the finger, in the box it was drawn in. */
export interface Stroke {
  w: number;
  h: number;
  points: [x: number, y: number][];
}

export interface Box {
  w: number;
  h: number;
}

const places = (n: number) => Math.round(n * 10) / 10;

/**
 * The stroke as an SVG path in this box. The box changes when the phone is
 * turned; the drawing then keeps its shape, as large as fits.
 */
export function pathOf({ w, h, points }: Stroke, box: Box): string {
  const scale = Math.min(box.w / w, box.h / h);
  const [first, ...rest] = points.map(
    ([x, y]) => `${places(x * scale)} ${places(y * scale)}`,
  );
  // A line to itself, for a dot to be seen.
  return `M${first} L${(rest.length > 0 ? rest : [first]).join(" ")}`;
}

/** The least of a signature, in the pad's own size: about a centimetre. */
const LEAST = 60;

/** Whether somebody signed: more was drawn than a dot or two. */
export function isSigned(strokes: readonly Stroke[]): boolean {
  let length = 0;
  for (const { points } of strokes) {
    points.forEach(([x, y], i) => {
      const [fromX, fromY] = points[i - 1] ?? [x, y];
      length += Math.hypot(x - fromX, y - fromY);
    });
  }
  return length >= LEAST;
}

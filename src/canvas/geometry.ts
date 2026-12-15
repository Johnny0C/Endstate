// Geometry for drawing (plan 3, stage 3.2): pure functions in mm, unit-tested.
export type Point = { x: number; y: number };

export const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/** Rounds to 0.01 mm, so stored coordinates stay tidy. */
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const roundPoint = (p: Point): Point => ({ x: round2(p.x), y: round2(p.y) });

/**
 * A screen point as a point in a sketch's own mm (unrounded), from where the sketch is on screen.
 * `mmPerPx` is how many mm one screen pixel is. Works full-size and in a frame on the sheet, at any
 * zoom, and also outside the sketch's edges.
 */
export function screenToSketch(
  client: { clientX: number; clientY: number },
  screen: { left: number; top: number; width: number; height: number },
  size: { widthMm: number; heightMm: number },
): { p: Point; mmPerPx: number } {
  const kx = size.widthMm / screen.width;
  const ky = size.heightMm / screen.height;
  return {
    p: { x: (client.clientX - screen.left) * kx, y: (client.clientY - screen.top) * ky },
    mmPerPx: kx,
  };
}

/** Distance from p to the segment a–b. */
function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
}

/**
 * Ramer–Douglas–Peucker simplification (plan choice 5: freehand at 0.2 mm). Keeps the first and the
 * last point, and every point that is further than `tolerance` from the simplified line.
 */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  // An explicit stack instead of recursion: a long freehand stroke cannot overflow it.
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop() as [number, number];
    const a = points[first] as Point;
    const b = points[last] as Point;
    let worst = -1;
    let worstD = tolerance;
    for (let i = first + 1; i < last; i++) {
      const d = segmentDistance(points[i] as Point, a, b);
      if (d > worstD) {
        worst = i;
        worstD = d;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([first, worst], [worst, last]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

/** Shift on a line: the end point snapped to the nearest multiple of 45° from the start. */
export function constrain45(from: Point, to: Point): Point {
  const d = dist(from, to);
  if (d === 0) return { ...to };
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / step) * step;
  return { x: from.x + d * Math.cos(angle), y: from.y + d * Math.sin(angle) };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The box spanned by a drag from `a` to `b`. With `square`, both sides take the longer one, still
 * growing in the direction of the drag (Shift on rectangle and ellipse; always for a circle).
 */
export function dragBox(a: Point, b: Point, square: boolean): Box {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (square) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = (dx < 0 ? -1 : 1) * side;
    dy = (dy < 0 ? -1 : 1) * side;
  }
  return { x: Math.min(a.x, a.x + dx), y: Math.min(a.y, a.y + dy), w: Math.abs(dx), h: Math.abs(dy) };
}

/** Total length of a path. */
export function pathLength(points: readonly Point[]): number {
  let n = 0;
  for (let i = 1; i < points.length; i++) n += dist(points[i - 1] as Point, points[i] as Point);
  return n;
}

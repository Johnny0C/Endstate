// A line or arrow with a bend (decision 50): a circular arc from the first to the last point. The bend
// is the angle the arc turns through, in degrees: 0 is straight, 90 a quarter circle. A positive bend
// turns clockwise on screen, so it bulges to the left of the way the line runs; a negative one mirrors it.
import { dist, type Box, type Point } from './geometry';

export const MAX_BEND = 270;

export const clampBend = (deg: number) => Math.min(MAX_BEND, Math.max(-MAX_BEND, Math.round(deg)));

export interface Arc {
  centre: Point;
  r: number;
  /** Angle of the first point seen from the centre, and the turn from there (clockwise on screen). */
  from: number;
  sweep: number;
}

/** The arc from `a` to `b`; undefined for a straight line or two equal points. */
export function arcOf(a: Point, b: Point, bend: number | undefined): Arc | undefined {
  const c = dist(a, b);
  if (!bend || c < 1e-9) return undefined;
  const sweep = (bend * Math.PI) / 180;
  const r = c / (2 * Math.abs(Math.sin(sweep / 2)));
  // From the middle of the chord to the centre, to the right of the way it runs for a positive bend.
  const d = c / (2 * Math.tan(sweep / 2));
  const u = { x: (b.x - a.x) / c, y: (b.y - a.y) / c };
  const centre = { x: (a.x + b.x) / 2 - u.y * d, y: (a.y + b.y) / 2 + u.x * d };
  return { centre, r, from: Math.atan2(a.y - centre.y, a.x - centre.x), sweep };
}

/** The point a fraction of the way along the arc. */
export function arcPoint(arc: Arc, fraction: number): Point {
  const angle = arc.from + arc.sweep * fraction;
  return { x: arc.centre.x + arc.r * Math.cos(angle), y: arc.centre.y + arc.r * Math.sin(angle) };
}

/** The direction of travel at a fraction of the way, one long. */
export function arcDirection(arc: Arc, fraction: number): Point {
  const angle = arc.from + arc.sweep * fraction;
  const s = Math.sign(arc.sweep);
  return { x: -Math.sin(angle) * s, y: Math.cos(angle) * s };
}

/** The SVG path of the part of the arc between two fractions of it. */
export function arcPath(arc: Arc, start = 0, end = 1): string {
  const [a, b] = [arcPoint(arc, start), arcPoint(arc, end)];
  const large = Math.abs(arc.sweep * (end - start)) > Math.PI ? 1 : 0;
  const clockwise = arc.sweep > 0 ? 1 : 0;
  const n = (v: number) => Math.round(v * 1000) / 1000;
  return `M${n(a.x)},${n(a.y)}A${n(arc.r)},${n(arc.r)} 0 ${large} ${clockwise} ${n(b.x)},${n(b.y)}`;
}

/** The box around the arc: its ends and wherever it passes straight up, down, left or right. */
export function arcBox(arc: Arc): Box {
  const points = [arcPoint(arc, 0), arcPoint(arc, 1)];
  const quarter = Math.PI / 2;
  const [lo, hi] = [Math.min(arc.from, arc.from + arc.sweep), Math.max(arc.from, arc.from + arc.sweep)];
  for (let k = Math.ceil(lo / quarter); k * quarter <= hi; k++) {
    points.push({
      x: arc.centre.x + arc.r * Math.cos(k * quarter),
      y: arc.centre.y + arc.r * Math.sin(k * quarter),
    });
  }
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Where the bend handle sits: the middle of the line. */
export function bendHandle(a: Point, b: Point, bend: number | undefined): Point {
  const arc = arcOf(a, b, bend);
  return arc ? arcPoint(arc, 0.5) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** The bend that puts the middle of the line level with `p`; straight when `p` is within `snap` of it. */
export function bendThrough(a: Point, b: Point, p: Point, snap: number): number {
  const c = dist(a, b);
  if (c < 1e-9) return 0;
  // How far `p` lies to the left of the way from `a` to `b`.
  const h = ((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / c;
  if (Math.abs(h) <= snap) return 0;
  return clampBend((4 * Math.atan((2 * h) / c) * 180) / Math.PI);
}

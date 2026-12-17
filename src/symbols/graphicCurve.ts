// "Smooth" lines and areas (decisions 48 and 51; plan 5, stage 5.4b): a curve through the user's points instead
// of straight pieces. The curve only bends what is drawn along a straight line: a line or arrow is first
// drawn stretched out, with the same distances between its points, and then laid along the curve. So teeth,
// arrowheads and the crossing of an aviation axis keep their size and stay where the user's points put
// them, however many points the curve itself has. A plain area is drawn through the points of the curve.
import {
  direction,
  distance,
  dot,
  lengthOf,
  middle,
  minus,
  plus,
  pt,
  right,
  type Line,
  type Pt,
} from './graphicGeometry';
import { graphicOf } from './graphics';
import type { Shape } from './graphicShapes';

/** The front of an arrow stays straight over this length, so that its head does not bend. In units. */
const STRAIGHT_HEAD = 10;
const EPS = 1e-6;

/** The middle pieces of a centripetal Catmull-Rom curve: through every point, without loops. */
function bend(before: Pt | undefined, a: Pt, b: Pt, after: Pt | undefined, steps: number): Pt[] {
  const d = Math.sqrt(distance(a, b));
  if (d < EPS) return [a, b];
  /** The control point next to `p`, between its neighbours `from` and `to`. */
  const control = (from: Pt | undefined, p: Pt, to: Pt) => {
    const e = from ? Math.sqrt(distance(from, p)) : 0;
    if (!from || e < EPS) return undefined;
    const k = 3 * e * (e + d);
    const own = 2 * e * e + 3 * e * d + d * d;
    return pt(
      (e * e * to.x - d * d * from.x + own * p.x) / k,
      (e * e * to.y - d * d * from.y + own * p.y) / k,
    );
  };
  const c1 = control(before, a, b);
  const c2 = control(after, b, a);
  // At an open end the curve just runs out.
  const p1 = c1 ?? middle(a, c2 ?? b);
  const p2 = c2 ?? middle(b, c1 ?? a);
  return Array.from({ length: steps + 1 }, (_, i) => {
    if (i === 0) return a;
    if (i === steps) return b;
    const t = i / steps;
    const u = 1 - t;
    const [k0, k1, k2, k3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return pt(
      k0 * a.x + k1 * p1.x + k2 * p2.x + k3 * b.x,
      k0 * a.y + k1 * p1.y + k2 * p2.y + k3 * b.y,
    );
  });
}

/** The curve between each two successive points; for a ring also from the last to the first. */
function curveThrough(p: Line, closed: boolean): Line[] {
  const n = p.length;
  const count = closed ? n : n - 1;
  const steps = Math.max(6, Math.min(24, Math.floor(2000 / n)));
  const at = (i: number) => (closed ? p[(i + n) % n] : p[i]);
  return Array.from({ length: count }, (_, i) =>
    bend(at(i - 1), at(i) as Pt, at(i + 1) as Pt, at(i + 2), steps),
  );
}

/** Rules whose points are corners of a ring. */
const isRing = (rule: string | undefined) => rule === 'area' || rule === 'areaUpTo6' || rule === 'twoAreas';

/**
 * The curve between each two successive points of the path, as the drawing has it. `unit` is the size of a
 * drawing unit in the scale of the points. The last point of an axis is not on the path.
 */
export function smoothPieces(entity: string, points: Line, unit = 1): Line[] {
  const rule = graphicOf(entity)?.rule;
  if (rule === 'twoAreas') {
    const half = points.length / 2;
    return [
      ...curveThrough(points.slice(0, half), true),
      ...curveThrough(points.slice(half), true),
    ];
  }
  if (isRing(rule)) return curveThrough(points, true);
  const path = rule === 'axis' ? points.slice(0, -1) : points;
  const [tip, next] = path as [Pt, Pt];
  if ((rule !== 'axis' && rule !== 'arrowLine') || path.length < 3) return curveThrough(path, false);
  const dir = direction(tip, next);
  const head = rule === 'axis' ? dot(minus(points.at(-1) as Pt, tip), dir) : STRAIGHT_HEAD * unit;
  const lead = Math.min(Math.max(head, 0), distance(tip, next) * 0.8);
  if (lead < EPS) return curveThrough(path, false);
  const [first, second, ...rest] = curveThrough([tip, plus(tip, dir, lead), ...path.slice(1)], false);
  return [[...(first as Line), ...(second as Line).slice(1)], ...rest];
}

const joined = (pieces: readonly Line[]): Pt[] => pieces.flatMap((l, i) => (i ? l.slice(1) : [...l]));

/** The corners of a smooth area, as many as its curve needs. */
export const smoothRing = (pieces: readonly Line[]): Pt[] => pieces.flatMap((l) => l.slice(0, -1));

/**
 * Whether the line is stretched out to the left. The library keeps some marks upright on the page (the rotor
 * on an attack helicopter axis), so the stretched line has to point the same way as the real one.
 */
const toTheLeft = (pieces: readonly Line[]) => {
  const first = pieces[0] as Line;
  return (first.at(-1) as Pt).x < (first[0] as Pt).x;
};
const turned = (p: Pt): Pt => pt(-p.x, -p.y);

/**
 * The points of a smooth line or arrow stretched out from 0, 0: the same order, the same distances along
 * the line, and the arrowhead as wide and as deep.
 */
export function stretched(entity: string, points: Line, pieces: readonly Line[]): Pt[] {
  let x = 0;
  const out = [pt(0, 0), ...pieces.map((l) => pt((x += lengthOf(l)), 0))];
  if (graphicOf(entity)?.rule === 'axis') {
    const [tip, next] = points as [Pt, Pt];
    const back = minus(points.at(-1) as Pt, tip);
    const dir = direction(tip, next);
    out.push(pt(dot(back, dir), dot(back, right(dir))));
  }
  return toTheLeft(pieces) ? out.map(turned) : out;
}

interface Course {
  curve: Line;
  total: number;
  /** The place at `x` along the curve and `y` to its right. */
  place(x: number, y: number): Pt;
}

function courseOf(pieces: readonly Line[], closed: boolean): Course | undefined {
  const curve = joined(pieces).filter((p, i, all) => i === 0 || distance(p, all[i - 1] as Pt) > EPS);
  if (curve.length < 2) return undefined;
  const starts = [0];
  for (let i = 1; i < curve.length; i++)
    starts.push((starts[i - 1] as number) + distance(curve[i - 1] as Pt, curve[i] as Pt));
  const total = starts.at(-1) as number;
  // The sideways direction turns evenly along the line, so that parallel lines are smooth as well.
  const dirs = curve.slice(1).map((p, i) => direction(curve[i] as Pt, p));
  const [first, last] = [dirs[0] as Pt, dirs.at(-1) as Pt];
  const normals = curve.map((_, i) => {
    const before = dirs[i - 1] ?? (closed ? last : first);
    const after = dirs[i] ?? (closed ? first : last);
    return right(direction(pt(0, 0), plus(before, after)));
  });
  const place = (x: number, y: number): Pt => {
    // Before the first and after the last point the line goes straight on.
    if (x <= 0) return plus(plus(curve[0] as Pt, first, x), normals[0] as Pt, y);
    if (x >= total) return plus(plus(curve.at(-1) as Pt, last, x - total), normals.at(-1) as Pt, y);
    let [lo, hi] = [0, starts.length - 1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((starts[mid] as number) <= x) lo = mid;
      else hi = mid;
    }
    const from = starts[lo] as number;
    const f = (x - from) / ((starts[hi] as number) - from);
    const n = direction(pt(0, 0), plus(plus(pt(0, 0), normals[lo] as Pt, 1 - f), normals[hi] as Pt, f));
    return plus(plus(curve[lo] as Pt, minus(curve[hi] as Pt, curve[lo] as Pt), f), n, y);
  };
  return { curve, total, place };
}

/** Every line of the shapes, through `lay`; a ring with its closing side. */
const layAll = (shapes: readonly Shape[], lay: (line: Line) => Pt[]): Shape[] =>
  shapes.map((s) => ({
    ...s,
    lines: s.lines.map((l) =>
      s.closed || s.fill !== undefined ? lay([...l, l[0] as Pt]).slice(0, -1) : lay(l),
    ),
  }));

/** The rotor mark at the crossing of an attack helicopter axis: where it is along the line, and how wide. */
function rotorOf(entity: string, stretchedOut: Line): { x: number; reach: number } | undefined {
  if (entity !== '151402') return undefined;
  const back = stretchedOut.at(-1) as Pt;
  return { x: (Math.abs(back.x) + Math.abs((stretchedOut[1] as Pt).x)) / 2, reach: Math.abs(back.y) };
}

/** Lays shapes that were drawn along the stretched line on the curve. */
export function laidOn(
  entity: string,
  pieces: readonly Line[],
  stretchedOut: Line,
  shapes: readonly Shape[],
): Shape[] {
  const course = courseOf(pieces, false);
  if (!course) return [...shapes];
  const { curve, total, place } = course;
  /** On the inside of a tight bend a parallel line would turn back on itself: those parts are left out. */
  const folded = (p: Pt, y: number) => {
    const reach = Math.abs(y) * 0.98;
    return reach > EPS && curve.some((q) => distance(p, q) < reach);
  };
  const left = toTheLeft(pieces);
  const rotor = rotorOf(entity, stretchedOut);
  const step = Math.max(2, total / 400);
  return layAll(shapes, (drawn) => {
    const line = left ? drawn.map(turned) : drawn;
    if (rotor && line.every((p) => Math.abs(p.x - rotor.x) <= rotor.reach + 1)) {
      // In one piece: it is as wide as the arrowhead, and would be pulled out of shape in a bend.
      const [o, side] = [place(rotor.x, 0), place(rotor.x, 1)];
      const n = minus(side, o);
      return line.map((p) => plus(plus(o, pt(n.y, -n.x), p.x - rotor.x), n, p.y));
    }
    const start = line[0] as Pt;
    const out: Pt[] = [place(start.x, start.y)];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1] as Pt, line[i] as Pt];
      const n = Math.ceil(Math.abs(b.x - a.x) / step);
      for (let j = 1; j < n; j++) {
        const p = plus(a, minus(b, a), j / n);
        const at = place(p.x, p.y);
        if (!folded(at, p.y)) out.push(at);
      }
      out.push(place(b.x, b.y));
    }
    return out;
  });
}

/**
 * Lays shapes that were drawn around an area with straight sides on its curve: what belongs to a side goes
 * to the curve between the same two corners.
 */
export function laidAround(corners: Line, pieces: readonly Line[], shapes: readonly Shape[]): Shape[] {
  const course = courseOf(pieces, true);
  if (!course) return [...shapes];
  let x = 0;
  const sides = pieces.map((piece, i) => {
    const [a, b] = [corners[i] as Pt, corners[(i + 1) % corners.length] as Pt];
    const start = x;
    const length = lengthOf(piece);
    x += length;
    return { a, b, dir: direction(a, b), straight: distance(a, b), start, length };
  });
  const move = (p: Pt): Pt => {
    let best = { d: Infinity, x: 0, y: 0 };
    for (const s of sides) {
      const along = dot(minus(p, s.a), s.dir);
      const t = Math.max(0, Math.min(1, along / (s.straight || 1)));
      const d = distance(p, plus(s.a, minus(s.b, s.a), t));
      if (d >= best.d - EPS) continue;
      const side = dot(minus(p, s.a), right(s.dir));
      best = { d, x: s.start + t * s.length, y: side < 0 ? -d : d };
    }
    return course.place(best.x, best.y);
  };
  const step = Math.max(2, course.total / 400);
  return layAll(shapes, (line) => {
    const out: Pt[] = [move(line[0] as Pt)];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1] as Pt, line[i] as Pt];
      const n = Math.max(1, Math.ceil(distance(a, b) / step));
      for (let j = 1; j <= n; j++) out.push(move(j === n ? b : plus(a, minus(b, a), j / n)));
    }
    return out;
  });
}

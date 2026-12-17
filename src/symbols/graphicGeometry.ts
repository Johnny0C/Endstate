// Plane geometry for lines and areas: pure functions on points and polylines. y points down, as on the
// sketch, so a positive angle turns clockwise on screen.

export interface Pt {
  x: number;
  y: number;
}
export type Line = readonly Pt[];

export const pt = (x: number, y: number): Pt => ({ x, y });
/** `a` moved by `k` times `v`. */
export const plus = (a: Pt, v: Pt, k = 1): Pt => ({ x: a.x + v.x * k, y: a.y + v.y * k });
export const minus = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
/** Not Math.hypot: that is several times slower, and this runs most of all while resizing. */
export const distance = (a: Pt, b: Pt) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
export const middle = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** A quarter turn clockwise on screen: the right-hand side when walking along `v`. */
export const right = (v: Pt): Pt => ({ x: -v.y, y: v.x });
/** The direction from `a` to `b`, one long. To the right when they are the same point. */
export function direction(a: Pt, b: Pt): Pt {
  const d = distance(a, b);
  return d < 1e-9 ? { x: 1, y: 0 } : { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
}
export const angleOf = (v: Pt) => Math.atan2(v.y, v.x);
export const polar = (centre: Pt, radius: number, angle: number): Pt => ({
  x: centre.x + radius * Math.cos(angle),
  y: centre.y + radius * Math.sin(angle),
});

/** A turned rectangle around a centre; `angle` in radians. */
export interface TurnedBox {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
}

export function corners(b: TurnedBox): Pt[] {
  const u = { x: Math.cos(b.angle), y: Math.sin(b.angle) };
  const v = right(u);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => plus(plus(b, u, ((i as number) * b.w) / 2), v, ((j as number) * b.h) / 2));
}

/** The part of a segment inside a box, as two fractions of its length; undefined when it misses. */
function inside(a: Pt, b: Pt, box: TurnedBox): [number, number] | undefined {
  const u = { x: Math.cos(box.angle), y: Math.sin(box.angle) };
  const v = right(u);
  const from = minus(a, box);
  const along = minus(b, a);
  let [t0, t1] = [0, 1];
  for (const [axis, half] of [
    [u, box.w / 2],
    [v, box.h / 2],
  ] as const) {
    const p = dot(from, axis);
    const d = dot(along, axis);
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) >= half) return undefined;
      continue;
    }
    const [s0, s1] = [(-half - p) / d, (half - p) / d];
    t0 = Math.max(t0, Math.min(s0, s1));
    t1 = Math.min(t1, Math.max(s0, s1));
  }
  return t1 - t0 > 1e-6 ? [t0, t1] : undefined;
}

export const crosses = (line: Line, box: TurnedBox): boolean =>
  line.some((p, i) => i > 0 && inside(line[i - 1] as Pt, p, box) !== undefined);

/** The line without the parts inside the box. A line that misses the box comes back as it is. */
export function cutOut(line: Line, box: TurnedBox): Line[] {
  if (!crosses(line, box)) return [line];
  const out: Pt[][] = [];
  let open: Pt[] = [line[0] as Pt];
  const close = () => {
    if (open.length > 1) out.push(open);
    open = [];
  };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1] as Pt, line[i] as Pt];
    const hit = inside(a, b, box);
    if (!hit) {
      open.push(b);
      continue;
    }
    const step = minus(b, a);
    if (hit[0] > 1e-6) open.push(plus(a, step, hit[0]));
    close();
    open = hit[1] < 1 - 1e-6 ? [plus(a, step, hit[1]), b] : [b];
  }
  close();
  return out;
}

/** Parallel lines at 45 degrees over the area (even-odd), `gap` apart. */
export function hatch(area: readonly Line[], gap: number, slope: 1 | -1): Line[] {
  // In turned axes the lines are horizontal: s runs along a line, t across them.
  const k = Math.SQRT1_2;
  const st = (p: Pt) =>
    slope === 1 ? pt((p.x - p.y) * k, (p.x + p.y) * k) : pt((p.x + p.y) * k, (p.y - p.x) * k);
  const back = (s: number, t: number) =>
    slope === 1 ? pt((s + t) * k, (t - s) * k) : pt((s - t) * k, (s + t) * k);
  const rings = area.map((l) => l.map(st));
  const ts = rings.flatMap((r) => r.map((p) => p.y));
  const out: Line[] = [];
  const last = Math.max(...ts);
  for (let t = (Math.floor(Math.min(...ts) / gap) + 0.5) * gap; t < last; t += gap) {
    const hits = rings
      .flatMap((r) =>
        r.flatMap((a, i) => {
          const b = r[(i + 1) % r.length] as Pt;
          return a.y <= t === b.y <= t ? [] : [a.x + ((t - a.y) / (b.y - a.y)) * (b.x - a.x)];
        }),
      )
      .sort((x, y) => x - y);
    for (let i = 0; i + 1 < hits.length; i += 2)
      out.push([back(hits[i] as number, t), back(hits[i + 1] as number, t)]);
  }
  return out;
}

/** An arc around a centre, from angle `from` over `sweep` radians. */
export function arc(centre: Pt, radius: number, from: number, sweep: number): Pt[] {
  const n = Math.max(4, Math.ceil((Math.abs(sweep) / (2 * Math.PI)) * 120));
  return Array.from({ length: n + 1 }, (_, i) => polar(centre, radius, from + (sweep * i) / n));
}

export function ellipse(centre: Pt, u: Pt, a: number, b: number): Pt[] {
  const v = right(u);
  return Array.from({ length: 120 }, (_, i) => {
    const t = (i / 120) * 2 * Math.PI;
    return plus(plus(centre, u, a * Math.cos(t)), v, b * Math.sin(t));
  });
}

/** The line moved sideways (positive = right), with sharp corners except at very sharp bends. */
export function offset(line: Line, by: number): Pt[] {
  const dirs = line.slice(1).map((p, i) => direction(line[i] as Pt, p));
  return line.map((p, i) => {
    const a = dirs[i - 1] ?? (dirs[i] as Pt);
    const b = dirs[i] ?? (dirs[i - 1] as Pt);
    const sum = right(plus(a, b));
    const n = direction(pt(0, 0), sum);
    const cos = dot(n, right(a));
    return plus(p, n, by / Math.max(cos, 0.35));
  });
}

/** The point at a fraction of the line's length, with the direction there. */
export function along(line: Line, fraction: number): { p: Pt; dir: Pt } {
  const total = lengthOf(line);
  let rest = fraction * total;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1] as Pt, line[i] as Pt];
    const d = distance(a, b);
    if (d > 0 && (rest <= d || i === line.length - 1))
      return { p: plus(a, minus(b, a), rest / d), dir: direction(a, b) };
    rest -= d;
  }
  return { p: line[0] as Pt, dir: pt(1, 0) };
}

export const lengthOf = (line: Line) =>
  line.reduce((sum, p, i) => sum + (i ? distance(line[i - 1] as Pt, p) : 0), 0);

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}
export function boundsOf(points: Line): Bounds {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function toEdge(area: Line, p: Pt): number {
  let best = Infinity;
  area.forEach((a, i) => {
    const b = area[(i + 1) % area.length] as Pt;
    const d = minus(b, a);
    const t = Math.max(0, Math.min(1, dot(minus(p, a), d) / (dot(d, d) || 1)));
    best = Math.min(best, distance(p, plus(a, d, t)));
  });
  return best;
}

function contains(area: Line, p: Pt): boolean {
  let odd = false;
  area.forEach((a, i) => {
    const b = area[(i + 1) % area.length] as Pt;
    if (a.y <= p.y !== b.y <= p.y && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x)) odd = !odd;
  });
  return odd;
}

/** Where a label goes in an area: the centre of gravity, or the roomiest place when that is outside it. */
export function labelPoint(area: Line): Pt {
  let [sum, x, y] = [0, 0, 0];
  const o = area[0] as Pt;
  area.forEach((p, i) => {
    const [a, b] = [minus(p, o), minus(area[(i + 1) % area.length] as Pt, o)];
    const cross = a.x * b.y - b.x * a.y;
    sum += cross;
    x += (a.x + b.x) * cross;
    y += (a.y + b.y) * cross;
  });
  const box = boundsOf(area);
  if (Math.abs(sum) < 1e-9) return pt(box.x + box.w / 2, box.y + box.h / 2);
  const centre = pt(o.x + x / (3 * sum), o.y + y / (3 * sum));
  let best = { p: centre, d: contains(area, centre) ? toEdge(area, centre) : -1 };
  const roomy = best.d;
  // No place has more room than half the box, so this centre is certainly not tight (see below).
  if (roomy >= Math.min(box.w, box.h) / 4) return centre;
  for (let i = 1; i < 24; i++)
    for (let j = 1; j < 24; j++) {
      const p = pt(box.x + (box.w * i) / 24, box.y + (box.h * j) / 24);
      const d = contains(area, p) ? toEdge(area, p) : -1;
      if (d > best.d) best = { p, d };
    }
  // The centre of gravity unless it is a tight spot.
  return roomy >= best.d * 0.5 ? centre : best.p;
}

/** Where a ray from `from` last meets the outline; `from` itself when it never does. */
export function outlineAt(area: Line, from: Pt, dir: Pt): Pt {
  let far = -Infinity;
  area.forEach((a, i) => {
    const d = minus(area[(i + 1) % area.length] as Pt, a);
    const det = dir.x * d.y - dir.y * d.x;
    if (Math.abs(det) < 1e-12) return;
    const w = minus(a, from);
    const t = (w.x * d.y - w.y * d.x) / det;
    const s = (w.x * dir.y - w.y * dir.x) / det;
    if (t > 0 && s >= 0 && s <= 1) far = Math.max(far, t);
  });
  return far === -Infinity ? from : plus(from, dir, far);
}

/** The circle through three points; undefined when they are on one line. */
export function circleThrough(a: Pt, b: Pt, c: Pt): { centre: Pt; radius: number } | undefined {
  const [p, q] = [minus(b, a), minus(c, a)];
  const det = 2 * (p.x * q.y - p.y * q.x);
  if (Math.abs(det) < 1e-3 * (dot(p, p) + dot(q, q))) return undefined;
  const [pp, qq] = [dot(p, p), dot(q, q)];
  const r = pt((q.y * pp - p.y * qq) / det, (p.x * qq - q.x * pp) / det);
  return { centre: plus(a, r), radius: Math.hypot(r.x, r.y) };
}

/**
 * A curve that came as a few straight pieces, with points added so that it looks round. Corners and
 * straight parts stay as they are.
 */
export function rounded(line: Line): Line {
  let out = line;
  for (let round = 0; round < 2; round++) {
    const turns = out.map((p, i) => {
      const [a, b] = [out[i - 1], out[i + 1]];
      if (!a || !b) return undefined;
      const [u, v] = [direction(a, p), direction(p, b)];
      return Math.atan2(u.x * v.y - u.y * v.x, dot(u, v));
    });
    const next: Pt[] = [out[0] as Pt];
    for (let i = 1; i < out.length; i++) {
      const [a, b] = [out[i - 1] as Pt, out[i] as Pt];
      const t0 = turns[i - 1] ?? turns[i] ?? 0;
      const t1 = turns[i] ?? turns[i - 1] ?? 0;
      const turn = (t0 + t1) / 2;
      const curve = t0 * t1 > 0 && Math.max(Math.abs(t0), Math.abs(t1)) < 0.5 && Math.abs(t0 - t1) < 0.1;
      // The middle of the arc lies outside the chord, on the side away from the turn.
      if (curve)
        next.push(plus(middle(a, b), right(direction(a, b)), (-distance(a, b) / 2) * Math.tan(turn / 4)));
      next.push(b);
    }
    out = next;
  }
  return out;
}

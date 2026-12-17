// The lines of a graphic, without its texts (plan 5, stage 5.2). Two sources:
// - ours: everything the draw rule fixes completely (plain lines and areas, circles, rectangles, range
//   fans, corridors) and the graphics for which the library needs other points than the standard
//   gives, leaves something out, or draws it unlike the template (list in docs/phase5/graphics-rules.md);
// - mil-sym-ts: the lines with teeth, waves, wire and battlements, and a part of the mission tasks.
// All coordinates are in drawing units: a label is 10 units high, so marks grow with the label size.
import {
  angleOf,
  arc,
  circleThrough,
  direction,
  distance,
  dot,
  ellipse,
  labelPoint,
  middle,
  minus,
  offset,
  plus,
  polar,
  pt,
  right,
  rounded,
  type Line,
  type Pt,
} from './graphicGeometry';
import { graphicOf } from './graphics';
import { UNITS_PER_LABEL } from './graphicUnits';

export const LINE_WIDTH = UNITS_PER_LABEL / 6;

export interface Shape {
  lines: Line[];
  closed?: boolean;
  /** 'ink' = the colour of the graphic. */
  fill?: string;
  fillOpacity?: number;
  /** Missing = the colour of the graphic. */
  stroke?: string | null;
  width?: number;
  dashed?: boolean;
}

/** What the library draws: the same shapes, in the drawing units the points are given in. */
export type LibraryShapes = (entity: string, points: Line, planned: boolean) => Shape[];

/** An open arrowhead at `tip`, for a line that arrives along `dir`. */
const openHead = (tip: Pt, dir: Pt, size = 9): Shape => ({
  lines: [[headCorner(tip, dir, size, 1), tip, headCorner(tip, dir, size, -1)]],
});
const headCorner = (tip: Pt, dir: Pt, size: number, side: number) =>
  plus(plus(tip, dir, -size * 0.85), right(dir), side * size * 0.6);
const filledHead = (tip: Pt, dir: Pt, size = 9): Shape => ({
  lines: [
    [
      tip,
      plus(plus(tip, dir, -size), right(dir), size * 0.45),
      plus(plus(tip, dir, -size), right(dir), -size * 0.45),
    ],
  ],
  closed: true,
  fill: 'ink',
  stroke: null,
});
/** Points given as "along the arrow from its tip, and to its right". */
const frameAt = (o: Pt, dir: Pt) => (x: number, y: number) => plus(plus(o, dir, x), right(dir), y);

/** A zigzag from `from` to `to`, with its points `size` to either side. */
function zigzag(from: Pt, to: Pt, size: number, step = 5): Pt[] {
  const n = Math.max(4, Math.round(distance(from, to) / step));
  const at = frameAt(from, direction(from, to));
  const d = distance(from, to) / n;
  return [from, ...Array.from({ length: n }, (_, i) => at((i + 0.5) * d, i % 2 ? size : -size)), to];
}
/** An arrow with one jag halfway, as a flash of lightning. The jag starts on the side of `outward`. */
function flash(from: Pt, tip: Pt, outward: Pt): Shape[] {
  const dir = direction(from, tip);
  const side = Math.sign(dot(outward, right(dir))) || 1;
  const size = Math.min(14, distance(from, tip) * 0.35);
  const at = frameAt(middle(from, tip), dir);
  return [
    { lines: [[from, at(size * 0.28, side * size * 0.45), at(-size * 0.28, -side * size * 0.45), tip]] },
    filledHead(tip, dir, 11),
  ];
}

/** The outline of a fortified area: battlements that stand out from its sides. */
function battlements(area: Line): Pt[] {
  const next = (i: number) => area[(i + 1) % area.length] as Pt;
  const turn = area.reduce((sum, q, i) => sum + q.x * next(i).y - next(i).x * q.y, 0);
  // Clockwise on screen, the outside is on the left.
  const out = turn > 0 ? -1 : 1;
  return area.flatMap((q, i) => {
    const length = distance(q, next(i));
    const n = Math.max(1, Math.round(length / 24));
    const step = length / n;
    const height = out * Math.min(9, step * 0.4);
    const at = frameAt(q, direction(q, next(i)));
    return [
      q,
      ...Array.from({ length: n }, (_, j) => {
        const [from, to] = [(j + 0.25) * step, (j + 0.75) * step];
        return [at(from, 0), at(from, height), at(to, height), at(to, 0)];
      }).flat(),
    ];
  });
}

const circle = (centre: Pt, radius: number): Shape => ({
  lines: [ellipse(centre, pt(1, 0), radius, radius)],
  closed: true,
});
/** How far `p` is from the line through `o` along `dir`; never nothing, so that a shape stays visible. */
const sideways = (o: Pt, dir: Pt, p: Pt) => Math.max(0.5, Math.abs(dot(minus(p, o), right(dir))));

export function rectangleOf(rule: string, p: Line): Pt[] {
  const [a, b, c] = p as [Pt, Pt, Pt];
  const dir = direction(a, b);
  const half = sideways(a, dir, c);
  // `rectangle`: a and b are the middles of two sides. `turnedRectangle`: a is the centre.
  const start = rule === 'rectangle' ? a : plus(a, minus(b, a), -1);
  const n = right(dir);
  return [plus(start, n, -half), plus(b, n, -half), plus(b, n, half), plus(start, n, half)];
}

/** One part of a sector range fan, between its own limits: inner and outer range. */
export interface Band {
  from: number;
  sweep: number;
  inner: number;
  outer: number;
}
export function bandsOf(p: Line): Band[] {
  const centre = p[0] as Pt;
  const out: Band[] = [];
  for (let i = 2; i + 1 < p.length; i += 2) {
    const [l, r] = [minus(p[i] as Pt, centre), minus(p[i + 1] as Pt, centre)];
    const turn = angleOf(r) - angleOf(l);
    out.push({
      from: angleOf(l),
      sweep: ((turn % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI),
      inner: out.at(-1)?.outer ?? 0,
      outer: Math.hypot(l.x, l.y),
    });
  }
  return out;
}
const bandShape = (centre: Pt, b: Band): Shape => ({
  lines: [
    [
      ...arc(centre, b.outer, b.from, b.sweep),
      ...(b.inner > 0 ? arc(centre, b.inner, b.from + b.sweep, -b.sweep) : [centre]),
    ],
  ],
  closed: true,
});

/** The colours that the standard prints for a few graphics, whatever the identity. */
const PRINTED: Readonly<Record<string, Partial<Shape>>> = {
  '200101': { stroke: '#FF9B00', fill: '#FF9B00', fillOpacity: 0.25 },
  '200201': { stroke: '#557788', fill: '#557788', fillOpacity: 0.25 },
  '200202': { stroke: '#557788', fill: '#557788', fillOpacity: 0.25 },
  '200600': { stroke: '#FFFFFF', fill: '#557788', fillOpacity: 0.35 },
  '200700': { stroke: '#338888', fill: '#338888', fillOpacity: 0.78 },
};

/** Lines with marks along them: the library's. Every other line is drawn straight through its points. */
const DECORATED_LINES: ReadonlySet<string> = new Set(
  (
    '140100 282003 290100 290201 290202 290203 290301 290302 290303 290304 290305 290306 290307 290308 ' +
    '290309 290900'
  ).split(' '),
);
const DECORATED_AREAS: ReadonlySet<string> = new Set(
  '151000 151203 151800 270100 270200 270300 270400 270801'.split(' '),
);

/** An area with marks along its sides: the library's. */
export const isDecoratedArea = (entity: string) => DECORATED_AREAS.has(entity);

/** How the traffic goes on a supply route: the arrows beside it, nearest first. */
const TRAFFIC_ARROWS: Readonly<Record<string, 'one' | 'two' | 'alternating'>> = {
  '330301': 'one',
  '330302': 'two',
  '330303': 'alternating',
  '330401': 'one',
  '330402': 'two',
  '330403': 'alternating',
  '330501': 'one',
  '330502': 'alternating',
};
/** A traffic arrow lies this far from its route, on the left; a second one twice as far. */
export const TRAFFIC = 5.5;
function trafficArrows(route: Line, kind: 'one' | 'two' | 'alternating'): Shape[] {
  return route.slice(1).flatMap((to, i) => {
    const from = route[i] as Pt;
    const length = distance(from, to);
    const size = Math.min(7, length * 0.3);
    const dir = direction(from, to);
    const back = plus(pt(0, 0), dir, -1);
    const at = frameAt(from, dir);
    const arrow = (y: number, ends: 'forward' | 'backward' | 'both'): Shape[] => {
      const [p, q] = [at(length * 0.12, -y), at(length * 0.88, -y)];
      return [
        {
          lines: [
            [
              ends === 'forward' ? p : plus(p, dir, size * 0.8),
              ends === 'backward' ? q : plus(q, dir, -size * 0.8),
            ],
          ],
        },
        ...(ends === 'backward' ? [] : [filledHead(q, dir, size)]),
        ...(ends === 'forward' ? [] : [filledHead(p, back, size)]),
      ];
    };
    if (kind === 'one') return arrow(TRAFFIC, 'forward');
    if (kind === 'alternating') return arrow(TRAFFIC, 'both');
    return [...arrow(TRAFFIC, 'backward'), ...arrow(TRAFFIC * 2, 'forward')];
  });
}

const DEGREE = Math.PI / 180;
/** Where the letter stands on a circle task, in degrees clockwise from its start (the second point). */
export const circleLetterAt = (entity: string) => (entity === '343200' || entity === '343400' ? 228 : 180);
/** The places of the triangles, likewise; the letter of 341500, 342600 and 342700 stands in one of them. */
const NOTCHES = [38, 90, 140, 180, 220, 258, 296];
const SPIKES = [18, 54, 90, 126, 162, 198, 258, 292];

/** The tasks that are a circle with an opening of 30 degrees after the last part, clockwise from its start. */
function circleTask(entity: string, centre: Pt, start: Pt): Shape[] {
  const r = distance(centre, start);
  const from = angleOf(minus(start, centre));
  const on = (degrees: number, radius = r) => polar(centre, radius, from + degrees * DEGREE);
  const end = on(330);
  // The way an arrowhead points: along the circle, at the middle of its own length.
  const size = Math.min(13, r * 0.6);
  const lean = (size / 2 / Math.max(r, 1)) * (180 / Math.PI);
  const onward = (degrees: number, way: 1 | -1) =>
    plus(pt(0, 0), right(minus(on(degrees - way * lean), centre)), way / Math.max(r, 1e-9));
  const ring: Shape = { lines: [arc(centre, r, from, 330 * DEGREE)] };
  const triangles = (places: readonly number[], height: number, base: number): Shape[] => {
    const half = (base / 2 / Math.max(r, 1)) * (180 / Math.PI);
    return places.map((a) => ({ lines: [[on(a - half), on(a, r + height), on(a + half)]] }));
  };
  switch (entity) {
    case '151205': {
      // The ticks are as long as the letter is high, and as far apart.
      const n = Math.max(8, Math.round((2 * Math.PI * r * (310 / 360)) / UNITS_PER_LABEL));
      const ticks = Array.from({ length: n + 1 }, (_, i) => (310 * i) / n);
      return [
        ring,
        { lines: ticks.map((a) => [on(a), on(a, r + UNITS_PER_LABEL)]) },
        openHead(end, onward(330, 1), size),
      ];
    }
    case '341500':
    case '342600':
    case '342700': {
      const height = Math.min(16, r * 0.3);
      // Two letters take more room than one, so their triangle is larger.
      const deep = entity === '341500' ? height : Math.min(20, r * 0.5);
      return [
        ring,
        ...triangles(NOTCHES.filter((a) => a !== 180), -height, height * 1.1),
        ...triangles([180], -deep, deep * 1.1),
        openHead(end, onward(330, 1), size),
      ];
    }
    case '341700': {
      // A cross on the end of the circle.
      const at = frameAt(end, onward(330, 1));
      const k = size * 0.5;
      return [ring, { lines: [[at(-k, -k), at(k, k)]] }, { lines: [[at(-k, k), at(k, -k)]] }];
    }
    case '343200':
      return [ring, filledHead(start, onward(0, -1), size), filledHead(end, onward(330, 1), size)];
    case '343400': {
      const height = Math.min(18, r * 0.36);
      return [ring, ...triangles(SPIKES, height, height * 1.35), filledHead(end, onward(330, 1), size)];
    }
    case '343900':
      return [ring, openHead(start, onward(0, -1), size), openHead(end, onward(330, 1), size)];
    default:
      return [ring, openHead(end, onward(330, 1), size)];
  }
}

/** Half the passage between the body lines of an arrow with text inside. */
const BODY = 8;
/** The length of the box at the rear of Follow and Assume/Support, for a text of this width. */
const boxLength = (textWidth: number) => Math.max(16, textWidth + 8);

/** Our own drawing, or undefined when the library draws it. */
function own(entity: string, rule: string, p: Line, labelWidth: number): Shape[] | undefined {
  const [a, b, c, d] = p as [Pt, Pt, Pt, Pt];
  switch (rule) {
    case 'line': {
      if (DECORATED_LINES.has(entity)) return undefined;
      const line: Shape = { lines: [p] };
      if (entity === '110500') {
        const radius = starRadius(labelWidth);
        return [line, ...endsOf(p).map(({ p: end, out }) => star(plus(end, out, radius), radius))];
      }
      if (entity === '142100') {
        const forks = endsOf(p).flatMap(({ p: end, out }) => {
          const at = frameAt(end, out);
          return [[at(12, -8), end, at(12, 8)]];
        });
        return [line, { lines: forks }];
      }
      if (entity === '280100') {
        // One tooth of a fixed size, at the first point.
        const size = Math.min(1, distance(a, b) / 30);
        const at = frameAt(a, direction(a, b));
        return [{ lines: [[a, at(9 * size, -20 * size), at(18 * size, 0), ...p.slice(1)]] }];
      }
      const traffic = TRAFFIC_ARROWS[entity];
      if (traffic) return [line, ...trafficArrows(p, traffic)];
      return [line];
    }
    case 'area':
    case 'areaUpTo6': {
      if (entity === '151000') return [{ lines: [battlements(p)], closed: true }];
      if (DECORATED_AREAS.has(entity)) return undefined;
      const area: Shape = { lines: [p], closed: true };
      if (entity !== '120400') return [area];
      // The runways of an airfield zone.
      const o = labelPoint(p);
      return [
        area,
        { lines: [[plus(o, pt(-14, 0)), plus(o, pt(14, 0))]] },
        { lines: [[plus(o, pt(-11, 7)), plus(o, pt(11, -7))]] },
      ];
    }
    case 'twoAreas':
      return [0, 1].map((half) => ({
        lines: [p.slice((half * p.length) / 2, ((half + 1) * p.length) / 2)],
        closed: true,
      }));
    case 'bearing':
      return [{ lines: [p] }];
    case 'span': {
      const at = frameAt(a, direction(a, b));
      const length = distance(a, b);
      if (entity === '218400') {
        // Only the length varies: the two legs that lean back over the line keep their size.
        const k = Math.min(1, length / 80);
        return [{ lines: [[at(24 * k, -20 * k), a, b, at(length - 24 * k, 20 * k)]] }];
      }
      if (!entity.startsWith('2407')) return undefined;
      // A linear target, with a bar of two letters high at each end.
      return [{ lines: [p, [at(0, -10), at(0, 10)], [at(length, -10), at(length, 10)]] }];
    }
    case 'corners': {
      // A bracket behind its two front corners, on the right of points 1 to 2. Only its length varies.
      const depth = Math.min(30, distance(a, b) / 2);
      const back = right(direction(a, b));
      return [{ lines: [[plus(a, back, depth), a, b, plus(b, back, depth)]] }];
    }
    case 'circle':
      return [circle(a, distance(a, b))];
    case 'rangeCircles':
    case 'safeDistance':
      return p.slice(1).map((q) => circle(a, distance(a, q)));
    case 'ellipse': {
      const u = direction(a, b);
      return [
        { lines: [ellipse(a, u, distance(a, b), sideways(a, u, c))], closed: true, ...PRINTED[entity] },
      ];
    }
    case 'rectangle':
    case 'turnedRectangle': {
      const box = rectangleOf(rule, p);
      const shape: Shape = { lines: [box], closed: true, ...PRINTED[entity] };
      if (entity !== '240804') return [shape];
      const at = frameAt(labelPoint(box), direction(a, b));
      return [shape, { lines: [[at(-11, 0), at(11, 0)]] }, { lines: [[at(0, -11), at(0, 11)]] }];
    }
    case 'radarSearch': {
      const [axis, corner] = [minus(b, a), minus(c, a)];
      const half = Math.abs(Math.atan2(axis.x * corner.y - axis.y * corner.x, dot(axis, corner)));
      const [r1, r2] = [distance(a, c), distance(a, b)];
      const band = {
        from: angleOf(axis) - half,
        sweep: 2 * half,
        inner: Math.min(r1, r2),
        outer: Math.max(r1, r2),
      };
      return [{ ...bandShape(a, band), ...PRINTED[entity] }];
    }
    case 'rangeSectors': {
      const dir = direction(a, b);
      return [...bandsOf(p).map((band) => bandShape(a, band)), { lines: [[a, b]] }, filledHead(b, dir)];
    }
    case 'corridor': {
      const route = p.slice(0, -1);
      const [from, to] = [route.at(-2) as Pt, route.at(-1) as Pt];
      const half = sideways(from, direction(from, to), p.at(-1) as Pt);
      return [{ lines: [offset(route, half), offset(route, -half)] }];
    }
    case 'contain': {
      const o = middle(a, b);
      const r = distance(a, b) / 2;
      const from = angleOf(minus(a, o));
      // Walking from the first point to the second, the arc is on the right.
      // An odd number of steps, so that the letter in the middle has no tooth.
      const steps = Math.min(15, Math.max(5, Math.round((Math.PI * r) / 14 / 2) * 2 + 1));
      const teeth = Array.from({ length: steps + 1 }, (_, i) => {
        const at = from - (Math.PI * i) / steps;
        return [polar(o, r, at), polar(o, r * 0.72, at)];
      });
      return [{ lines: [arc(o, r, from, -Math.PI)] }, ...teeth.map((tooth) => ({ lines: [tooth] }))];
    }
    case 'circleTask':
      return circleTask(entity, a, b);
    case 'arrowLine': {
      const dir = direction(p[1] as Pt, a);
      if (entity === '140602') {
        const tip = frameAt(a, dir);
        return [
          { lines: [[tip(-6, 0), ...p.slice(1)]] },
          { lines: [[a, tip(-12, 11), tip(-12, 5.5), tip(-6, 0), tip(-12, -5.5), tip(-12, -11)]], closed: true },
        ];
      }
      if (entity !== '140605') return undefined;
      const inner = plus(a, dir, -7);
      return [
        { lines: [[inner, ...p.slice(1)]] },
        openHead(inner, dir, 11),
        { ...openHead(a, dir, 19), dashed: true },
      ];
    }
    case 'twoArrowsFromPoint':
      if (entity !== '152200') return undefined;
      return [...flash(a, b, minus(b, c)), ...flash(a, c, minus(c, b))];
    case 'opening': {
      if (!entity.startsWith('2706')) return undefined;
      // The rear is as wide as the opening, and at right angles to the two arrows.
      const u = direction(a, b);
      const v = plus(minus(c, a), u, -dot(minus(c, a), u));
      const [rearA, rearB] = [plus(a, v), plus(b, v)];
      const dir = direction(v, pt(0, 0));
      const heads = [filledHead(a, dir, 12), filledHead(b, dir, 12)];
      if (entity === '270601') return [{ lines: [[a, rearA, rearB, b]] }, ...heads];
      if (entity === '270602')
        return [{ lines: [[a, ...zigzag(rearA, rearB, 5), b]] }, ...heads];
      const gap = Math.min(5, distance(a, b) / 4);
      const at = frameAt(middle(rearA, rearB), u);
      return [
        { lines: [[a, rearA, at(-gap, 0)], [at(gap, 0), rearB, b]] },
        { lines: [[at(-gap, -5), at(-gap, 5)], [at(gap, -5), at(gap, 5)]] },
        ...heads,
      ];
    }
    case 'lane': {
      if (entity !== '271204') return undefined;
      // Two lanes of the same length and width that cross in the middle.
      const o = middle(a, b);
      const dir = direction(a, b);
      const long = distance(a, b) / 2;
      const half = sideways(a, dir, c);
      // Mirrored, as in the template: both lanes are equally steep when the first one leans as it does there.
      return [0, -74].map((turn) => {
        const at = frameAt(o, polar(pt(0, 0), 1, angleOf(dir) + turn * DEGREE));
        return { lines: [half, -half].map((y) => [at(-long, y), at(long, y)]) };
      });
    }
    case 'ford': {
      if (entity !== '271600') return undefined;
      const dir = direction(a, b);
      const width = dot(minus(c, a), right(dir));
      const o = middle(a, b);
      // It sticks out by a quarter of the width of the ford, and has seven bends whatever that is.
      const side = Math.sign(width) || 1;
      const out = side * Math.max(6, Math.abs(width) * 0.28);
      const total = Math.abs(width + 2 * out);
      const n = right(dir);
      return [
        { lines: [[a, b], [plus(a, n, width), plus(b, n, width)]], dashed: true },
        { lines: [zigzag(plus(o, n, -out), plus(o, n, width + out), total * 0.085, total / 7)], dashed: false },
      ];
    }
    case 'gap': {
      // A bridge or crossing: each side ends in two lines that lean away from the other side.
      const side = (q: Pt, r: Pt, away: Pt) => {
        const u = direction(q, r);
        const outward = plus(away, u, -dot(away, u));
        const lean = direction(pt(0, 0), outward);
        const size = Math.min(8, Math.max(2, distance(q, r) * 0.4));
        return [plus(plus(q, u, -size), lean, size), q, r, plus(plus(r, u, size), lean, size)];
      };
      const across = minus(middle(a, b), middle(c, d));
      return [{ lines: [side(a, b, across), side(c, d, minus(pt(0, 0), across))] }];
    }
    case 'turn': {
      // A quarter of a circle from the second point to the first, on the side of the third.
      const u = direction(b, a);
      const side = Math.sign(dot(minus(c, b), right(u))) || 1;
      const half = distance(a, b) / 2;
      const o = plus(middle(a, b), right(u), -side * half);
      const path = [...arc(o, half * Math.SQRT2, angleOf(minus(b, o)), (-side * Math.PI) / 2).slice(0, -1), a];
      const size = Math.min(14, half);
      const neck = path.findLast((q) => distance(q, a) >= size) ?? b;
      return [{ lines: [path] }, filledHead(a, direction(neck, a), size)];
    }
    case 'pursuit': {
      const o = middle(b, c);
      const u = direction(b, c);
      // The half circle goes on in the direction of the line, and comes back to the bar.
      const ahead = dot(minus(b, a), right(u)) >= 0 ? 1 : -1;
      const path = arc(o, distance(b, c) / 2, angleOf(minus(b, o)), ahead * -Math.PI);
      const back = plus(pt(0, 0), right(u), -ahead);
      const bar = Math.min(14, distance(b, c) * 0.4);
      return [
        { lines: [[a, ...path.slice(0, -1), c]] },
        openHead(c, back, 11),
        { lines: [[plus(c, u, -bar), plus(c, u, bar)]] },
      ];
    }

    case 'circleAndArrow': {
      const r = distance(a, b);
      const round = circleThrough(a, c, d);
      let path: Line = [plus(a, direction(a, c), r), c, d];
      if (round) {
        const turn = (from: Pt, to: Pt) =>
          angleOf(minus(to, round.centre)) - angleOf(minus(from, round.centre));
        const full = 2 * Math.PI;
        const pos = (x: number) => ((x % full) + full) % full;
        // The way round that passes the third point before the fourth.
        const sweep = pos(turn(a, c)) < pos(turn(a, d)) ? pos(turn(a, d)) : pos(turn(a, d)) - full;
        const whole = arc(round.centre, round.radius, angleOf(minus(a, round.centre)), sweep);
        const start = whole.findIndex((q) => distance(q, a) >= r);
        const first = whole[start];
        if (first) path = [plus(a, direction(a, first), r), ...whole.slice(start)];
      }
      const before = path.at(-2) as Pt;
      return [circle(a, r), { lines: [path] }, openHead(d, direction(before, d))];
    }
    case 'envelopment': {
      const o = middle(b, c);
      const from = angleOf(minus(b, o));
      const side = Math.sign(dot(minus(d, b), right(direction(b, c)))) || 1;
      // Clockwise from b passes on the left of b → c.
      const path = arc(o, distance(b, c) / 2, from, side > 0 ? -Math.PI : Math.PI);
      const end = path.at(-1) as Pt;
      return [{ lines: [[a, ...path]] }, filledHead(end, direction(path.at(-4) as Pt, end))];
    }
    case 'escort': {
      const u = direction(b, c);
      const corner = (q: Pt) => plus(a, u, dot(minus(q, a), u));
      return [{ lines: [[b, corner(b), corner(c), c]] }];
    }
    case 'tripWire': {
      const size = distance(a, b);
      const f = frameAt(a, direction(a, b));
      const at = (x: number, y: number) => f(x * size, y * size);
      const bend = Array.from({ length: 13 }, (_, i) => {
        const t = ((i / 12) * Math.PI) / 2;
        return at(0.55 * (1 - Math.cos(t)), 0.65 + 0.55 * Math.sin(t));
      });
      return [
        { lines: [[at(-0.9, 0), b]] },
        { lines: [[at(0, -1), ...bend]] },
        { lines: [[at(-0.5, -0.63), at(0.5, -0.63)]] },
      ];
    }
    case 'arrow': {
      const dir = direction(b, a);
      const tip = frameAt(a, dir);
      const rear = frameAt(b, dir);
      if (entity === '330100') {
        return [
          {
            lines: [
              [
                a,
                tip(-14, 14),
                tip(-14, BODY),
                rear(0, BODY),
                rear(0, -BODY),
                tip(-14, -BODY),
                tip(-14, -14),
              ],
            ],
            closed: true,
          },
        ];
      }
      if (entity === '330200') {
        return [
          { lines: [[tip(-14, BODY), rear(0, BODY), rear(0, -BODY), tip(-14, -BODY)]], closed: true },
          { lines: [[tip(-14, 0), tip(0, 13), tip(0, -13)]], closed: true },
        ];
      }
      if (entity === '270503') {
        // The jag takes up almost half of the arrow, up to a height of 4 letters on either side.
        const h = Math.min(40, distance(a, b) * 0.17);
        const at = frameAt(middle(a, b), dir);
        const jag = [at(-1.4 * h, 0), at(-0.9 * h, h), at(0, -h), at(0.9 * h, h), at(1.4 * h, 0)];
        return [{ lines: [[b, ...jag, a]] }, openHead(a, dir, 1.5 * h)];
      }
      const n = boxLength(labelWidth);
      if (entity === '341200') {
        return [
          {
            lines: [[rear(0, -BODY), rear(n, -BODY), rear(n + 8, 0), rear(n, BODY), rear(0, BODY)]],
            closed: true,
          },
          { lines: [[rear(n + 8, 0), tip(-6, 0)]], dashed: true },
          {
            lines: [[a, tip(-15, 13), tip(-15, 7.8), tip(-6, 0), tip(-15, -7.8), tip(-15, -13)]],
            closed: true,
          },
        ];
      }
      if (entity === '341300') {
        return [
          {
            lines: [
              [rear(0, -BODY), rear(n, -BODY), rear(n + 8, 0), rear(n, BODY), rear(0, BODY), rear(6, 0)],
            ],
            closed: true,
          },
          { lines: [[rear(n + 8, 0), tip(-10, 0)]] },
          filledHead(a, dir, 16),
        ];
      }
      if (entity === '343100') {
        return [
          { lines: [[rear(11, 0), a]] },
          openHead(a, dir, 14),
          { lines: [[rear(0, -10), rear(11, 0), rear(0, 10)]], dashed: true },
        ];
      }
      return undefined;
    }
    default:
      return undefined;
  }
}

/** The ends of a line, with the direction that points away from it. */
export const endsOf = (line: Line) => [
  { p: line[0] as Pt, out: direction(line[1] as Pt, line[0] as Pt) },
  { p: line.at(-1) as Pt, out: direction(line.at(-2) as Pt, line.at(-1) as Pt) },
];

const starRadius = (labelWidth: number) => Math.max(18, labelWidth / 0.85 + 6);
const star = (centre: Pt, radius: number): Shape => ({
  lines: [
    Array.from({ length: 10 }, (_, i) =>
      polar(centre, i % 2 ? radius * 0.48 : radius, -Math.PI / 2 + (i * Math.PI) / 5),
    ),
  ],
  closed: true,
});
/** The centres of the stars at the ends of a decision line. */
export const starCentres = (line: Line, labelWidth: number) =>
  endsOf(line).map(({ p, out }) => plus(p, out, starRadius(labelWidth)));

/** The rules whose curves come from the library as a few straight pieces. */
const CURVED: ReadonlySet<string> = new Set([
  'hook',
  'relief',
  'demonstration',
  'sidestep',
  'arrowFromLine',
]);

function fromLibrary(
  entity: string,
  rule: string,
  p: Line,
  planned: boolean,
  library: LibraryShapes,
): Shape[] {
  const round = (shapes: Shape[]) =>
    CURVED.has(rule) || entity === '290400'
      ? shapes.map((s) => ({ ...s, lines: s.lines.map(rounded) }))
      : shapes;
  // The library has only a fixed, small bend for these two; the standard's shape is that of Retire.
  if (entity === '342400' || entity === '342500') return round(library('342000', p, planned));
  // The library's longest arrow starts at its first point, the standard's at the second.
  if (entity === '270502') {
    const [a, b, c] = p as [Pt, Pt, Pt];
    return library(entity, [b, a, c], planned);
  }
  // The library gives this code to another symbol. The standard's is the open arrow of a Supporting Attack.
  if (entity === '152300') return library('151404', p, planned);
  // The half circle of a mine cluster is on the right, walking from the first point to the second.
  if (entity === '290400') return round(library(entity, [...p].reverse(), planned));
  // Feint: an axis of advance behind a dashed arrowhead, whose tip is the first point.
  if (rule === 'axis' && ['151406', '340700', '342900'].includes(entity)) {
    const [a, b] = p as [Pt, Pt];
    const back = p.at(-1) as Pt;
    const dir = direction(b, a);
    const at = frameAt(a, dir);
    const half = sideways(a, dir, back);
    const depth = Math.max(1, dot(minus(a, back), dir));
    if (entity === '151406') {
      const gap = Math.max(7, depth * 0.2);
      return [
        ...library('151404', [plus(a, dir, -gap), ...p.slice(1, -1), plus(back, dir, -gap)], planned),
        { lines: [[at(-depth * 1.25, half * 1.25), a, at(-depth * 1.25, -half * 1.25)]], dashed: true },
      ];
    }
    if (entity === '340700') {
      // A counter-attack behind a bracket, with a small arrow from the bracket to the first point.
      const bar = -depth * 0.32;
      const end = -depth * 0.77;
      return [
        ...library('340600', [at(-depth * 0.59, 0), ...p.slice(1)], planned),
        {
          lines: [[at(end, half * 1.5), at(bar, half), at(bar, -half), at(end, -half * 1.5)], [at(bar, 0), a]],
          dashed: true,
        },
        filledHead(a, dir, Math.min(9, depth * 0.25)),
      ];
    }
    // Advance to Contact: two flashes that go forward from the sides of the arrowhead.
    const length = Math.max(30, half * 2.6);
    const flashes = [1, -1].flatMap((side) => {
      const from = at(-depth * 0.4, side * (half * 0.55 + 5));
      const u = plus(plus(pt(0, 0), dir, 0.8), right(dir), side * 0.6);
      return flash(from, plus(from, u, length), plus(pt(0, 0), right(dir), side));
    });
    return [...library('151404', p, planned), ...flashes];
  }
  return round(library(entity, p, planned));
}

/** Areas filled with lines: the colour (missing = the graphic's own), and the distance between the lines. */
const HATCHED: Readonly<Record<string, { gap: number; stroke?: string; cross?: true }>> = {
  '151100': { gap: 7 },
  '152400': { gap: 5, stroke: '#808080' },
  '152500': { gap: 5, stroke: '#808080', cross: true },
  '172000': { gap: 5, stroke: '#808080' },
  '240301': { gap: 5, stroke: '#808080' },
  '240302': { gap: 5, stroke: '#808080' },
  '240303': { gap: 5, stroke: '#808080' },
  '270400': { gap: 5 },
  // Contaminated areas are hatched in yellow (8.1.4).
  '271700': { gap: 6, stroke: '#FFE600' },
  '271701': { gap: 6, stroke: '#FFE600' },
  '271800': { gap: 6, stroke: '#FFE600' },
  '271801': { gap: 6, stroke: '#FFE600' },
  '271900': { gap: 6, stroke: '#FFE600' },
  '272000': { gap: 6, stroke: '#FFE600' },
  '272001': { gap: 6, stroke: '#FFE600' },
};
export const hatchingOf = (entity: string) => HATCHED[entity];

export function ruleName(entity: string): string {
  const rule = graphicOf(entity)?.rule;
  if (!rule) throw new Error(`No draw rule for 25:${entity}`);
  return rule;
}

/**
 * The lines of a graphic. `labelWidth` is the width of the text that some shapes make room for. Throws
 * when the library cannot draw it.
 */
export function shapesOf(
  entity: string,
  points: Line,
  planned: boolean,
  labelWidth: number,
  library: LibraryShapes,
): Shape[] {
  const rule = ruleName(entity);
  return own(entity, rule, points, labelWidth) ?? fromLibrary(entity, rule, points, planned, library);
}

/** The outline that texts are placed on and in: the shape that the area's points describe. */
export function outlineOf(entity: string, points: Line, shapes: readonly Shape[]): Line {
  const rule = ruleName(entity);
  if (rule === 'area' || rule === 'areaUpTo6') return points;
  return shapes.find((s) => s.closed)?.lines[0] ?? points;
}

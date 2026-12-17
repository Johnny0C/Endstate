// The lines of a graphic, without its texts (plan 5, stage 5.2). Two sources:
// - ours: everything the draw rule fixes completely (plain lines and areas, circles, rectangles, range
//   fans, corridors) and the graphics for which the library needs other points than the standard
//   gives, or leaves something out (list in docs/phase5/graphics-rules.md);
// - mil-sym-ts: the lines with teeth, waves, wire and battlements, and most mission tasks.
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
  '200700': { stroke: '#338888', fill: '#338888', fillOpacity: 0.85 },
};

/** Lines with marks along them: the library's. Every other line is drawn straight through its points. */
const DECORATED_LINES: ReadonlySet<string> = new Set(
  (
    '140100 280100 282003 290100 290201 290202 290203 290301 290302 290303 290304 290305 290306 290307 290308 ' +
    '290309 290900 330301 330302 330303 330401 330402 330403 330501 330502'
  ).split(' '),
);
const DECORATED_AREAS: ReadonlySet<string> = new Set(
  '151000 151203 151800 270100 270200 270300 270400 270801'.split(' '),
);

/** An area with marks along its sides: the library's. */
export const isDecoratedArea = (entity: string) => DECORATED_AREAS.has(entity);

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
      return [line];
    }
    case 'area':
    case 'areaUpTo6': {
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
    case 'arrowLine': {
      if (entity !== '140605') return undefined;
      const dir = direction(p[1] as Pt, a);
      const inner = plus(a, dir, -6);
      return [
        { lines: [[inner, ...p.slice(1)]] },
        openHead(inner, dir),
        { ...openHead(a, dir, 14), dashed: true },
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
  'circleTask',
  'hook',
  'turn',
  'relief',
  'demonstration',
  'pursuit',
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
  // Feint: an axis of advance behind a dashed arrowhead, whose tip is the first point.
  if (entity === '151406') {
    const [a, b] = p as [Pt, Pt];
    const back = p.at(-1) as Pt;
    const dir = direction(b, a);
    const inner = plus(a, dir, -7);
    const at = frameAt(a, dir);
    const half = sideways(a, dir, back);
    const depth = Math.max(1, dot(minus(a, back), dir));
    return [
      ...library('151404', [inner, ...p.slice(1, -1), plus(back, dir, -7)], planned),
      { lines: [[at(-depth, half), a, at(-depth, -half)]], dashed: true },
    ];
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

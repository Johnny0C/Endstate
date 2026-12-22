// The texts of a graphic, at the places its template gives them (plan 5, stage 5.2). We place them
// ourselves: the library writes its own choice of texts across the line. Texts are in capitals and
// never upside down (8.1.6), and a line is interrupted where a text stands on it.
import {
  along,
  angleOf,
  boundsOf,
  corners,
  crosses,
  direction,
  distance,
  dot,
  labelPoint,
  lengthOf,
  middle,
  minus,
  outlineAt,
  plus,
  polar,
  pt,
  right,
  type Line,
  type Pt,
  type TurnedBox,
} from './graphicGeometry';
import { graphicOf, type GraphicLabel } from './graphics';
import { bandsOf, circleLetterAt, endsOf, outlineOf, ruleName, starCentres, TRAFFIC, type Shape } from './graphicShapes';
import { UNITS_PER_LABEL } from './graphicUnits';
import type { SvgPart } from './svgParts';
import { textWidth } from './textWidth';
import type { Sidc } from '../model/schema';

const SIZE = UNITS_PER_LABEL;
const LEADING = SIZE * 1.15;
/** Room between a text and the line it stands on or beside. */
const AIR = SIZE * 0.3;
const HALF_CAPITAL = 0.358;

/** A drawing of a modifier in the library's units, with its own size. */
export interface Figure {
  parts: SvgPart[];
  w: number;
  h: number;
}
type Row = { text: string; bold?: boolean; color?: string } | { figure: Figure };
const rowWidth = (r: Row) => ('figure' in r ? r.figure.w : textWidth(r.text, SIZE, r.bold ?? false));
const rowHeight = (r: Row) => ('figure' in r ? r.figure.h + AIR : LEADING);

interface PlacedLabel {
  parts: SvgPart[];
  box: TurnedBox;
  /** Interrupts the lines of the graphic too, not only its hatching. */
  onLine: boolean;
}

interface LabelSource {
  entity: string;
  points: Line;
  /** A smooth line or arrow: the curve between each two of its points. */
  pieces?: readonly Line[] | undefined;
  shapes: readonly Shape[];
  sidc: Sidc;
  modifiers: Readonly<Record<string, string>>;
  color: string;
  figure(sector: 'sector1'): Figure | undefined;
  sector2Name: string | undefined;
  /** "TAA" for "AA" (decision 53). */
  tactical?: boolean;
  /** The text in the middle of an area at its top instead (owner, 2026-12-22). */
  textTop?: boolean;
}

/** A line of a template that only names its field says nothing when the field is empty. */
const ONLY_A_NAME = /^(.*:|Grids|(MIN |MAX )?(ALT|RG)(\(\d\))?|(MIN|MAX) RG ?(\(\d\))?)$/i;

/** One line of a template with the user's texts in it; undefined when there is nothing to show. */
export function filledIn(template: string, modifiers: Readonly<Record<string, string>>): string | undefined {
  let [fields, used] = [0, 0];
  const text = template
    // A country code cannot be stored: it is typed in the designation.
    .replace(/ ?\(\{AS1?\}\)/g, '')
    .replace(/\{(\w+)\}/g, (_, id: string) => {
      fields++;
      const value = modifiers[id]?.trim().toUpperCase();
      if (value) used++;
      return value ?? '';
    })
    .replace(/\s+/g, ' ')
    .trim();
  if (fields > 0 && used === 0) {
    const rest = text.replace(/[\s-]+$/, '').replace(/^[\s-]+/, '');
    return rest && !ONLY_A_NAME.test(rest) ? rest : undefined;
  }
  // "{W} - {W1}" with only the first one filled in.
  return template.endsWith('}') ? text.replace(/ -$/, '') : text;
}

/** Printed bold in the templates. */
const BOLD: ReadonlySet<string> = new Set(['FREE', 'LAA', 'DHA', 'CATK', 'N']);
/** Green obstacles whose examples have the user's texts in black. */
const BLACK_TEXTS: ReadonlySet<string> = new Set(['270300', '270400', '290100']);

/** The name of an assembly area stands below "AA" (owner, 2026-12-19); the standard prints "AA BLUE". */
const NAME_BELOW: ReadonlySet<string> = new Set(['150200']);

/** A period takes two lines, as in the standard's examples, when both ends are filled in. */
const PERIOD = '{W} - {W1}';

function rowsOf(label: GraphicLabel, s: LabelSource): Row[] {
  const rows: Row[] = [];
  const templates = label.text
    .flatMap((t) => (t === PERIOD ? ['{W} -', '{W1}'] : t === 'AA {T}' && NAME_BELOW.has(s.entity) ? ['AA', '{T}'] : [t]))
    .map((t) => (s.tactical ? t.replace(/^AA\b/, 'TAA') : t));
  templates.forEach((template, i) => {
    if (template === '{sector1}') {
      const figure = s.figure('sector1');
      if (figure) rows.push({ figure });
    } else if (template === '{sector2}') {
      if (s.sector2Name) rows.push({ text: s.sector2Name.toUpperCase(), bold: true });
    } else if (!/\{[ABN]\}/.test(template)) {
      let text = filledIn(template, s.modifiers);
      // "{W} -" above an empty {W1}.
      if (
        text &&
        template.endsWith('} -') &&
        !s.modifiers[/\{(\w+)\}/.exec(templates[i + 1] ?? '')?.[1] ?? '']
      )
        text = text.replace(/ ?-$/, '');
      if (text)
        rows.push({
          text,
          ...(BOLD.has(template) || (s.entity === '152300' && template === 'AA {T}') ? { bold: true } : {}),
          ...(BLACK_TEXTS.has(s.entity) && template.includes('{') ? { color: '#000000' } : {}),
        });
    }
  });
  return rows;
}

/**
 * The angle that keeps a text along `dir` readable from the bottom of the page; along a vertical line it
 * reads upward, as in the example of a bridge (25:271100).
 */
function upright(dir: Pt): number {
  const a = angleOf(dir);
  if (a > Math.PI / 2 - 1e-6) return a - Math.PI;
  return a < -Math.PI / 2 - 1e-6 ? a + Math.PI : a;
}

/**
 * From this angle with the level on, the names of a boundary stand level, left and right of the line with the
 * echelon between them (decision 56). The standard shows it on upright lines, but gives no angle.
 */
const STEEP = (60 * Math.PI) / 180;
const isSteep = (dir: Pt) => Math.abs(upright(dir)) >= STEEP - 1e-9;

/** Areas with a list of lines, which the standard writes from one left edge. */
const hasList = (entity: string) => /^(1709|171|1720|2401)/.test(entity);

const tidy = (n: number) => String(Math.round(n * 1000) / 1000);

function block(
  rows: readonly Row[],
  centre: Pt,
  angle: number,
  s: LabelSource,
  align: 'middle' | 'start' = 'middle',
) {
  const w = Math.max(...rows.map(rowWidth));
  const h = rows.reduce((sum, r) => sum + rowHeight(r), 0);
  let y = -h / 2;
  const children = rows.map((r): SvgPart => {
    const mid = y + rowHeight(r) / 2;
    y += rowHeight(r);
    if ('figure' in r) {
      const x = align === 'start' ? -w / 2 + r.figure.w / 2 : 0;
      return {
        tag: 'g',
        attrs: { transform: `translate(${tidy(x)} ${tidy(mid)})` },
        children: r.figure.parts,
      };
    }
    return {
      tag: 'text',
      attrs: {
        x: tidy(align === 'start' ? -w / 2 : 0),
        y: tidy(mid + SIZE * HALF_CAPITAL),
        textAnchor: align,
        fontSize: String(SIZE),
        fill: r.color ?? s.color,
        ...(r.bold ? { fontWeight: 'bold' } : {}),
      },
      text: r.text,
    };
  });
  const degrees = (angle * 180) / Math.PI;
  const parts: SvgPart[] = [
    {
      tag: 'g',
      attrs: {
        transform: `translate(${tidy(centre.x)} ${tidy(centre.y)})${degrees ? ` rotate(${tidy(degrees)})` : ''}`,
      },
      children,
    },
  ];
  return { parts, box: { ...centre, w, h, angle } };
}

/** The echelon (field B) as dots, strokes and crosses, centred on 0, 0. */
function echelon(amplifier: string, color: string): { parts: SvgPart[]; w: number; h: number } | undefined {
  const repeat = (n: number, step: number, d: (x: number) => string) =>
    Array.from({ length: n }, (_, i) => d((i - (n - 1) / 2) * step)).join('');
  const dot2 = (x: number) => `M${x - 1.8},0a1.8,1.8 0 1 0 3.6,0a1.8,1.8 0 1 0 -3.6,0Z`;
  const bar = (x: number) => `M${x},-5V5`;
  const cross = (x: number) => `M${x - 3.5},-5L${x + 3.5},5M${x - 3.5},5L${x + 3.5},-5`;
  const plusSign = (x: number) => `M${x - 4},0H${x + 4}M${x},-4V4`;
  const stroked = (d: string, w: number) => ({
    parts: [{ tag: 'path' as const, attrs: { d, fill: 'none', stroke: color, strokeWidth: '1.6' } }],
    w,
    h: SIZE,
  });
  const code = Number(amplifier);
  if (code === 11) return stroked('M-4,0a4,4 0 1 0 8,0a4,4 0 1 0 -8,0ZM-5,5L5,-5', 11);
  if (code >= 12 && code <= 14) {
    const n = code - 11;
    return { parts: [{ tag: 'path', attrs: { d: repeat(n, 6, dot2), fill: color } }], w: n * 6, h: 6 };
  }
  if (code >= 15 && code <= 17) return stroked(repeat(code - 14, 4, bar), (code - 14) * 4);
  if (code === 18) return stroked(cross(0), 9);
  if (code >= 21 && code <= 25) return stroked(repeat(code - 19, 9, cross), (code - 19) * 9);
  if (code === 26) return stroked(repeat(2, 10, plusSign), 20);
  return undefined;
}

const longest = (line: Line): [Pt, Pt] => {
  let best = 1;
  for (let i = 2; i < line.length; i++)
    if (distance(line[i - 1] as Pt, line[i] as Pt) > distance(line[best - 1] as Pt, line[best] as Pt))
      best = i;
  return [line[best - 1] as Pt, line[best] as Pt];
};

const longestOf = (lines: readonly Line[]) =>
  [...lines].sort((l, m) => lengthOf(m) - lengthOf(l))[0] as Line;
/** The line without its first part, of this length; at least a tenth of it is left. */
function shortened(line: Line, by: number): Line {
  const fraction = Math.min(0.9, by / (lengthOf(line) || 1));
  const { p } = along(line, fraction);
  let walked = 0;
  const rest = line.filter((q, i) => {
    if (i) walked += distance(line[i - 1] as Pt, q);
    return i > 0 && walked > fraction * lengthOf(line) + 1e-6;
  });
  return [p, ...rest];
}

const toPoint = (line: Line, p: Pt) => Math.min(distance(line[0] as Pt, p), distance(line.at(-1) as Pt, p));

const BESIDE: ReadonlySet<string> = new Set(['above', 'below', 'right', 'outsideLeft']);

export function placeLabels(s: LabelSource): PlacedLabel[] {
  const { entity, points: p, shapes } = s;
  const graphic = graphicOf(entity);
  const rule = ruleName(entity);
  const out: PlacedLabel[] = [];
  const [a, b, c, d] = p as [Pt, Pt, Pt, Pt];
  const curved = s.pieces;
  /** The ends of the line as it is drawn. */
  const lineEnds = () => endsOf(curved ? curved.flat() : p);
  const outline = outlineOf(entity, p, shapes);
  const centre = () =>
    ['circle', 'ellipse', 'turnedRectangle', 'rangeCircles', 'safeDistance'].includes(rule)
      ? a
      : rule === 'gap' || rule === 'relief'
        ? middle(middle(a, b), middle(c, d))
        : rule === 'lane'
          ? middle(a, b)
          : labelPoint(outline);
  const drawn = shapes.flatMap((shape) => shape.lines.map((l) => (shape.closed ? [...l, l[0] as Pt] : l)));

  const put = (rows: readonly Row[], at: Pt, angle: number, onLine: boolean, align?: 'start') => {
    if (!rows.length) return;
    const { parts, box } = block(rows, at, angle, s, align);
    out.push({ parts, box: { ...box, w: box.w + 2 * AIR, h: box.h + (onLine ? 0 : AIR) }, onLine });
  };
  /** Beside a line: moved away from it until it touches nothing, at most a few label heights. */
  const beside = (rows: readonly Row[], at: Pt, away: Pt, angle: number, align?: 'start', repeat = false) => {
    if (!rows.length) return;
    const { box } = block(rows, at, angle, s);
    const u = { x: Math.cos(angle), y: Math.sin(angle) };
    const reach = (Math.abs(dot(away, u)) * box.w + Math.abs(dot(away, right(u))) * box.h) / 2;
    const taken = [
      ...drawn,
      ...out.map((o) => {
        const ring = corners(o.box);
        return [...ring, ring[0] as Pt];
      }),
    ];
    let k = reach + AIR;
    const clear = () => {
      const spot = { ...box, ...plus(at, away, k), w: box.w + AIR, h: box.h };
      return !taken.some((l) => crosses(l, spot));
    };
    const limit = reach + (repeat ? 3 : 10) * SIZE;
    while (k < limit && !clear()) k += 1;
    // A text that is already there once is left out where there is no room for it.
    if (repeat && !clear()) return;
    put(rows, plus(at, away, k), angle, false, align);
  };
  const onOutline = (dir: Pt) => outlineAt(outline, labelPoint(outline), dir);
  const enemy = (at: Pt, angle = 0) => {
    if (s.sidc.standardIdentity === '6') put([{ text: 'ENY' }], at, angle, true);
  };
  const putEchelon = (at: Pt, angle: number) => {
    const mark = echelon(s.sidc.amplifier, s.color);
    if (!mark) return;
    const transform = `translate(${tidy(at.x)} ${tidy(at.y)}) rotate(${tidy((angle * 180) / Math.PI)})`;
    out.push({
      parts: [{ tag: 'g', attrs: { transform }, children: mark.parts }],
      box: { ...at, w: mark.w + 2 * AIR, h: mark.h, angle },
      onLine: true,
    });
  };

  /**
   * Where a text block stands at the top of an area: centred over the middle, just below the highest
   * edge, then lower until it touches no line (a slanting top), but never below the middle.
   */
  const atTop = (rows: readonly Row[], mid: Pt): Pt => {
    if (!rows.length) return mid;
    const { box } = block(rows, mid, 0, s);
    const top = outlineAt(outline, mid, pt(0, -1));
    const clear = (y: number) => !drawn.some((l) => crosses(l, { ...box, x: mid.x, y, w: box.w + 2 * AIR, h: box.h + AIR }));
    let y = top.y + box.h / 2 + AIR;
    while (y < mid.y && !clear(y)) y += 0.5;
    return pt(mid.x, Math.min(y, mid.y));
  };
  /** The straight pieces that a text in the middle goes on: every one it fits on, or else the longest. */
  const pieces = (width: number): [Pt, Pt][] => {
    if (!graphic?.segments && rule !== 'corridor' && entity !== '290101') return [];
    const all = route.slice(1).map((q, i): [Pt, Pt] => [route[i] as Pt, q]);
    const fit = all.filter(([q, r]) => distance(q, r) >= roomFor(width, direction(q, r)));
    return fit.length ? fit : [longest(route)];
  };
  /** How long a piece has to be for a text of this width. */
  const roomFor = (width: number, dir: Pt) =>
    entity === '110100' && isSteep(dir) ? 2 * SIZE : width + SIZE;
  const route: Line = rule === 'corridor' ? p.slice(0, -1) : p;

  /** The line that a text "on the middle" interrupts, and how far along it. */
  const shaft = (): [Line, number] => {
    const bar = () => middle(a, b);
    switch (rule) {
      case 'barWithRear':
        return [[c, bar()], 0.5];
      case 'disrupt': {
        // The middle arrow is parallel to the longest one, and shorter.
        const v = minus(c, b);
        return [[bar(), plus(bar(), v)], 0.35];
      }
      case 'hook':
      case 'demonstration':
      case 'envelopment':
      case 'pursuit':
        return [[a, b], 0.5];
      default:
        return [p, 0.5];
    }
  };
  const inMiddle = (rows: readonly Row[], place: (at: Pt, dir: Pt, repeat: boolean) => void) => {
    if (curved) return onCurve(curved, rows, place);
    if (entity === '140601') {
      // The bow tie of an aviation axis is in the middle of the first piece: the text goes before it.
      const dir = direction(a, b);
      const width = Math.max(0, ...rows.map(rowWidth));
      place(plus(a, dir, SIZE * 1.2 + width / 2), dir, false);
      return;
    }
    const parts = pieces(Math.max(0, ...rows.map(rowWidth)));
    if (parts.length) {
      parts.forEach(([q, r], i) => place(middle(q, r), direction(q, r), i > 0));
      return;
    }
    const [line, fraction] = shaft();
    const { p: at, dir } = along(line, fraction);
    // On a bend the text goes to the middle of that straight piece.
    if (line.length > 2 && fraction === 0.5) {
      let rest = lengthOf(line) / 2;
      for (let i = 1; i < line.length; i++) {
        const [q, r] = [line[i - 1] as Pt, line[i] as Pt];
        if (rest <= distance(q, r)) return place(middle(q, r), dir, false);
        rest -= distance(q, r);
      }
    }
    place(at, dir, false);
  };
  /** The same places on a smooth line: the middles of the curve between the user's points. */
  const onCurve = (
    legs: readonly Line[],
    rows: readonly Row[],
    place: (at: Pt, dir: Pt, repeat: boolean) => void,
  ) => {
    const width = Math.max(0, ...rows.map(rowWidth));
    const placeAt = (leg: Line, fraction: number, repeat: boolean) => {
      const { p: at, dir } = along(leg, fraction);
      place(at, dir, repeat);
    };
    if (entity === '140601') {
      const whole = legs.flat();
      return placeAt(whole, Math.min(1, (SIZE * 1.2 + width / 2) / (lengthOf(whole) || 1)), false);
    }
    if (graphic?.segments || entity === '290101') {
      const fit = legs.filter(
        (l) => distance(l[0] as Pt, l.at(-1) as Pt) >= roomFor(width, along(l, 0.5).dir),
      );
      return (fit.length ? fit : [longestOf(legs)]).forEach((l, i) => placeAt(l, 0.5, i > 0));
    }
    // The piece that is halfway.
    let rest = legs.reduce((sum, l) => sum + lengthOf(l), 0) / 2;
    for (const leg of legs) {
      rest -= lengthOf(leg);
      if (rest <= 1e-9) return placeAt(leg, 0.5, false);
    }
  };
  const up = (angle: number): Pt => ({ x: Math.sin(angle), y: -Math.cos(angle) });
  const down = (angle: number): Pt => ({ x: -Math.sin(angle), y: Math.cos(angle) });

  // First the texts with a fixed place, then those that make way for them.
  const inOrder = [...(graphic?.labels ?? [])].sort(
    (l, m) => Number(BESIDE.has(l.at)) - Number(BESIDE.has(m.at)),
  );
  for (const label of inOrder) {
    const rows = rowsOf(label, s);
    const width = Math.max(0, ...rows.map(rowWidth));
    const isEnemy = label.text.includes('{N}');
    const isEchelon = label.text.includes('{B}');
    const bounds = boundsOf(drawn.flat());
    switch (label.at) {
      case 'middleOn':
        inMiddle(rows, (at, dir) => {
          const level = rule === 'bearing' || (entity === '110100' && isSteep(dir));
          const angle = level ? 0 : upright(dir);
          if (isEchelon) putEchelon(at, angle);
          else if (entity === '290101') put(rows, at, angle, true);
          else put(rows, at, angle, rule !== 'corridor');
        });
        break;
      case 'middleAbove':
      case 'middleBelow':
        inMiddle(rows, (at, dir, repeat) => {
          if (entity === '110100' && isSteep(dir)) {
            // What is above a flat line is on the left of an upright one that reads upward.
            beside(rows, at, pt(label.at === 'middleAbove' ? -1 : 1, 0), 0, undefined, repeat);
            return;
          }
          const angle = upright(dir);
          const away = label.at === 'middleAbove' ? up(angle) : down(angle);
          const [first, ...rest] = rows;
          // Alternating traffic: ALT stands on the arrow beside the route.
          if (first && rest.length && label.text[1] === 'ALT') {
            put(rest, plus(at, away, TRAFFIC), angle, true);
            beside([first], at, away, angle, undefined, repeat);
          } else beside(rows, at, away, angle, undefined, repeat);
        });
        break;
      case 'endsAbove':
      case 'endsBelow': {
        const ends = lineEnds();
        const short = p.length === 2 && distance(a, b) < 2 * width + SIZE;
        if (short) {
          const angle = upright(direction(a, b));
          beside(rows, middle(a, b), label.at === 'endsAbove' ? up(angle) : down(angle), angle);
          break;
        }
        for (const end of ends) {
          const angle = upright(end.out);
          beside(
            rows,
            plus(end.p, end.out, -width / 2),
            label.at === 'endsAbove' ? up(angle) : down(angle),
            angle,
          );
        }
        break;
      }
      case 'endsBeside':
        if (entity === '110500') for (const at of starCentres(curved ? curved.flat() : p, width)) put(rows, at, 0, false);
        else for (const end of lineEnds()) beside(rows, end.p, end.out, 0);
        break;
      case 'endBeside': {
        const end = lineEnds()[1];
        if (end) beside(rows, end.p, end.out, 0);
        break;
      }
      case 'endBelow': {
        // Level, beside the last part of a bearing line; under it when the line is nearly flat.
        const { p: at, dir } = along(p, 0.77);
        const under = down(upright(dir));
        beside(rows, at, Math.abs(under.x) > 0.5 ? pt(Math.sign(under.x), 0) : pt(0, 1), 0);
        break;
      }
      case 'endsOn':
        if (isEnemy)
          for (const end of lineEnds())
            enemy(
              plus(end.p, end.out, -SIZE * 2),
              entity === '110100' && isSteep(end.out) ? 0 : upright(end.out),
            );
        break;
      case 'startAbove':
      case 'startBelow': {
        const start = lineEnds()[0];
        if (!start) break;
        const angle = upright(start.out);
        beside(
          rows,
          plus(start.p, start.out, -width / 2),
          label.at === 'startAbove' ? up(angle) : down(angle),
          angle,
        );
        break;
      }
      case 'centre': {
        if (rule === 'coverArrows') {
          // "C", the place of a unit symbol, "C": at the inner ends of the arrows.
          const letter = [{ text: label.text[0]?.[0] ?? '' }];
          const inward = direction(b, c);
          put(letter, plus(b, inward, SIZE * 0.7), 0, true);
          put(letter, plus(c, inward, -SIZE * 0.7), 0, true);
          break;
        }
        if (rule === 'escort') {
          const letter = [{ text: label.text[0]?.[0] ?? '' }];
          const u = direction(b, c);
          // The room for a unit symbol between the letters, or less on a short bracket.
          const gap = Math.min(30, distance(b, c) * 0.3);
          out.push({ parts: [], box: { ...a, w: 2 * gap, h: SIZE, angle: angleOf(u) }, onLine: true });
          put(letter, plus(a, u, -gap), 0, true);
          put(letter, plus(a, u, gap), 0, true);
          break;
        }
        const angle = rule === 'gap' || rule === 'lane' ? upright(direction(a, b)) : 0;
        put(rows, s.textTop && rule === 'area' ? atTop(rows, centre()) : centre(), angle, false, hasList(entity) ? 'start' : undefined);
        break;
      }
      case 'centreRight':
        put(rows, plus(centre(), pt(width / 2 + SIZE * 1.4, -SIZE * 0.9)), 0, false);
        break;
      case 'sides':
        for (const dir of [pt(-1, 0), pt(1, 0)]) {
          if (isEnemy) enemy(onOutline(dir));
          else put(rows, onOutline(dir), 0, true);
        }
        break;
      case 'fourSides':
        for (const dir of [pt(0, -1), pt(1, 0), pt(0, 1), pt(-1, 0)]) put(rows, onOutline(dir), 0, true);
        break;
      case 'topCorners':
        for (const dir of [pt(-1, -1), pt(1, -1)]) if (isEnemy) enemy(onOutline(dir));
        break;
      case 'topOn':
        put(rows, onOutline(pt(0, -1)), 0, true);
        break;
      case 'bottomOn':
        if (isEchelon) putEchelon(onOutline(pt(0, 1)), 0);
        break;
      case 'innerRight':
      case 'outerRight': {
        const ring = shapes[label.at === 'innerRight' ? 0 : 1]?.lines[0];
        if (ring) put(rows, outlineAt(ring, labelPoint(ring), pt(1, 0)), 0, true);
        break;
      }
      case 'arcOn':
        put(rows, arcMiddle(), 0, true);
        break;
      case 'rearOn':
        if (isEnemy) {
          const rear = lineEnds()[1];
          if (rear) enemy(plus(rear.p, rear.out, -SIZE * 2), upright(rear.out));
        } else if (rule === 'opening') put(rows, c, 0, true);
        else if (rule === 'sidestep') {
          // On the straight part that starts at the first point.
          const path = [...drawn].sort((l, m) => toPoint(l, a) - toPoint(m, a) || lengthOf(m) - lengthOf(l))[0];
          const fromStart = path && distance(path[0] as Pt, a) > distance(path.at(-1) as Pt, a) ? 0.8 : 0.2;
          if (path) put(rows, along(path, fromStart).p, 0, true);
        }
        else put(rows, plus(b, direction(b, a), width / 2 + 2 * AIR), 0, true);
        break;
      case 'rearSides': {
        // The two body lines of an axis of advance end at its rear: the line ends nearest to it.
        const rearAt = p.at(-2);
        if (!rearAt) break;
        const ends = drawn
          .flatMap((l) => [l, [...l].reverse()])
          .sort((l, m) => distance(l[0] as Pt, rearAt) - distance(m[0] as Pt, rearAt));
        for (const end of ends.slice(0, 2)) {
          const dir = direction(end[0] as Pt, end[1] as Pt);
          enemy(plus(end[0] as Pt, dir, SIZE * 2), upright(dir));
        }
        break;
      }
      case 'inside': {
        // Not between the crossed lines of an aviation axis, when there is another piece.
        const crossed = (entity === '151401' || entity === '151402') && p.length > 3;
        // Behind the arrowhead, from the front to the rear.
        const depth = Math.max(0, dot(minus(p.at(-1) as Pt, a), direction(a, b)));
        const body = (curved ?? p.slice(1, -1).map((q, i): Line => [p[i] as Pt, q])).map((leg, i) =>
          i ? leg : shortened(leg, depth),
        );
        const free = crossed ? body.slice(1) : body;
        const write = (some: readonly Row[], leg: Line, fraction: number) => {
          const { p: at, dir } = along(leg, fraction);
          put(some, at, upright(dir), false);
        };
        // The name at the rear and the period in front of it, where the arrow is long enough.
        const named = label.text[0] === '{T}' && !!s.modifiers.T?.trim();
        const [name, period] = named ? [rows.slice(0, 1), rows.slice(1)] : [[], rows];
        if (name.length && period.length) {
          const [w0, w1] = [name, period].map((some) => Math.max(...some.map(rowWidth)) + SIZE) as [number, number];
          const front = free.findIndex((leg) => lengthOf(leg) >= w1);
          const rear = free.findLastIndex((leg) => lengthOf(leg) >= w0);
          const [f, g] = [free[front], free[rear]];
          if (f && g && front < rear) {
            write(period, f, 0.5);
            write(name, g, 0.5);
            break;
          }
          const only = longestOf(free);
          const total = lengthOf(only);
          if (total >= w0 + w1) {
            const spare = (total - w0 - w1) / 3;
            write(period, only, (spare + w1 / 2) / total);
            write(name, only, 1 - (spare + w0 / 2) / total);
            break;
          }
        }
        write(rows, longestOf(free), 0.5);
        break;
      }
      case 'outside': {
        // Information on an avenue of approach: level, above its rear part.
        const back = p.at(-1) as Pt;
        const half = Math.abs(dot(minus(back, a), right(direction(a, b))));
        const leg = curved?.at(-1) ?? p.slice(-3, -1);
        const { p: at, dir } = along(leg, 0.5);
        const away = up(upright(dir));
        beside(rows, plus(at, away, half * 0.5), away, 0);
        break;
      }
      case 'rearInside':
      case 'frontInside': {
        const dir = direction(b, a);
        const [end, sign] = label.at === 'rearInside' ? [b, 1] : [plus(a, dir, -14), -1];
        const angle = upright(dir);
        put(rows, plus(end, dir, sign * (width / 2 + SIZE * 0.4)), angle, false);
        break;
      }
      case 'above':
      case 'below': {
        if (rule === 'corridor') {
          const [q, r] = [route[0] as Pt, route[1] as Pt];
          const angle = upright(direction(q, r));
          beside(rows, middle(q, r), Math.abs(angle) > 1 ? pt(1, 0) : pt(0, -1), 0, 'start');
          break;
        }
        const x = bounds.x + bounds.w / 2;
        if (label.at === 'above') beside(rows, pt(x, bounds.y), pt(0, -1), 0);
        else beside(rows, pt(x, bounds.y + bounds.h), pt(0, 1), 0);
        break;
      }
      case 'right':
        beside(rows, pt(bounds.x + bounds.w, bounds.y + bounds.h / 2), pt(1, 0), 0);
        break;
      case 'outsideLeft': {
        const height = rows.length * LEADING;
        beside(rows, pt(bounds.x, bounds.y + height / 2), pt(-1, 0), 0);
        break;
      }
      case 'ringBottom1':
      case 'ringBottom2':
      case 'ringBottom3': {
        const edge = p[Number(label.at.slice(-1))];
        if (edge) put(rows, plus(a, pt(0, distance(a, edge))), 0, true);
        break;
      }
      case 'sectorTop1':
      case 'sectorTop2':
      case 'sectorTop3':
      case 'sectorTop4': {
        const n = Number(label.at.slice(-1));
        const band = bandsOf(p)[n - 1];
        if (!band) break;
        // The first part is a wedge, which is wider near its edge.
        const radius = band.inner ? (band.inner + band.outer) / 2 : band.outer * 0.7;
        const dir = direction(a, b);
        if (n > 2) {
          // Level, on the right of the arrow.
          const side = right(dir);
          const reach = (Math.abs(side.x) * width + Math.abs(side.y) * rows.length * LEADING) / 2;
          put(rows, plus(plus(a, dir, radius), side, reach + 2 * AIR), 0, true);
        } else {
          // Along the arc, between the left edge and the arrow.
          const left = polar(pt(0, 0), 1, band.from);
          const open = Math.atan2(left.x * dir.y - left.y * dir.x, dot(left, dir));
          const at = band.from + (open > 0 ? open : band.sweep) / 2;
          put(rows, polar(a, radius, at), upright(right(polar(pt(0, 0), 1, at))), true);
        }
        break;
      }
      case 'sectorLeft1':
      case 'sectorLeft2':
      case 'sectorLeft3':
      case 'sectorLeft4':
      case 'sectorRight1':
      case 'sectorRight2':
      case 'sectorRight3':
      case 'sectorRight4': {
        // The azimuth, outside the edge of its part.
        const band = bandsOf(p)[Number(label.at.slice(-1)) - 1];
        if (!band) break;
        const isLeft = label.at.startsWith('sectorLeft');
        const edge = isLeft ? band.from : band.from + band.sweep;
        const outward = plus(pt(0, 0), right(polar(pt(0, 0), 1, edge)), isLeft ? -1 : 1);
        beside(rows, polar(a, (band.inner + band.outer) / 2, edge), outward, 0);
        break;
      }
      // Only the place of a unit symbol: the user puts one there.
      case 'vertex':
      case 'circle':
      case 'rear':
        break;
      default:
        throw new Error(`Unknown place for a text: ${label.at}`);
    }
  }
  return out;

  function arcMiddle(): Pt {
    if (rule === 'circleTask')
      return polar(a, distance(a, b), angleOf(minus(b, a)) + (circleLetterAt(entity) * Math.PI) / 180);
    if (rule === 'circleAndArrow') return c;
    if (rule === 'contain') {
      const o = middle(a, b);
      return polar(o, distance(a, b) / 2, angleOf(minus(a, o)) - Math.PI / 2);
    }
    // A turn: halfway its curve, the longest line.
    const curve = [...drawn].sort((l, m) => lengthOf(m) - lengthOf(l))[0];
    return curve ? along(curve, 0.5).p : middle(a, b);
  }
}

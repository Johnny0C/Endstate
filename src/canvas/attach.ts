// Symbols attached to an attack arrow (plan 9, choice 6; stage 9.6). The symbol stores its place along the
// arrow's centre line (`attach`), and its x and y stay what is drawn, so drawing, picking and exports know
// nothing of this. The recipes keep both in step: replaceObjects moves the symbols of an arrow that changes,
// and gives a symbol that was moved itself its new place. Pure; in the sketch's mm.
import type { Sketch, SketchObject } from '../model/schema';
import { smoothPieces } from '../symbols/graphicCurve';
import { direction, distance, dot, minus, plus, right, type Pt } from '../symbols/graphicGeometry';
import { mmPerUnit } from '../symbols/graphicUnits';
import { canBeSmooth, graphicOf } from '../symbols/graphics';
import { round2, type Point } from './geometry';
import type { GraphicObject, SymbolObject } from './selection';

export type Attach = NonNullable<SymbolObject['attach']>;

/** Axes of advance, directions of attack, Counter-Attack and Advance to Contact (plan 9, question 2). */
const ATTACK_ARROWS: ReadonlySet<string> = new Set(
  '151401 151402 151403 151404 151406 140601 140602 140603 140605 340600 342900'.split(' '),
);
export const isAttackArrow = (o: SketchObject): o is GraphicObject =>
  o.kind === 'tacticalGraphic' && ATTACK_ARROWS.has(o.sidc.entity);

/** Units, equipment and the like; not a control measure. */
export const canBeAttached = (o: SymbolObject) => o.sidc.symbolSet !== '25';

/** Rounding must not decide on which side of a bend a place is. In mm. */
const EPS = 1e-6;

const isAxis = (o: GraphicObject) => graphicOf(o.sidc.entity)?.rule === 'axis';

/** The arrow's centre line, from its tip to its rear, along the curve of a smooth one. */
function centreLine(o: GraphicObject): Pt[] {
  if (o.smooth && canBeSmooth(o.sidc.entity)) {
    return smoothPieces(o.sidc.entity, o.points, mmPerUnit(o)).flatMap((l, i) => (i ? l.slice(1) : [...l]));
  }
  // The last point of an axis is the back of its arrowhead.
  return isAxis(o) ? o.points.slice(0, -1) : [...o.points];
}

interface Part {
  a: Pt;
  b: Pt;
  dir: Pt;
  /** Where it starts along the line, and how long it is. */
  from: number;
  length: number;
}
function partsOf(line: readonly Pt[]): { parts: Part[]; total: number } {
  let total = 0;
  const parts = line.slice(1).flatMap((b, i): Part[] => {
    const a = line[i] as Pt;
    const length = distance(a, b);
    if (length < EPS) return [];
    const from = total;
    total += length;
    return [{ a, b, dir: direction(a, b), from, length }];
  });
  return { parts, total };
}

/** The place at `s` mm from the tip, and the direction of the line there; in a bend halfway between both. */
function at(parts: readonly Part[], s: number): { p: Pt; dir: Pt } {
  const i = parts.findIndex((x) => s <= x.from + x.length + EPS);
  const part = (parts[i] ?? parts.at(-1)) as Part;
  const p = plus(part.a, part.dir, Math.min(Math.max(0, s - part.from), part.length));
  const next = i < 0 ? undefined : parts[i + 1];
  if (!next || Math.abs(s - next.from) > EPS) return { p, dir: part.dir };
  const both = { x: part.dir.x + next.dir.x, y: part.dir.y + next.dir.y };
  // A line that turns right back has no direction halfway.
  return { p, dir: Math.sqrt(dot(both, both)) < EPS ? part.dir : direction({ x: 0, y: 0 }, both) };
}

/** Where a symbol with this place along the arrow stands. */
export function placeOn(arrow: GraphicObject, { t, offset, ahead = 0 }: Attach): Point {
  const line = centreLine(arrow);
  const { parts, total } = partsOf(line);
  if (parts.length === 0) return { ...(line[0] ?? { x: 0, y: 0 }) };
  const { p, dir } = at(parts, t * total);
  const q = plus(plus(p, dir, ahead), right(dir), offset);
  return { x: round2(q.x), y: round2(q.y) };
}

function nearest(arrow: GraphicObject, p: Point): { t: number; offset: number; ahead: number; away: number } | undefined {
  const { parts, total } = partsOf(centreLine(arrow));
  let best: { s: number; away: number } | undefined;
  for (const x of parts) {
    const along = Math.min(Math.max(0, dot(minus(p, x.a), x.dir)), x.length);
    const away = distance(p, plus(x.a, x.dir, along));
    if (!best || away < best.away - EPS) best = { s: x.from + along, away };
  }
  if (!best) return undefined;
  const here = at(parts, best.s);
  const v = minus(p, here.p);
  return { t: best.s / total, offset: dot(v, right(here.dir)), ahead: dot(v, here.dir), away: best.away };
}

/** The place of a point along an arrow: placeOn() gives the point back. */
export function attachTo(arrow: GraphicObject, p: Point): Attach {
  const n = nearest(arrow, p) ?? { t: 0, offset: 0, ahead: 0 };
  return {
    to: arrow.id,
    t: Math.min(1, Math.max(0, n.t)),
    offset: n.offset,
    // Only beside a bend, or past one of the ends.
    ...(Math.abs(n.ahead) > EPS ? { ahead: n.ahead } : {}),
  };
}

/** How far from its centre line an arrow reaches: half the width of an axis, nothing for a single line. */
function reach(o: GraphicObject): number {
  const [tip, next, back] = [o.points[0], o.points[1], o.points.at(-1)];
  if (!isAxis(o) || !tip || !next || !back) return 0;
  return Math.abs(dot(minus(back, tip), right(direction(tip, next))));
}

/**
 * The attack arrow that a symbol stands in: on the same layer, shown, and with the symbol's point inside it,
 * or for a single line within half the symbol's height. The nearest one when there are several.
 */
export function arrowUnder(sketch: Sketch, o: SymbolObject): GraphicObject | undefined {
  if (!canBeAttached(o)) return undefined;
  let best: { arrow: GraphicObject; away: number } | undefined;
  for (const arrow of sketch.objects) {
    if (!isAttackArrow(arrow) || arrow.layerId !== o.layerId || arrow.hidden) continue;
    const away = nearest(arrow, o)?.away ?? Infinity;
    if (away <= Math.max(reach(arrow), o.sizeMm / 2) && (!best || away <= best.away)) best = { arrow, away };
  }
  return best?.arrow;
}

/** The symbols attached to these objects, without those that are among them already. */
export function attachedTo(objects: readonly SketchObject[], ids: ReadonlySet<string>): string[] {
  return objects.flatMap((o) => (o.kind === 'symbol' && o.attach && ids.has(o.attach.to) && !ids.has(o.id) ? [o.id] : []));
}

/** Copies whose originals had these ids: attached to the copy of the arrow, or free when that was not copied. */
export function reattached<O extends SketchObject>(copies: readonly O[], newIds: ReadonlyMap<string, string>): O[] {
  return copies.map((o) => {
    if (o.kind !== 'symbol' || !o.attach) return o;
    const { attach, ...free } = o;
    const to = newIds.get(attach.to);
    return (to === undefined ? free : { ...o, attach: { ...attach, to } }) as O;
  });
}

// Editing the control points of a line or area (plan 5, stage 5.3): which points can be added or deleted,
// and where. Pure; the draw rules are in symbols/graphics.ts. Points are in the sketch's mm.
import { smoothPieces } from '../symbols/graphicCurve';
import { along } from '../symbols/graphicGeometry';
import { mmPerUnit } from '../symbols/graphicUnits';
import { canBeSmooth, graphicOf, pointCountFits, pointRule, type PointRule } from '../symbols/graphics';
import { roundPoint, type Point } from './geometry';
import type { GraphicObject } from './selection';

/** Points at the end that are not on the path: the back of an arrowhead, or a corridor's width. */
function trailing(rule: PointRule): number {
  const role = rule.last?.at(-1);
  return role === 'arrowheadBack' || role === 'width' ? 1 : 0;
}

/** Whether points can be added and deleted: only where the shape between them is free. */
const free = (rule: PointRule | undefined): rule is PointRule => !!rule?.free && !rule.step;

/** The places where a point can be added: the middle of each part of the path, on the curve of a smooth one. */
export function addPlaces(o: GraphicObject): { index: number; at: Point }[] {
  const rule = pointRule(o.sidc.entity);
  if (!free(rule) || !pointCountFits(rule, o.points.length + 1)) return [];
  if (o.smooth && canBeSmooth(o.sidc.entity)) {
    return smoothPieces(o.sidc.entity, o.points, mmPerUnit(o)).map((piece, i) => ({
      index: i + 1,
      at: roundPoint(along(piece, 0.5).p),
    }));
  }
  const path = o.points.slice(0, o.points.length - trailing(rule));
  // An area's last point joins the first.
  const closed = rule.more === 'corner';
  const parts = closed ? path.length : path.length - 1;
  return Array.from({ length: Math.max(0, parts) }, (_, i) => {
    const [a, b] = [path[i] as Point, path[(i + 1) % path.length] as Point];
    return { index: i + 1, at: roundPoint({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) };
  });
}

export function insertPoint(o: GraphicObject, index: number, p: Point): GraphicObject {
  return { ...o, points: [...o.points.slice(0, index), roundPoint(p), ...o.points.slice(index)] };
}

export function canDeletePoint(o: GraphicObject, index: number): boolean {
  const rule = pointRule(o.sidc.entity);
  if (!free(rule) || !pointCountFits(rule, o.points.length - 1)) return false;
  return index >= 0 && index < o.points.length - trailing(rule);
}

export function deletePoint(o: GraphicObject, index: number): GraphicObject {
  return canDeletePoint(o, index) ? { ...o, points: o.points.filter((_, i) => i !== index) } : o;
}

export function movePointTo(o: GraphicObject, index: number, p: Point): GraphicObject {
  return { ...o, points: o.points.map((q, i) => (i === index ? roundPoint(p) : q)) };
}

/** Lines only: the order of their points says on which side the teeth and other marks are. */
export const canReverse = (o: GraphicObject): boolean =>
  REVERSIBLE.has(graphicOf(o.sidc.entity)?.rule ?? '');
const REVERSIBLE: ReadonlySet<string> = new Set(['line', 'span']);

export const reversed = (o: GraphicObject): GraphicObject => ({ ...o, points: [...o.points].reverse() });

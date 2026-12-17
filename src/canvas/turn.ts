// Turning drawings (decision 52): pure functions in mm and degrees, clockwise on screen. Rectangles,
// ellipses and texts store their angle; lines, freehand and polygons turn their points. Symbols and the
// lines and areas of the standard are never turned here (decisions 14 and 31).
import type { SketchObject } from '../model/schema';
import { round2, roundPoint, type Box, type Point } from './geometry';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;

const RAD = Math.PI / 180;

/** `p` turned around `c`. */
export function turnPoint(p: Point, c: Point, deg: number): Point {
  if (deg === 0) return p;
  const [cos, sin] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  const [dx, dy] = [p.x - c.x, p.y - c.y];
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

/** The same angle, above -180 and up to 180, in steps of 0.01°. */
export function normalAngle(deg: number): number {
  const a = round2(((deg % 360) + 360) % 360);
  return a > 180 ? round2(a - 360) : a;
}

export const centreOf = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** The stored angle; undefined for a drawing that turns by its points. */
export const storedAngle = (o: Drawing): number | undefined => ('rotation' in o ? o.rotation : undefined);

/** A circle looks the same at every angle. (One that came from a turned ellipse can be turned back.) */
const isPlainCircle = (o: Drawing) => o.shape === 'ellipse' && o.rx === o.ry && !o.rotation;

/** Whether turning changes something: not for a circle by itself. */
export const canTurn = (objects: readonly Drawing[]): boolean =>
  objects.length > 1 || objects.some((o) => !isPlainCircle(o));

/** The drawing turned by `deg` around `c`. */
export function turnObject<O extends Drawing>(o: O, deg: number, c: Point): O;
export function turnObject(o: Drawing, deg: number, c: Point): Drawing {
  if (deg === 0) return o;
  const turn = (p: Point) => roundPoint(turnPoint(p, c, deg));
  switch (o.shape) {
    case 'line':
      return { ...o, points: [turn(o.points[0]), turn(o.points[1])] };
    case 'polyline':
    case 'freehand':
    case 'polygon':
      return { ...o, points: o.points.map(turn) };
    case 'rect': {
      const m = turnPoint(centreOf(o), c, deg);
      return {
        ...o,
        x: round2(m.x - o.w / 2),
        y: round2(m.y - o.h / 2),
        rotation: normalAngle(o.rotation + deg),
      };
    }
    case 'ellipse': {
      const m = turn({ x: o.cx, y: o.cy });
      return { ...o, cx: m.x, cy: m.y, rotation: isPlainCircle(o) ? 0 : normalAngle(o.rotation + deg) };
    }
    case 'text':
      // A text turns around its top left corner.
      return { ...o, ...turn({ x: o.x, y: o.y }), rotation: normalAngle(o.rotation + deg) };
  }
}

/** A box turned around its own centre. */
export interface Frame {
  box: Box;
  angle: number;
}

/** The corners of a frame, from the top left one clockwise. */
export function frameCorners({ box: { x, y, w, h }, angle }: Frame): [Point, Point, Point, Point] {
  const c = { x: x + w / 2, y: y + h / 2 };
  const at = (px: number, py: number) => turnPoint({ x: px, y: py }, c, angle);
  return [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)];
}

/**
 * The turn for a drag over `raw` degrees. The result, counted from `base`, is a multiple of `step`: with
 * `base` the angle an object has already, it ends at a round angle.
 */
export const snapTurn = (raw: number, base: number, step: number): number =>
  normalAngle(Math.round((base + raw) / step) * step - base);

/** The angle that steps are counted from: the one it stores, or the direction of a line. */
export function baseAngle(o: Drawing | undefined): number {
  if (!o) return 0;
  if (o.shape === 'line') {
    const [a, b] = o.points;
    return Math.atan2(b.y - a.y, b.x - a.x) / RAD;
  }
  return storedAngle(o) ?? 0;
}

/** The angle from `c` to `p`. */
export const angleTo = (c: Point, p: Point) => Math.atan2(p.y - c.y, p.x - c.x) / RAD;

/**
 * Where the handle for turning goes: outside the middle of the frame's top, or of another side when that
 * is off the page, where it could not be reached. `from` is the middle of that side.
 */
export function turnHandle(
  frame: Frame,
  gap: number,
  page: { widthMm: number; heightMm: number },
): { at: Point; from: Point } {
  const { box, angle } = frame;
  const c = centreOf(box);
  const spots = [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ].map(([x, y]) => {
    const [dx, dy] = [x as number, y as number];
    const from = { x: c.x + (dx * box.w) / 2, y: c.y + (dy * box.h) / 2 };
    const at = { x: from.x + dx * gap, y: from.y + dy * gap };
    return { at: turnPoint(at, c, angle), from: turnPoint(from, c, angle) };
  });
  const edge = gap / 4;
  const reachable = ({ at }: { at: Point }) =>
    at.x >= edge && at.y >= edge && at.x <= page.widthMm - edge && at.y <= page.heightMm - edge;
  return spots.find(reachable) ?? (spots[0] as { at: Point; from: Point });
}

/** The SVG attribute that draws a shape at its angle. */
export const turnAttr = (deg: number, cx: number, cy: number) =>
  deg ? `rotate(${deg} ${cx} ${cy})` : undefined;

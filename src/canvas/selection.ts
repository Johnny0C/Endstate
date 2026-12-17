// Selection and editing maths (plan 3, stage 3.3): which objects can be selected, their bounding
// boxes, the marquee, and moving, resizing and duplicating objects. Pure functions in mm, unit-tested;
// SelectionEditor.tsx does the pointer and key handling.
//
// Drawings can be turned (turn.ts, decision 52): the box of a turned one is upright around it, and its
// `Frame` is the turned box that shows its handles. Symbols
// (stage 4.3) join through `SymbolBox` and lines and areas (stage 5.3) through `GraphicBox`: only their
// engines know how large a drawing is. Moving and resizing a line or area changes its points.
import type { Sketch, SketchObject } from '../model/schema';
import { uuidv7 } from '../model/ids';
import { arcBox, arcOf } from './arc';
import { round2, type Box, type Point } from './geometry';
import { layerState } from './objectOps';
import { drawOrder, layoutText, type TextMeasure } from './render';
import { keepSnug } from './textBox';
import { centreOf, frameCorners, storedAngle, turnObject, turnPoint, type Frame } from './turn';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;
export type SymbolObject = Extract<SketchObject, { kind: 'symbol' }>;
export type GraphicObject = Extract<SketchObject, { kind: 'tacticalGraphic' }>;
/** What can be selected and edited. */
export type Selectable = Drawing | SymbolObject | GraphicObject;
/** The box around everything a symbol draws, in the sketch's mm (symbolBox.ts). */
export type SymbolBox = (o: SymbolObject) => Box;

/** The box around everything a line or area draws, in the sketch's mm (graphicBox.ts). */
export type GraphicBox = (o: GraphicObject) => Box;

export const isDrawing = (o: Selectable): o is Drawing => o.kind === 'drawing';
export const isSymbol = (o: Selectable): o is SymbolObject => o.kind === 'symbol';
export const isGraphicObject = (o: Selectable): o is GraphicObject => o.kind === 'tacticalGraphic';

/** A symbol's basic size L can be set and resized between these. */
export const MIN_SYMBOL_MM = 2;
export const MAX_SYMBOL_MM = 500;
export const clampSymbolMm = (mm: number) => Math.min(MAX_SYMBOL_MM, Math.max(MIN_SYMBOL_MM, round2(mm)));

/**
 * The objects that can be selected, in draw order (bottom first): shown, not locked, and on the base
 * level or on a layer that is visible and unlocked through all its folders (master prompt §8.5).
 */
export function selectableObjects(sketch: Sketch): Selectable[] {
  const out: Selectable[] = [];
  for (const group of drawOrder(sketch)) {
    if (group.key !== 'base') {
      const layer = layerState(sketch.layerTree, group.key);
      if (!layer || !layer.visible || layer.locked) continue;
    }
    for (const o of group.objects) if (!o.hidden && !o.locked) out.push(o);
  }
  return out;
}

/** The box around the points themselves. */
export const boxOfPoints = (points: readonly Point[]): Box => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/** An object's geometric box (without line width), upright: what the marquee uses, and several together. */
export function objectBounds(
  o: Selectable,
  measure: TextMeasure,
  symbolBox: SymbolBox,
  graphicBox: GraphicBox = (g) => boxOfPoints(g.points),
): Box {
  if (o.kind === 'symbol') return symbolBox(o);
  if (o.kind === 'tacticalGraphic') return graphicBox(o);
  return drawingBounds(o, measure);
}

function drawingBounds(o: Drawing, measure: TextMeasure): Box {
  if (!storedAngle(o)) return plainBounds(o, measure);
  if (o.shape === 'ellipse') {
    const [cos, sin] = [Math.cos((o.rotation * Math.PI) / 180), Math.sin((o.rotation * Math.PI) / 180)];
    const [w, h] = [Math.hypot(o.rx * cos, o.ry * sin), Math.hypot(o.rx * sin, o.ry * cos)];
    return { x: o.cx - w, y: o.cy - h, w: 2 * w, h: 2 * h };
  }
  return boxOfPoints(frameCorners(drawingFrame(o, measure)));
}

/** The box of a drawing along its own sides, with the angle it is turned by. */
function drawingFrame(o: Drawing, measure: TextMeasure): Frame {
  const box = plainBounds(o, measure);
  const angle = storedAngle(o) ?? 0;
  if (!angle || o.shape !== 'text') return { box, angle };
  // A text turns around its top left corner, a frame around its centre.
  const c = turnPoint(centreOf(box), { x: o.x, y: o.y }, angle);
  return { box: { ...box, x: c.x - box.w / 2, y: c.y - box.h / 2 }, angle };
}

/** The frame of one object: turned with it. `bounds` is its upright box. */
export const frameOf = (o: Selectable, bounds: Box, measure: TextMeasure): Frame =>
  o.kind === 'drawing' && storedAngle(o) ? drawingFrame(o, measure) : { box: bounds, angle: 0 };

/** The box of a drawing as if it was not turned. */
function plainBounds(o: Drawing, measure: TextMeasure): Box {
  switch (o.shape) {
    case 'line': {
      const arc = arcOf(o.points[0], o.points[1], o.bend);
      return arc ? arcBox(arc) : boxOfPoints(o.points);
    }
    case 'polyline':
    case 'freehand':
    case 'polygon':
      return boxOfPoints(o.points);
    case 'rect':
      return { x: o.x, y: o.y, w: o.w, h: o.h };
    case 'ellipse':
      return { x: o.cx - o.rx, y: o.cy - o.ry, w: 2 * o.rx, h: 2 * o.ry };
    case 'text': {
      const layout = layoutText(o.text, o.font, o.box?.w, measure);
      return { x: o.x, y: o.y, w: layout.w, h: layout.h };
    }
  }
}

/** The box around several boxes; undefined for none. */
export function unionBox(boxes: readonly Box[]): Box | undefined {
  if (boxes.length === 0) return undefined;
  return boxOfPoints(boxes.flatMap((b) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }]));
}

/**
 * The objects a marquee selects: those lying wholly inside it. "Wholly inside" (not "touching")
 * keeps a large background area from being caught by every sweep.
 */
export function marqueeHits(
  objects: readonly Selectable[],
  marquee: Box,
  measure: TextMeasure,
  symbolBox: SymbolBox,
  graphicBox?: GraphicBox,
): string[] {
  const eps = 1e-9;
  return objects
    .filter((o) => {
      const b = objectBounds(o, measure, symbolBox, graphicBox);
      return (
        b.x >= marquee.x - eps &&
        b.y >= marquee.y - eps &&
        b.x + b.w <= marquee.x + marquee.w + eps &&
        b.y + b.h <= marquee.y + marquee.h + eps
      );
    })
    .map((o) => o.id);
}

// ---- Moving ----

const movePoint = (p: Point, dx: number, dy: number): Point => ({ x: round2(p.x + dx), y: round2(p.y + dy) });

/** The object moved by dx, dy mm. */
export function translateObject<O extends Selectable>(o: O, dx: number, dy: number): O {
  if (o.kind === 'symbol') return { ...o, x: round2(o.x + dx), y: round2(o.y + dy) };
  if (o.kind === 'tacticalGraphic') return { ...o, points: o.points.map((p) => movePoint(p, dx, dy)) };
  switch (o.shape) {
    case 'line':
      return { ...o, points: [movePoint(o.points[0], dx, dy), movePoint(o.points[1], dx, dy)] };
    case 'polyline':
    case 'freehand':
    case 'polygon':
      return { ...o, points: o.points.map((p) => movePoint(p, dx, dy)) };
    case 'rect':
    case 'text':
      return { ...o, x: round2(o.x + dx), y: round2(o.y + dy) };
    case 'ellipse':
      return { ...o, cx: round2(o.cx + dx), cy: round2(o.cy + dy) };
  }
}

// ---- Resizing ----

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
export const CORNER_HANDLES: readonly Handle[] = ['nw', 'ne', 'se', 'sw'];

/** A side shorter than this is treated as having no size (a horizontal or vertical line). */
export const FLAT_MM = 0.01;
/** Resizing never makes the selection smaller than this, and never flips it. */
export const MIN_RESIZE_MM = 1;

/** Where a handle sits on a box. */
export function handlePoint(box: Box, h: Handle): Point {
  const x = h.includes('w') ? box.x : h.includes('e') ? box.x + box.w : box.x + box.w / 2;
  const y = h.includes('n') ? box.y : h.includes('s') ? box.y + box.h : box.y + box.h / 2;
  return { x, y };
}

/**
 * The new selection box when handle `h` is dragged to `p`. The opposite corner (or edge) stays put.
 * A side never gets shorter than `minMm` and never flips. A flat side (a straight horizontal or
 * vertical line) keeps its size. With `keepRatio` a corner handle scales both sides by the same
 * factor (the larger of the two), around the opposite corner.
 */
export function resizeBox(from: Box, h: Handle, p: Point, keepRatio: boolean, minMm = MIN_RESIZE_MM): Box {
  const movesX = (h.includes('w') || h.includes('e')) && from.w >= FLAT_MM;
  const movesY = (h.includes('n') || h.includes('s')) && from.h >= FLAT_MM;
  const right = from.x + from.w;
  const bottom = from.y + from.h;
  let w = from.w;
  let hh = from.h;
  if (movesX) w = Math.max(h.includes('w') ? right - p.x : p.x - from.x, Math.min(minMm, from.w));
  if (movesY) hh = Math.max(h.includes('n') ? bottom - p.y : p.y - from.y, Math.min(minMm, from.h));
  if (keepRatio && movesX && movesY) {
    const s = Math.max(w / from.w, hh / from.h);
    w = from.w * s;
    hh = from.h * s;
  }
  return {
    x: h.includes('w') && movesX ? right - w : from.x,
    y: h.includes('n') && movesY ? bottom - hh : from.y,
    w,
    h: hh,
  };
}

/** One object resized by a handle of its own frame: along its own sides, also when it is turned. */
export function resizeInFrame(
  o: Selectable,
  from: Frame,
  h: Handle,
  p: Point,
  keepRatio: boolean,
  measure: TextMeasure,
): Selectable {
  const c = centreOf(from.box);
  const to = resizeBox(from.box, h, turnPoint(p, c, -from.angle), keepRatio);
  const flat = o.kind === 'drawing' ? turnObject(o, -from.angle, c) : o;
  const scaled = keepSnug(flat, scaleObject(flat, from.box, to), measure);
  return scaled.kind === 'drawing' ? turnObject(scaled, from.angle, c) : scaled;
}

/** The drawings turned together around the middle of the box around them. */
export function turnTogether(objects: readonly Drawing[], deg: number, measure: TextMeasure): Drawing[] {
  const box = unionBox(objects.map((o) => drawingBounds(o, measure)));
  return box ? objects.map((o) => turnObject(o, deg, centreOf(box))) : [];
}

const atLeast = (n: number, min = 0.01) => Math.max(round2(n), min);

/**
 * The object scaled from the box `from` to the box `to` (each point keeps its place relative to the
 * box). Line widths and arrowheads keep their size. Text scales its font by the mean of the two
 * factors (√(sx·sy)), and its box width (if any) by the horizontal factor. A symbol scales by the same
 * mean, so it is never stretched (decision 14). A line or area moves its points; its texts keep their size.
 */
export function scaleObject<O extends Selectable>(o: O, from: Box, to: Box): O {
  const sx = from.w >= FLAT_MM ? to.w / from.w : 1;
  const sy = from.h >= FLAT_MM ? to.h / from.h : 1;
  const map = (p: Point): Point => ({
    x: round2(to.x + (p.x - from.x) * sx),
    y: round2(to.y + (p.y - from.y) * sy),
  });
  if (o.kind === 'symbol') {
    return { ...o, ...map({ x: o.x, y: o.y }), sizeMm: clampSymbolMm(o.sizeMm * Math.sqrt(sx * sy)) };
  }
  if (o.kind === 'tacticalGraphic') return { ...o, points: o.points.map(map) };
  switch (o.shape) {
    case 'line':
      return { ...o, points: [map(o.points[0]), map(o.points[1])] };
    case 'polyline':
    case 'freehand':
    case 'polygon':
      return { ...o, points: o.points.map(map) };
    // x and y are those of the rectangle before it is turned: right only while the proportions are kept.
    case 'rect': {
      const p = map({ x: o.x, y: o.y });
      return { ...o, x: p.x, y: p.y, w: atLeast(o.w * sx), h: atLeast(o.h * sy) };
    }
    case 'ellipse': {
      const c = map({ x: o.cx, y: o.cy });
      return { ...o, cx: c.x, cy: c.y, rx: atLeast(o.rx * sx), ry: atLeast(o.ry * sy) };
    }
    case 'text': {
      const p = map({ x: o.x, y: o.y });
      const k = Math.sqrt(sx * sy);
      const sizePt = Math.max(1, Math.round(o.font.sizePt * k * 10) / 10);
      return {
        ...o,
        x: p.x,
        y: p.y,
        font: { ...o.font, sizePt },
        ...(o.box ? { box: { ...o.box, w: atLeast(o.box.w * sx) } } : {}),
      };
    }
  }
}

/**
 * Text, symbols and bent lines cannot be stretched: a selection of only those always keeps its
 * proportions. (A stretched arc would no longer be part of a circle.) So do several objects with a turned
 * one among them: a turned rectangle that is stretched is no rectangle any more.
 */
export const keepsProportions = (objects: readonly Selectable[]) =>
  (objects.length > 1 && objects.some((o) => o.kind === 'drawing' && !!storedAngle(o))) ||
  (objects.length > 0 &&
    objects.every(
      (o) =>
        o.kind === 'symbol' || (o.kind === 'drawing' && (o.shape === 'text' || (o.shape === 'line' && !!o.bend))),
    ));

// ---- Duplicating ----

/** Ctrl+D places copies this far right and down of the originals. */
export const DUPLICATE_OFFSET_MM = 5;

/** A copy of the object with a new id, moved by the duplicate offset. */
export function duplicateOf<O extends Selectable>(o: O, id: string = uuidv7()): O {
  return { ...translateObject(o, DUPLICATE_OFFSET_MM, DUPLICATE_OFFSET_MM), id };
}

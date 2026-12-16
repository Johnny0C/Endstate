// The drawing tools (plan 3, choice 5 and stage 3.2) and how each one turns pointer input into a
// stored drawing object. Pure, unit-tested; SketchEditor.tsx does the pointer handling.
import type { ArrowKind, DrawStyle } from '../drawing/presets';
import type { SketchObject } from '../model/schema';
import { constrain45, dist, dragBox, pathLength, round2, roundPoint, simplify, type Point } from './geometry';
import type { TextMeasure } from './render';
import { withBox, type TextObject } from './textBox';

export type ToolId =
  | 'select'
  | 'freehand'
  | 'line'
  | 'arrow'
  | 'polyline'
  | 'rect'
  | 'circle'
  | 'ellipse'
  | 'polygon'
  | 'area'
  | 'text'
  /** Places the symbol picked in the symbol library; not in the tool bar. SymbolPlacer.tsx. */
  | 'symbol'
  /** Places the line or area picked in the Tactical graphics panel. GraphicPlacer.tsx. */
  | 'graphic';

/** How a tool is used: drag from a to b, draw a path, click points, or click once. */
export type ToolMode = 'none' | 'drag' | 'path' | 'points' | 'click';

export const TOOLS: readonly { id: ToolId; key: string; mode: ToolMode }[] = [
  { id: 'select', key: 'V', mode: 'none' },
  { id: 'freehand', key: 'P', mode: 'path' },
  { id: 'line', key: 'L', mode: 'drag' },
  { id: 'arrow', key: 'A', mode: 'drag' },
  { id: 'polyline', key: 'Y', mode: 'points' },
  { id: 'rect', key: 'R', mode: 'drag' },
  { id: 'circle', key: 'C', mode: 'drag' },
  { id: 'ellipse', key: 'E', mode: 'drag' },
  { id: 'polygon', key: 'G', mode: 'points' },
  { id: 'area', key: 'F', mode: 'path' },
  { id: 'text', key: 'T', mode: 'click' },
];

export const toolMode = (id: ToolId): ToolMode => TOOLS.find((x) => x.id === id)?.mode ?? 'none';

/** The tool for a key press (case ignored), if any. */
export function toolForKey(key: string): ToolId | undefined {
  const k = key.toUpperCase();
  return TOOLS.find((x) => x.key === k)?.id;
}

/** Freehand and filled-area strokes are simplified to within this distance (plan choice 5). */
export const SIMPLIFY_MM = 0.2;

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;
/** A drawing object without its identity and state: what a tool makes. */
export type NewShape = Drawing extends infer D
  ? D extends Drawing
    ? Omit<D, 'id' | 'layerId' | 'name' | 'hidden' | 'locked' | 'kind'>
    : never
  : never;

const stroke = (s: DrawStyle) => ({ ...s.stroke });

/** The arrowheads a line, arrow or polyline gets; 'none' is stored by leaving the field out. */
export function arrowsOf(tool: ToolId, s: DrawStyle): { startArrow?: ArrowKind; endArrow?: ArrowKind } {
  const { start, end } = tool === 'arrow' ? s.arrows.arrow : s.arrows.line;
  return {
    ...(start === 'none' ? {} : { startArrow: start }),
    ...(end === 'none' ? {} : { endArrow: end }),
  };
}

/** The border and fill of a closed shape (rectangle, circle, ellipse, polygon) or a filled area. */
export function closedPaint(tool: ToolId, s: DrawStyle) {
  const border = tool === 'area' ? s.areaBorder : s.shapeBorder;
  const fill = tool === 'area' ? s.fill : s.shapeFill;
  return { ...(border ? { stroke: stroke(s) } : {}), ...(fill ? { fill: { ...fill } } : {}) };
}

/** Where a drag tool's end point really lands: Shift snaps lines to 45°. */
export function dragEnd(tool: ToolId, a: Point, b: Point, shift: boolean): Point {
  return shift && (tool === 'line' || tool === 'arrow') ? constrain45(a, b) : b;
}

/**
 * A drag tool (line, arrow, rectangle, circle, ellipse) from `a` to `b`. Null when the drag is
 * shorter than `minMm` (a click, not a drag) or a side would be thinner than that.
 */
export function dragShape(
  tool: ToolId,
  a: Point,
  b: Point,
  shift: boolean,
  style: DrawStyle,
  minMm: number,
): NewShape | null {
  if (tool === 'line' || tool === 'arrow') {
    const p0 = roundPoint(a);
    const p1 = roundPoint(dragEnd(tool, a, b, shift));
    if (dist(p0, p1) < minMm) return null;
    const bend = style.bend[tool];
    return {
      shape: 'line',
      points: [p0, p1],
      ...(bend ? { bend } : {}),
      stroke: stroke(style),
      ...arrowsOf(tool, style),
    };
  }
  if (tool === 'rect' || tool === 'circle' || tool === 'ellipse') {
    const box = dragBox(a, b, shift || tool === 'circle');
    const x = round2(box.x);
    const y = round2(box.y);
    const w = round2(box.w);
    const h = round2(box.h);
    if (w < minMm || h < minMm) return null;
    if (tool === 'rect') return { shape: 'rect', x, y, w, h, rotation: 0, ...closedPaint(tool, style) };
    return {
      shape: 'ellipse',
      cx: round2(x + w / 2),
      cy: round2(y + h / 2),
      rx: round2(w / 2),
      ry: round2(h / 2),
      rotation: 0,
      ...closedPaint(tool, style),
    };
  }
  return null;
}

/**
 * A path tool: freehand line, or a filled area (the outline closed into a filled polygon).
 * Points are simplified; null when the stroke is too short to be meant.
 */
export function pathShape(tool: ToolId, points: readonly Point[], style: DrawStyle, minMm: number): NewShape | null {
  if (pathLength(points) < minMm) return null;
  const simple = simplify(points, SIMPLIFY_MM).map(roundPoint);
  if (tool === 'freehand') {
    return simple.length >= 2 ? { shape: 'freehand', points: simple, stroke: stroke(style) } : null;
  }
  if (tool === 'area') {
    // The closing point is implicit in a polygon: drop an end that returns to the start.
    const pts = simple.length > 3 && dist(simple[0] as Point, simple.at(-1) as Point) < minMm ? simple.slice(0, -1) : simple;
    return pts.length >= 3 ? { shape: 'polygon', points: pts, ...closedPaint(tool, style) } : null;
  }
  return null;
}

/** Adds a clicked point unless it lies on the last one (a double-click's clicks, a stray click). */
export function addPoint(points: readonly Point[], p: Point, minMm: number): Point[] {
  const last = points.at(-1);
  return last && dist(last, p) < minMm ? [...points] : [...points, p];
}

/** Where the next clicked point lands: Shift snaps the new segment to 45°. */
export function nextPoint(points: readonly Point[], p: Point, shift: boolean): Point {
  const last = points.at(-1);
  return shift && last ? constrain45(last, p) : p;
}

/** A click tool once finished: polyline (2+ points) or polygon (3+ points). */
export function pointsShape(tool: ToolId, points: readonly Point[], style: DrawStyle): NewShape | null {
  const pts = points.map(roundPoint);
  if (tool === 'polyline' && pts.length >= 2) {
    return { shape: 'polyline', points: pts, stroke: stroke(style), ...arrowsOf(tool, style) };
  }
  if (tool === 'polygon' && pts.length >= 3) return { shape: 'polygon', points: pts, ...closedPaint(tool, style) };
  return null;
}

/**
 * A text annotation whose letters start at `at`, with the style's background box (if any) around
 * them. Empty text is allowed: the editor shows it while the user types.
 */
export function makeText(at: Point, text: string, style: DrawStyle, measure: TextMeasure): TextShape {
  const p = roundPoint(at);
  const plain: TextShape = {
    shape: 'text',
    x: p.x,
    y: p.y,
    rotation: 0,
    text,
    font: { ...style.font },
    color: style.textColor,
  };
  const { fill, stroke: border } = style.textBox;
  if (!fill && !border) return plain;
  return withBox(plain, { w: 'auto', fill, stroke: border }, measure);
}
type TextShape = Omit<TextObject, 'id' | 'layerId' | 'name' | 'hidden' | 'locked' | 'kind'>;

/** Typed text as it is stored: without trailing white space. Null when nothing is left. */
export function cleanText(text: string): string | null {
  return text.trim() === '' ? null : text.replace(/\s+$/, '');
}

/** A finished text annotation. Null for empty text. */
export function textShape(at: Point, text: string, style: DrawStyle, measure: TextMeasure): NewShape | null {
  const clean = cleanText(text);
  return clean === null ? null : makeText(at, clean, style, measure);
}

// How a sketch is drawn (plan 3, stage 3.1), as pure functions so they are unit-tested:
// draw order through layers and folders, colours, dash patterns, arrowheads and text layout.
// All lengths are mm, the sketch's own units (frames show their sketch at 1:1, decision 18).
import type { LayerNode, Sketch, SketchObject } from '../model/schema';

type Point = { x: number; y: number };
type Stroke = {
  color: string;
  widthMm: number;
  dash: 'solid' | 'dashed' | 'dotted' | number[];
  cap?: 'butt' | 'round' | undefined;
};

// ---- Draw order (data model §4) ----

export interface DrawGroup {
  /** 'base' for the base level, else the layer id. */
  key: string;
  opacity: number;
  objects: SketchObject[];
}

/**
 * The groups to draw, bottom first: the base level (objects without a layer, in `Sketch.objects`
 * order), then the layers from the bottom of the tree to the top. A layer is drawn only if it and
 * all its folders are visible. Hidden objects are left out.
 */
export function drawOrder(sketch: Sketch): DrawGroup[] {
  const byId = new Map(sketch.objects.map((o) => [o.id, o]));
  const shown = (o: SketchObject | undefined): o is SketchObject => o !== undefined && !o.hidden;
  const base: DrawGroup = {
    key: 'base',
    opacity: 1,
    objects: sketch.objects.filter((o) => o.layerId === undefined && !o.hidden),
  };
  // The tree lists the top first; collect visible layers top-down, then reverse.
  const layers: DrawGroup[] = [];
  const walk = (nodes: readonly LayerNode[], visible: boolean) => {
    for (const node of nodes) {
      if (node.kind === 'folder') {
        walk(node.children, visible && node.visible);
      } else if (visible && node.visible) {
        layers.push({
          key: node.id,
          opacity: node.opacity,
          objects: node.objectIds.map((id) => byId.get(id)).filter(shown),
        });
      }
    }
  };
  walk(sketch.layerTree, true);
  return [base, ...layers.reverse()];
}

// ---- Colour ----

/**
 * Splits `#RRGGBB` or `#RRGGBBAA` into a 6-digit colour and an opacity, because PDF export
 * (Phase 8) handles separate opacity more reliably than 8-digit hex.
 */
export function splitColor(color: string): { color: string; opacity: number } {
  if (color.length === 9) {
    const alpha = parseInt(color.slice(7, 9), 16) / 255;
    return { color: color.slice(0, 7), opacity: Math.round(alpha * 1000) / 1000 };
  }
  return { color, opacity: 1 };
}

// ---- Strokes ----

/** The SVG dash pattern for a line style, in mm, scaled by the line width so it stays readable. */
export function dashArray(dash: Stroke['dash'], widthMm: number): string | undefined {
  if (dash === 'solid') return undefined;
  if (dash === 'dashed') return `${fmt(Math.max(3 * widthMm, 1.5))} ${fmt(Math.max(2 * widthMm, 1))}`;
  // A dot is a zero-length dash with a round cap; the gap is measured between dot centres.
  if (dash === 'dotted') return `0 ${fmt(Math.max(2 * widthMm, 0.6))}`;
  return dash.map(fmt).join(' ');
}

/** SVG stroke attributes for a stroke. Dotted lines need round caps to show dots. */
export function strokeAttrs(stroke: Stroke) {
  const { color, opacity } = splitColor(stroke.color);
  return {
    stroke: color,
    strokeOpacity: opacity === 1 ? undefined : opacity,
    strokeWidth: stroke.widthMm,
    strokeDasharray: dashArray(stroke.dash, stroke.widthMm),
    strokeLinecap: stroke.dash === 'dotted' ? ('round' as const) : (stroke.cap ?? 'butt'),
    strokeLinejoin: 'round' as const,
  };
}

// ---- Arrowheads ----

/** Arrowhead length in mm for a line width: grows with the line, never too small to see. */
export function arrowLength(widthMm: number): number {
  return 2.5 + 3 * widthMm;
}

/**
 * An arrowhead at `tip`, pointing away from `from`: the three points of its triangle (tip first).
 * Undefined when the two points coincide (no direction).
 */
export function arrowHead(from: Point, tip: Point, widthMm: number): [Point, Point, Point] | undefined {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return undefined;
  const ux = dx / len;
  const uy = dy / len;
  const l = arrowLength(widthMm);
  const half = l * 0.45;
  const bx = tip.x - ux * l;
  const by = tip.y - uy * l;
  return [tip, { x: bx - uy * half, y: by + ux * half }, { x: bx + uy * half, y: by - ux * half }];
}

/**
 * The line's points with its ends pulled back under filled arrowheads, so the line's square end
 * never shows past the point of the head.
 */
export function shaftPoints(
  points: readonly Point[],
  startArrow: 'none' | 'open' | 'filled' | undefined,
  endArrow: 'none' | 'open' | 'filled' | undefined,
  widthMm: number,
): Point[] {
  const out = points.map((p) => ({ ...p }));
  const pull = arrowLength(widthMm) * 0.6;
  const shorten = (end: number, prev: number) => {
    const a = out[prev];
    const b = out[end];
    if (!a || !b) return;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= pull) return;
    b.x -= ((b.x - a.x) / len) * pull;
    b.y -= ((b.y - a.y) / len) * pull;
  };
  if (endArrow === 'filled') shorten(out.length - 1, out.length - 2);
  if (startArrow === 'filled') shorten(0, 1);
  return out;
}

// ---- Text (master prompt §6.6) ----

export const PT_TO_MM = 25.4 / 72;
export const TEXT_LINE_HEIGHT = 1.2;
/** Space between a text's background box and its letters. */
export const TEXT_PADDING_MM = 1;

export interface FontSpec {
  family: string;
  sizePt: number;
  bold: boolean;
  italic: boolean;
}

/** Width in mm of `text` in `font`. */
export type TextMeasure = (text: string, font: FontSpec) => number;

export interface TextLayout {
  sizeMm: number;
  lineHeightMm: number;
  lines: string[];
  /** The text block's box (background), top-left at the object's x/y. */
  w: number;
  h: number;
  padding: number;
  /** x of each line's anchor, relative to the object's x. */
  anchorX: number;
  anchor: 'start' | 'middle' | 'end';
  /** y of the first line's baseline, relative to the object's y. */
  firstBaseline: number;
}

/** Breaks a paragraph into lines no wider than `maxMm`. A word wider than a line gets its own line. */
export function wrapWords(paragraph: string, maxMm: number, width: (s: string) => number): string[] {
  const words = paragraph.split(/ +/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && width(candidate) > maxMm) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  lines.push(current);
  return lines;
}

/**
 * Lays out a text object: its lines, box and anchors. With a box (`box.w`), lines wrap to the box
 * width inside the padding; without, only line breaks typed by the user start new lines, and the
 * box is as wide as the widest line.
 */
export function layoutText(
  text: string,
  font: FontSpec & { align: 'left' | 'center' | 'right' },
  boxW: number | undefined,
  measure: TextMeasure,
): TextLayout {
  const sizeMm = font.sizePt * PT_TO_MM;
  const lineHeightMm = sizeMm * TEXT_LINE_HEIGHT;
  const padding = boxW === undefined ? 0 : TEXT_PADDING_MM;
  const width = (s: string) => measure(s, font);
  const paragraphs = text.split('\n');
  const lines =
    boxW === undefined
      ? paragraphs
      : paragraphs.flatMap((p) => wrapWords(p, Math.max(0, boxW - 2 * padding), width));
  const w = boxW ?? Math.max(0, ...lines.map(width));
  const h = lines.length * lineHeightMm + 2 * padding;
  const anchor = font.align === 'center' ? 'middle' : font.align === 'right' ? 'end' : 'start';
  const anchorX = font.align === 'center' ? w / 2 : font.align === 'right' ? w - padding : padding;
  // Baseline: the line box is centred on the letters; 0.8 em is a typical ascent for these fonts.
  const firstBaseline = padding + (lineHeightMm - sizeMm) / 2 + 0.8 * sizeMm;
  return { sizeMm, lineHeightMm, lines, w, h, padding, anchorX, anchor, firstBaseline };
}

const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

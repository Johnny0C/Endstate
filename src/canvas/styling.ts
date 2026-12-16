// Styling (plan 3, stage 3.4; master prompt §6.3–6.6): what the Properties panel shows for a set of
// drawing objects (one common value, or 'mixed') and what a change does to each of them. Pure,
// unit-tested. A change only touches the objects it applies to: a fill does nothing to a line.
//
// The style for new objects goes through the same code: the panel shows a sample of what the picked
// tool makes, and a change to that sample is read back into the style.
import type { ArrowKind, Dash, DrawStyle, FontFamily, LineStyle } from '../drawing/presets';
import type { SketchObject } from '../model/schema';
import { toObject } from './objectOps';
import type { TextMeasure } from './render';
import { isSnug, withBox, type TextObject } from './textBox';
import { dragShape, makeText, pathShape, pointsShape, type NewShape, type ToolId } from './tools';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;
type Stroke = NonNullable<Extract<Drawing, { shape: 'rect' }>['stroke']>;
type Font = TextObject['font'];
type Closed = Extract<Drawing, { shape: 'polygon' | 'rect' | 'ellipse' }>;

// ---- Changes ----

/** `color` is #RRGGBB and keeps the transparency; 'none' removes the paint where that is allowed. */
export interface PaintPatch {
  color?: string;
  /** 0 (opaque) to 100 (invisible). */
  transparency?: number;
}
export interface StrokePatch extends PaintPatch {
  widthMm?: number;
  dash?: Dash;
}
export interface StylePatch {
  stroke?: StrokePatch;
  fill?: PaintPatch;
  arrows?: { start?: ArrowKind; end?: ArrowKind };
  /** Degrees; only lines and arrows bend, not polylines. */
  bend?: number;
  font?: Partial<Font>;
  textColor?: PaintPatch;
  boxFill?: PaintPatch;
  boxStroke?: StrokePatch;
  /** The text box's own width in mm, or 'auto': as wide as the text. */
  boxWidth?: number | 'auto';
}

/** A colour's transparency in whole percent. */
export function transparencyOf(color: string): number {
  const alpha = color.length === 9 ? parseInt(color.slice(7), 16) : 255;
  return Math.round((1 - alpha / 255) * 100);
}

/** The colour with this transparency; an opaque colour is stored with 6 digits. */
export function withTransparency(color: string, pct: number): string {
  const alpha = Math.round((1 - Math.min(100, Math.max(0, pct)) / 100) * 255);
  const rgb = color.slice(0, 7);
  return alpha === 255 ? rgb : rgb + alpha.toString(16).toUpperCase().padStart(2, '0');
}

function paint(prev: string | undefined, patch: PaintPatch): string | undefined {
  if (patch.color === 'none') return undefined;
  const rgb = patch.color ?? prev;
  if (rgb === undefined) return undefined; // Transparency of a paint that is not there.
  return withTransparency(rgb, patch.transparency ?? (prev === undefined ? 0 : transparencyOf(prev)));
}

const NEW_BORDER: LineStyle = { color: '#000000', widthMm: 0.5, dash: 'solid' };

/** A missing border only appears when a colour is picked; its width and dash then come from `fresh`. */
function strokePaint(prev: Stroke | undefined, patch: StrokePatch | undefined, fresh: LineStyle): Stroke | undefined {
  if (!patch) return prev;
  const color = paint(prev?.color, patch);
  if (color === undefined) return undefined;
  return {
    ...(prev ?? fresh),
    color,
    ...(patch.widthMm === undefined ? {} : { widthMm: patch.widthMm }),
    ...(patch.dash === undefined ? {} : { dash: patch.dash }),
  };
}

function fillPaint(prev: { color: string } | undefined, patch: PaintPatch | undefined) {
  if (!patch) return prev;
  const color = paint(prev?.color, patch);
  return color === undefined ? undefined : { color };
}

/**
 * The object with the change applied; the same object when nothing changes. A line always keeps its
 * stroke, and a closed shape always keeps a border or a fill: nothing becomes invisible.
 */
export function applyStyle<O extends Drawing>(
  o: O,
  patch: StylePatch,
  measure: TextMeasure,
  fresh: LineStyle = NEW_BORDER,
): O {
  const next = restyle(o, patch, measure, fresh) as O;
  return JSON.stringify(next) === JSON.stringify(o) ? o : next;
}

function restyle(o: Drawing, patch: StylePatch, measure: TextMeasure, fresh: LineStyle): Drawing {
  switch (o.shape) {
    case 'line':
    case 'polyline': {
      const next = { ...o, stroke: strokePaint(o.stroke, patch.stroke, fresh) ?? o.stroke };
      if (patch.arrows?.start) next.startArrow = patch.arrows.start;
      if (patch.arrows?.end) next.endArrow = patch.arrows.end;
      if (next.startArrow === 'none') delete next.startArrow;
      if (next.endArrow === 'none') delete next.endArrow;
      if (patch.bend !== undefined && next.shape === 'line') {
        if (patch.bend) next.bend = patch.bend;
        else delete next.bend;
      }
      return next;
    }
    case 'freehand':
      return { ...o, stroke: strokePaint(o.stroke, patch.stroke, fresh) ?? o.stroke };
    case 'polygon':
    case 'rect':
    case 'ellipse': {
      const stroke = strokePaint(o.stroke, patch.stroke, fresh);
      const fill = fillPaint(o.fill, patch.fill);
      if (!stroke && !fill) return o;
      const next: Closed = { ...o };
      if (stroke) next.stroke = stroke;
      else delete next.stroke;
      if (fill) next.fill = fill;
      else delete next.fill;
      return next;
    }
    case 'text': {
      const next: TextObject = {
        ...o,
        font: { ...o.font, ...patch.font },
        color: (patch.textColor && paint(o.color, patch.textColor)) ?? o.color,
      };
      const width = patch.boxWidth ?? (!o.box || isSnug(o, measure) ? 'auto' : o.box.w);
      return withBox(
        next,
        {
          w: width,
          fill: fillPaint(o.box?.fill, patch.boxFill),
          stroke: strokePaint(o.box?.stroke, patch.boxStroke, fresh),
        },
        measure,
      );
    }
  }
}

/** The objects a change really alters, altered. */
export function restyled(objects: readonly Drawing[], patch: StylePatch, measure: TextMeasure): Drawing[] {
  return objects.flatMap((o) => {
    const next = applyStyle(o, patch, measure);
    return next === o ? [] : [next];
  });
}

// ---- What the panel shows ----

export type Common<T> = T | 'mixed';
export interface PaintSummary {
  /** #RRGGBB, or 'none'. */
  color: Common<string>;
  /** Of the objects that have this paint; undefined when none has. */
  transparency: Common<number> | undefined;
  /** Whether 'none' may be picked. */
  removable: boolean;
}
export interface StrokeSummary extends PaintSummary {
  widthMm: Common<number> | undefined;
  dash: Common<Dash> | undefined;
}
export interface StyleSummary {
  stroke?: StrokeSummary;
  /** Only closed shapes have the stroke: the panel calls it a border. */
  strokeIsBorder: boolean;
  fill?: PaintSummary;
  arrows?: { start: Common<ArrowKind>; end: Common<ArrowKind> };
  /** Of the lines and arrows; undefined when there are none. */
  bend?: Common<number>;
  text?: {
    family: Common<FontFamily>;
    sizePt: Common<number>;
    bold: Common<boolean>;
    italic: Common<boolean>;
    underline: Common<boolean>;
    align: Common<Font['align']>;
    color: PaintSummary;
    boxFill: PaintSummary;
    boxStroke: StrokeSummary;
    boxWidth: Common<number | 'auto'>;
  };
}

function common<T>(values: readonly T[]): Common<T> | undefined {
  const first = values[0];
  if (first === undefined) return undefined;
  return values.every((v) => v === first) ? first : 'mixed';
}

function paintSummary(colors: readonly (string | undefined)[], removable: boolean): PaintSummary {
  return {
    color: common(colors.map((c) => c?.slice(0, 7).toUpperCase() ?? 'none')) ?? 'none',
    transparency: common(colors.filter((c) => c !== undefined).map(transparencyOf)),
    removable,
  };
}

function strokeSummary(strokes: readonly (Stroke | undefined)[], removable: boolean): StrokeSummary {
  const present = strokes.filter((s) => s !== undefined);
  return {
    ...paintSummary(strokes.map((s) => s?.color), removable),
    widthMm: common(present.map((s) => s.widthMm)),
    // A custom dash pattern (a list of lengths) has no name in the panel.
    dash: common(present.map((s) => (typeof s.dash === 'string' ? s.dash : 'mixed'))),
  };
}

export function summarize(objects: readonly Drawing[], measure: TextMeasure): StyleSummary {
  const stroked = objects.filter((o) => o.shape !== 'text');
  const closed = objects.filter((o) => o.shape === 'polygon' || o.shape === 'rect' || o.shape === 'ellipse');
  const lines = objects.filter((o) => o.shape === 'line' || o.shape === 'polyline');
  const texts = objects.filter((o) => o.shape === 'text');
  const straight = objects.filter((o) => o.shape === 'line');
  const all = <T,>(values: readonly T[]) => common(values) as Common<T>;
  return {
    strokeIsBorder: stroked.length === closed.length,
    ...(stroked.length
      ? {
          stroke: strokeSummary(
            stroked.map((o) => o.stroke),
            stroked.length === closed.length && closed.every((o) => o.fill),
          ),
        }
      : {}),
    ...(closed.length
      ? { fill: paintSummary(closed.map((o) => o.fill?.color), closed.every((o) => o.stroke)) }
      : {}),
    ...(lines.length
      ? {
          arrows: {
            start: all(lines.map((o) => o.startArrow ?? 'none')),
            end: all(lines.map((o) => o.endArrow ?? 'none')),
          },
        }
      : {}),
    ...(straight.length ? { bend: all(straight.map((o) => o.bend ?? 0)) } : {}),
    ...(texts.length
      ? {
          text: {
            family: all(texts.map((o) => o.font.family)),
            sizePt: all(texts.map((o) => o.font.sizePt)),
            bold: all(texts.map((o) => o.font.bold)),
            italic: all(texts.map((o) => o.font.italic)),
            underline: all(texts.map((o) => o.font.underline)),
            align: all(texts.map((o) => o.font.align)),
            color: paintSummary(texts.map((o) => o.color), false),
            boxFill: paintSummary(texts.map((o) => o.box?.fill?.color), true),
            boxStroke: strokeSummary(texts.map((o) => o.box?.stroke), true),
            boxWidth: all(texts.map((o) => (!o.box || isSnug(o, measure) ? ('auto' as const) : o.box.w))),
          },
        }
      : {}),
  };
}

// ---- The style for new objects ----

/** What the tool makes with this style, as an object the panel can show; undefined for Select. */
export function sampleOf(tool: ToolId, style: DrawStyle, measure: TextMeasure): Drawing | undefined {
  const a = { x: 0, y: 0 };
  const corners = [a, { x: 10, y: 0 }, { x: 10, y: 10 }];
  let shape: NewShape | null;
  if (tool === 'select' || tool === 'symbol' || tool === 'graphic') return undefined;
  if (tool === 'text') shape = makeText(a, 'Text', style, measure);
  else if (tool === 'freehand' || tool === 'area') shape = pathShape(tool, corners, style, 1);
  else if (tool === 'polyline' || tool === 'polygon') shape = pointsShape(tool, corners, style);
  else shape = dragShape(tool, a, { x: 10, y: 10 }, false, style, 1);
  return shape ? (toObject(shape, undefined, 'sample') as Drawing) : undefined;
}

/** The style after a change made while `tool` is picked. */
export function patchDrawStyle(tool: ToolId, style: DrawStyle, patch: StylePatch, measure: TextMeasure): DrawStyle {
  const sample = sampleOf(tool, style, measure);
  if (!sample) return style;
  const next = applyStyle(sample, patch, measure, style.stroke);
  const line = (s: Stroke): LineStyle => ({
    color: s.color,
    widthMm: s.widthMm,
    dash: typeof s.dash === 'string' ? s.dash : 'solid',
  });
  switch (next.shape) {
    case 'line':
    case 'polyline':
      return {
        ...style,
        stroke: line(next.stroke),
        ...(next.shape === 'line'
          ? { bend: { ...style.bend, [tool === 'arrow' ? 'arrow' : 'line']: next.bend ?? 0 } }
          : {}),
        arrows: {
          ...style.arrows,
          [tool === 'arrow' ? 'arrow' : 'line']: { start: next.startArrow ?? 'none', end: next.endArrow ?? 'none' },
        },
      };
    case 'freehand':
      return { ...style, stroke: line(next.stroke) };
    case 'polygon':
    case 'rect':
    case 'ellipse': {
      const stroke = next.stroke ? line(next.stroke) : style.stroke;
      // A filled area always stays filled, also when it has a border.
      if (tool === 'area') return { ...style, stroke, areaBorder: !!next.stroke, fill: next.fill ?? style.fill };
      return { ...style, stroke, shapeBorder: !!next.stroke, shapeFill: next.fill };
    }
    case 'text':
      return {
        ...style,
        font: next.font,
        textColor: next.color,
        textBox: { fill: next.box?.fill, stroke: next.box?.stroke && line(next.box.stroke) },
      };
  }
}

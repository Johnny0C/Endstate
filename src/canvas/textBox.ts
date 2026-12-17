// The optional background box of a text annotation (master prompt §6.6, plan 3 stage 3.4).
// A box is either "snug" (exactly as wide as its text needs, so it grows and shrinks with the text)
// or has a width of its own, in which the text wraps. Only the width is stored: a box counts as snug
// when its width is the one its text needs. Pure functions in mm, unit-tested.
import type { SketchObject } from '../model/schema';
import { round2 } from './geometry';
import { layoutText, TEXT_PADDING_MM, type TextMeasure } from './render';
import { turnPoint } from './turn';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;
export type TextObject = Extract<Drawing, { shape: 'text' }>;
export type TextBox = NonNullable<TextObject['box']>;
type TextPart = Pick<TextObject, 'x' | 'y' | 'text' | 'font' | 'box'> & { rotation?: number };

/** The box width `text` needs to stay unwrapped: rounded up, so rounding never causes a wrap. */
export function snugWidth(text: string, font: TextObject['font'], measure: TextMeasure): number {
  const { w } = layoutText(text, font, undefined, measure);
  return Math.ceil((w + 2 * TEXT_PADDING_MM + 0.02) * 10) / 10;
}

export function isSnug(o: Pick<TextObject, 'text' | 'font' | 'box'>, measure: TextMeasure): boolean {
  return !!o.box && Math.abs(o.box.w - snugWidth(o.text, o.font, measure)) <= 0.15;
}

/**
 * The text with another box: its width in mm or 'auto' (snug), and its fill and border. Without fill,
 * border and own width there is no box. The letters stay where they are when a box comes or goes.
 */
export function withBox<O extends TextPart>(
  o: O,
  box: { w: number | 'auto'; fill?: TextBox['fill'] | undefined; stroke?: TextBox['stroke'] | undefined },
  measure: TextMeasure,
): O {
  const next = { ...o };
  delete next.box;
  if (box.fill || box.stroke || box.w !== 'auto') {
    next.box = {
      w: box.w === 'auto' ? snugWidth(o.text, o.font, measure) : box.w,
      ...(box.stroke ? { stroke: { ...box.stroke } } : {}),
      ...(box.fill ? { fill: { ...box.fill } } : {}),
    };
  }
  const shift = (o.box ? TEXT_PADDING_MM : 0) - (next.box ? TEXT_PADDING_MM : 0);
  if (shift) {
    const d = turnPoint({ x: shift, y: shift }, { x: 0, y: 0 }, o.rotation ?? 0);
    next.x = round2(o.x + d.x);
    next.y = round2(o.y + d.y);
  }
  return next;
}

/** After a change of text, font or size: a box that was snug around `before` is made snug again. */
export function keepSnug<O extends SketchObject>(
  before: SketchObject,
  after: O,
  measure: TextMeasure,
): O {
  if (before.kind !== 'drawing' || after.kind !== 'drawing') return after;
  if (before.shape !== 'text' || after.shape !== 'text' || !after.box || !isSnug(before, measure)) return after;
  return { ...after, box: { ...after.box, w: snugWidth(after.text, after.font, measure) } };
}

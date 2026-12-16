// The text fields of single control measures (symbol set 25): which ones a symbol has, where its own
// template in the standard puts them, and drawing them there (plan 4, stage 4.3b; decision 33). The
// library leaves several out and draws others much larger, so for these symbols it gets no texts at all.
// The data was read by hand from the templates: data/app6e-v1/point-fields.json.
import data from '../../data/app6e-v1/point-fields.json';
import type { Picture } from './engine';
import type { SvgPart } from './svgParts';
import { textWidth } from './textWidth';

interface Place {
  x: number;
  /** The middle of the capitals. */
  y: number;
  size: number;
  anchor?: 'start' | 'end';
  bold?: boolean;
  /** The room inside the symbol: a longer text gets smaller letters. */
  fit?: number;
  /** Missing = the colour of the symbol's lines. */
  color?: 'black';
  /** A field that follows on the same line, e.g. the extension of a target number. */
  with?: string;
}
/** No place: drawn by the library (Q, the arrow for the direction of movement). */
export type FieldSlot = { field: string } & (Place | { x?: undefined });

interface PointFieldData {
  layouts: Record<string, FieldSlot[]>;
  points: Record<string, { page: number; layout: string }>;
  /** By printed page: the templates that have no text fields. */
  noFields: Record<string, string[]>;
  /** Without a template in Chapter 8, or not found there. No fields are offered. */
  notRead: Record<string, string>;
}
export const pointFieldData = data as unknown as PointFieldData;

const NONE: readonly FieldSlot[] = [];

/** The slots in the symbol's template, N (hostile) included. */
export function pointSlots(entity: string): readonly FieldSlot[] {
  const point = pointFieldData.points[entity];
  return (point && pointFieldData.layouts[point.layout]) ?? NONE;
}

/** The ids of the fields that the user can fill in. N is not one of them: it follows the identity. */
export function pointFieldIds(entity: string): string[] {
  return pointSlots(entity)
    .flatMap((s) => ('with' in s && s.with ? [s.field, s.with] : [s.field]))
    .filter((id) => id !== 'N');
}

/** Field N: "ENY" on a hostile symbol. */
const HOSTILE = '6';
const ENEMY = 'ENY';
/** Half the height of the capitals, as a part of the font size. */
const HALF_CAPITAL = 0.358;
const tenth = (n: number) => Math.round(n * 10) / 10;

// The sides of the static minefield's box, which the standard breaks for field N.
const MINEFIELD = '270701';
const MINEFIELD_BOX = 'm 25,65 0,70 150,0 0,-70 z';
const MINEFIELD_BROKEN = 'M 25,91 V 65 H 175 V 91 M 175,109 V 135 H 25 V 109';

// The stem of the library's direction arrow runs down from the symbol's point, right through the place
// of field Y. With a text there it starts under the text, as in the standard's examples.
const STEM = 'M 100,100l0,100';
const STEM_UNDER_Y = 'M 100,125 l 0,75';

const paintOf = (parts: readonly SvgPart[]): string => {
  for (const p of parts) {
    const paint = p.tag === 'g' ? paintOf(p.children) : (p.attrs.stroke ?? p.attrs.fill);
    if (paint && paint !== 'none') return paint;
    if (p.attrs.fill && p.attrs.fill !== 'none') return p.attrs.fill;
  }
  return '';
};

/** The drawing with the symbol's texts where its template has them. */
export function withPointFields(
  picture: Picture,
  entity: string,
  texts: Readonly<Record<string, string>>,
  identity: string,
): Picture {
  const slots = pointSlots(entity);
  const enemy = identity === HOSTILE;
  const lines = paintOf(picture.parts) || 'black';
  let { x: x1, y: y1 } = picture.bounds;
  let x2 = x1 + picture.bounds.w;
  let y2 = y1 + picture.bounds.h;
  const added: SvgPart[] = [];
  for (const slot of slots) {
    if (slot.x === undefined) continue;
    let text = slot.field === 'N' ? (enemy ? ENEMY : '') : (texts[slot.field] ?? '');
    if (slot.with) text += texts[slot.with] ?? '';
    if (!text) continue;
    const bold = !!slot.bold;
    let { x } = slot;
    // A period: "from -" with the end under it, and both starts in line.
    if (slot.field === 'W' && texts.W1) text += ' -';
    if (slot.field === 'W1' && texts.W && slot.anchor === 'end') x -= textWidth(' -', slot.size, bold);
    const natural = textWidth(text, slot.size, bold);
    const size = slot.fit && natural > slot.fit ? (slot.size * slot.fit) / natural : slot.size;
    const w = Math.min(natural, slot.fit ?? natural);
    const left = slot.anchor === 'start' ? x : slot.anchor === 'end' ? x - w : x - w / 2;
    x1 = Math.min(x1, left - 2);
    x2 = Math.max(x2, left + w + 2);
    y1 = Math.min(y1, slot.y - size / 2 - 2);
    y2 = Math.max(y2, slot.y + size / 2 + 2);
    added.push({
      tag: 'text',
      text,
      attrs: {
        x: String(tenth(x)),
        y: String(tenth(slot.y + size * HALF_CAPITAL)),
        textAnchor: slot.anchor ?? 'middle',
        fontSize: String(Math.floor(size * 100) / 100),
        ...(bold ? { fontWeight: 'bold' } : {}),
        fill: slot.color ?? lines,
      },
    });
  }
  if (added.length === 0) return picture;
  const redraw = (from: string, to: string) => (p: SvgPart) =>
    p.tag === 'path' && p.attrs.d === from ? { ...p, attrs: { ...p.attrs, d: to } } : p;
  let { parts } = picture;
  if (enemy && entity === MINEFIELD) parts = parts.map(redraw(MINEFIELD_BOX, MINEFIELD_BROKEN));
  if (texts.Y) parts = parts.map(redraw(STEM, STEM_UNDER_Y));
  return {
    ...picture,
    parts: [...parts, ...added],
    bounds: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 },
  };
}

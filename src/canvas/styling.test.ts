// Styling (plan 3, stage 3.4): what a change does to each shape, mixed selections, text boxes that
// stay as wide as their text, and the style for new objects.
import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, type DrawStyle } from '../drawing/presets';
import { DrawingObjectSchema, type SketchObject } from '../model/schema';
import { toObject } from './objectOps';
import { layoutText, type TextMeasure } from './render';
import {
  applyStyle,
  patchDrawStyle,
  restyled,
  sampleOf,
  summarize,
  transparencyOf,
  withTransparency,
  type StylePatch,
} from './styling';
import { isSnug, keepSnug, type TextObject } from './textBox';
import { dragShape, makeText, pathShape, pointsShape, textShape, TOOLS, type ToolId } from './tools';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;
/** Every character is 2 mm wide at 12 pt, and scales with the size; bold is wider. */
const measure: TextMeasure = (s, f) => s.length * 2 * (f.sizePt / 12) * (f.bold ? 1.1 : 1);
const S = DEFAULT_STYLE;
const make = (tool: ToolId, style: DrawStyle = S) => sampleOf(tool, style, measure) as Drawing;
const apply = <O extends Drawing>(o: O, patch: StylePatch) => {
  const next = applyStyle(o, patch, measure);
  const withId = { ...next, id: '01890a5d-ac96-774b-bcce-000000000001' };
  expect(DrawingObjectSchema.safeParse(withId).error).toBeUndefined();
  return next;
};
const text = (s: string, style: DrawStyle = S) => toObject(makeText({ x: 20, y: 30 }, s, style, measure), undefined) as TextObject;

describe('transparency', () => {
  it('is stored as alpha, and every whole percent survives a round trip', () => {
    expect(withTransparency('#0070C0', 60)).toBe('#0070C066');
    expect(withTransparency('#0070C066', 0)).toBe('#0070C0');
    for (let p = 0; p <= 100; p++) expect(transparencyOf(withTransparency('#123456', p))).toBe(p);
  });
});

describe('applyStyle', () => {
  it('styles a line: colour keeps transparency, width, dash and arrowheads', () => {
    let o = apply(make('line'), { stroke: { transparency: 50 } });
    o = apply(o, { stroke: { color: '#D00000' } });
    o = apply(o, { stroke: { widthMm: 1.5, dash: 'dashed' } });
    expect(o).toMatchObject({ stroke: { color: '#D0000080', widthMm: 1.5, dash: 'dashed' } });
    o = apply(o, { arrows: { start: 'open', end: 'filled' } });
    expect(o).toMatchObject({ startArrow: 'open', endArrow: 'filled' });
    expect('endArrow' in apply(o, { arrows: { end: 'none' } })).toBe(false);
  });

  it('a line keeps its stroke, and a shape keeps a border or a fill', () => {
    const line = make('line');
    expect(applyStyle(line, { stroke: { color: 'none' } }, measure)).toBe(line);
    const rect = make('rect');
    expect(applyStyle(rect, { stroke: { color: 'none' } }, measure)).toBe(rect);
    const filled = apply(rect, { fill: { color: '#E6B800' } });
    expect(filled).toMatchObject({ fill: { color: '#E6B800' } });
    const borderless = apply(filled, { stroke: { color: 'none' } });
    expect('stroke' in borderless).toBe(false);
    expect(applyStyle(borderless, { fill: { color: 'none' } }, measure)).toBe(borderless);
    // Width alone does not bring a border back; a colour does.
    expect(applyStyle(borderless, { stroke: { widthMm: 2 } }, measure)).toBe(borderless);
    expect(apply(borderless, { stroke: { color: '#008A3E' } })).toMatchObject({
      stroke: { color: '#008A3E', widthMm: 0.5, dash: 'solid' },
    });
  });

  it('a change that does not apply, or changes nothing, returns the same object', () => {
    const line = make('line');
    expect(applyStyle(line, { fill: { color: '#D00000' }, font: { bold: true } }, measure)).toBe(line);
    const o = text('Doel');
    expect(applyStyle(o, { stroke: { color: '#D00000' } }, measure)).toBe(o);
    expect(restyled([line, o], { stroke: { color: '#000000' } }, measure)).toEqual([]);
    expect(restyled([line, o, make('rect')], { stroke: { widthMm: 3 } }, measure)).toHaveLength(2);
  });
});

describe('text box', () => {
  it('a background fits the text, leaves the letters in place, and goes away again', () => {
    const o = text('Doel');
    const boxed = apply(o, { boxFill: { color: '#FFFFFF' } });
    expect(boxed.box).toMatchObject({ fill: { color: '#FFFFFF' } });
    expect(isSnug(boxed, measure)).toBe(true);
    const a = layoutText(o.text, o.font, undefined, measure);
    const b = layoutText(boxed.text, boxed.font, boxed.box?.w, measure);
    expect(boxed.x + b.anchorX).toBeCloseTo(o.x + a.anchorX);
    expect(boxed.y + b.firstBaseline).toBeCloseTo(o.y + a.firstBaseline);
    expect(apply(boxed, { boxFill: { color: 'none' } })).toEqual(o);
  });

  it('a snug box follows the text, its size and its weight, without wrapping', () => {
    const boxed = apply(text('Brug bij Noord'), { boxFill: { color: '#FFFFFF' } });
    for (const next of [
      apply(boxed, { font: { sizePt: 17.3 } }),
      apply(boxed, { font: { bold: true } }),
      keepSnug(boxed, { ...boxed, text: 'Brug bij Noord is bezet' }, measure),
    ]) {
      expect(next.box?.w).not.toBe(boxed.box?.w);
      expect(layoutText(next.text, next.font, next.box?.w, measure).lines).toHaveLength(1);
    }
  });

  it('an own width wraps and stays; "auto" makes it fit again', () => {
    const wide = apply(text('Brug bij Noord'), { boxWidth: 15 });
    expect(wide.box).toEqual({ w: 15 });
    expect(layoutText(wide.text, wide.font, 15, measure).lines.length).toBeGreaterThan(1);
    expect(apply(wide, { font: { bold: true } }).box?.w).toBe(15);
    expect(apply(wide, { boxFill: { color: '#D00000' } }).box).toMatchObject({ w: 15 });
    expect(apply(wide, { boxWidth: 'auto' }).box).toBeUndefined();
  });
});

describe('summarize', () => {
  it('shows common values, and "mixed" where the objects differ', () => {
    const a = apply(make('line'), { stroke: { color: '#D00000' } });
    const b = apply(make('rect'), { fill: { color: '#0070C0', transparency: 60 } });
    const s = summarize([a, b], measure);
    expect(s.strokeIsBorder).toBe(false);
    expect(s.stroke).toMatchObject({ color: 'mixed', transparency: 0, widthMm: 0.5, dash: 'solid', removable: false });
    expect(s.fill).toMatchObject({ color: '#0070C0', removable: true });
    expect(s.arrows).toEqual({ start: 'none', end: 'none' });
    expect(s.text).toBeUndefined();
  });

  it('a lone rectangle has a border that cannot be removed until it is filled', () => {
    const rect = make('rect');
    expect(summarize([rect], measure)).toMatchObject({ strokeIsBorder: true, stroke: { removable: false }, fill: { color: 'none' } });
    const filled = apply(rect, { fill: { color: '#FFFFFF' } });
    expect(summarize([filled], measure).stroke?.removable).toBe(true);
    expect(summarize([rect, filled], measure).fill?.color).toBe('mixed');
  });
});

describe('the style for new objects', () => {
  it('each tool has a sample that matches its stored object; Select has none', () => {
    expect(sampleOf('select', S, measure)).toBeUndefined();
    for (const { id } of TOOLS) if (id !== 'select') apply(make(id), {});
  });

  it('line colour is shared; arrowheads are kept apart for arrows and lines', () => {
    let s = patchDrawStyle('arrow', S, { stroke: { color: '#D00000' }, arrows: { start: 'open' } }, measure);
    expect(make('line', s)).toMatchObject({ stroke: { color: '#D00000' } });
    expect('startArrow' in make('line', s)).toBe(false);
    s = patchDrawStyle('line', s, { arrows: { end: 'open' } }, measure);
    expect(pointsShape('polyline', [{ x: 0, y: 0 }, { x: 9, y: 9 }], s)).toMatchObject({ endArrow: 'open' });
    expect(dragShape('arrow', { x: 0, y: 0 }, { x: 9, y: 9 }, false, s, 1)).toMatchObject({
      startArrow: 'open',
      endArrow: 'filled',
    });
  });

  it('shapes get the fill and border that were set; a filled area always stays filled', () => {
    let s = patchDrawStyle('rect', S, { fill: { color: '#E6B800' } }, measure);
    s = patchDrawStyle('rect', s, { stroke: { widthMm: 2 } }, measure);
    s = patchDrawStyle('rect', s, { stroke: { color: 'none' } }, measure);
    expect('stroke' in make('polygon', s)).toBe(false);
    expect(make('ellipse', s)).toMatchObject({ fill: { color: '#E6B800' } });
    // The border comes back with the width it had.
    s = patchDrawStyle('circle', s, { stroke: { color: '#000000' } }, measure);
    expect(make('rect', s)).toMatchObject({ stroke: { widthMm: 2 } });

    s = patchDrawStyle('area', s, { stroke: { color: '#D00000' } }, measure);
    s = patchDrawStyle('area', s, { fill: { color: 'none' } }, measure);
    const loop = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
    expect(pathShape('area', loop, s, 1)).toMatchObject({ fill: S.fill, stroke: { color: '#D00000' } });
  });

  it('new text gets the font, colour and a background that fits it', () => {
    let s = patchDrawStyle('text', S, { font: { family: 'Arimo', sizePt: 20, bold: true } }, measure);
    s = patchDrawStyle('text', s, { textColor: { color: '#FFFFFF' }, boxFill: { color: '#000000' } }, measure);
    const o = textShape({ x: 5, y: 5 }, 'Fase 1', s, measure) as TextObject;
    expect(o).toMatchObject({ color: '#FFFFFF', font: { family: 'Arimo', sizePt: 20, bold: true }, x: 4, y: 4 });
    expect(isSnug(o, measure)).toBe(true);
    s = patchDrawStyle('text', s, { boxFill: { color: 'none' } }, measure);
    expect(textShape({ x: 5, y: 5 }, 'Fase 1', s, measure)).not.toHaveProperty('box');
  });
});

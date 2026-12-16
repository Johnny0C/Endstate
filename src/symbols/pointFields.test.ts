// The text fields of single control measures (plan 4, stage 4.3b): each symbol has the fields of its own
// template, every one of them is drawn, and long texts fit.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Sidc } from '../model/schema';
import { loadCodeList, type CodeList } from './codelist';
import { createSymbolEngine, type SymbolEngine } from './engine';
import { milsymbolRenderer, ownRenderer } from './milsymbolRenderer';
import { pointFieldData, pointFieldIds, pointSlots } from './pointFields';
import { plainSidc } from './sidc';
import type { SvgPart } from './svgParts';
import { textWidth } from './textWidth';
import { allowedTextFields, fitToEntity, isPlaceable, maxLength, validateSymbol } from './validate';

let list: CodeList;
let engine: SymbolEngine;
let points: string[];
beforeAll(async () => {
  list = await loadCodeList();
  engine = createSymbolEngine(list, [milsymbolRenderer, ownRenderer]);
  points = list.data.symbolSets
    .find((s) => s.code === '25')!
    .entities.filter(isPlaceable)
    .map((e) => e.code);
});

const point = (entity: string, standardIdentity = '3'): Sidc => ({
  ...plainSidc('25', entity),
  standardIdentity,
});
/** A valid text for a field: the standard's example, or the longest one allowed. */
const textFor = (id: string) => {
  const f = list.textField(id)!;
  return f.values?.[0]?.code ?? f.example ?? 'W'.repeat(maxLength(f));
};
const draw = (sidc: Sidc, modifiers: Record<string, string> = {}) => {
  const d = engine.drawing({ sidc, modifiers });
  if (d.state !== 'drawn') throw new Error(`placeholder: ${d.reason}`);
  return d;
};
const texts = (parts: readonly SvgPart[]): Extract<SvgPart, { tag: 'text' }>[] =>
  parts.flatMap((p) => (p.tag === 'g' ? texts(p.children) : p.tag === 'text' ? [p] : []));
const textOf = (sidc: Sidc, modifiers: Record<string, string>, text: string) =>
  texts(draw(sidc, modifiers).parts).find((t) => t.text === text);

describe('the data', () => {
  it('covers every point of set 25 exactly once, with known fields', () => {
    const listed = [
      ...Object.keys(pointFieldData.points),
      ...Object.values(pointFieldData.noFields).flat(),
      ...Object.keys(pointFieldData.notRead),
    ];
    // The two headings of decision 42 stay listed as "not read": they have no template.
    const headings = list.data.symbolSets.flatMap((s) => s.entities.filter((e) => e.noOwnSymbol));
    expect([...listed].sort()).toEqual([...points, ...headings.map((e) => e.code)].sort());
    const ids = new Set(points.flatMap(pointFieldIds));
    expect([...ids].filter((id) => !list.textField(id))).toEqual([]);
    const layouts = new Set(Object.values(pointFieldData.points).map((p) => p.layout));
    expect([...layouts].sort()).toEqual(Object.keys(pointFieldData.layouts).sort());
  });

  it('gives a point the fields of its own template', () => {
    expect(pointFieldIds('130100').sort()).toEqual(['H', 'H1', 'T', 'W', 'W1']);
    expect(pointFieldIds('130300').sort()).toEqual(['H', 'T', 'T1', 'W', 'W1']);
    expect(pointFieldIds('131001').sort()).toEqual(['H', 'T', 'W', 'W1']);
    expect(pointFieldIds('130700')).toEqual(['T']);
    expect(pointFieldIds('240601')).toEqual(['AP', 'AP1', 'H', 'X']);
    expect(pointFieldIds('130400')).toEqual([]);
  });
});

describe('the rules', () => {
  it('refuses a field that is not in the template, and accepts G where it is', () => {
    const issues = (entity: string, modifiers: Record<string, string>) =>
      validateSymbol(list, { sidc: point(entity), modifiers }).map((i) => i.field);
    expect(issues('130100', { T1: '2BDE' })).toEqual(['text:T1']);
    expect(issues('130300', { T1: '2BDE', H1: 'MED' })).toEqual(['text:H1']);
    expect(issues('281300', { G: 'BOM' })).toEqual([]);
    expect(issues('130300', { N: 'ENY' })).toEqual(['text:N']);
  });

  it('changing the symbol drops the fields the new one does not have', () => {
    const config = { sidc: point('130300'), modifiers: { T: '7', T1: '2BDE' } };
    const fitted = fitToEntity(list, config, '25', '130700');
    expect(fitted.config.modifiers).toEqual({ T: '7' });
    expect(fitted.dropped.map((d) => d.field)).toEqual(['text:T1']);
  });

  it('a line still follows the list for the whole symbol set', () => {
    const line = list.data.symbolSets
      .find((s) => s.code === '25')!
      .entities.find((e) => !e.trainingOnly && e.geometry?.kind === 'line')!;
    expect(allowedTextFields(list, point(line.code)).length).toBeGreaterThan(8);
  });
});

describe('the drawing', () => {
  it('shows every field of every point', () => {
    const missing = points.flatMap((entity) => {
      const modifiers = Object.fromEntries(pointFieldIds(entity).map((id) => [id, textFor(id)]));
      const config = { sidc: point(entity), modifiers };
      const d = engine.drawing(config);
      if (d.state !== 'drawn') return [];
      expect(d.issues).toEqual([]);
      return engine.undrawn(config).map((field) => `${entity} ${field}`);
    });
    expect(missing).toEqual([]);
  });

  it('a long text inside the symbol gets smaller letters, so that it fits', () => {
    const short = textOf(point('130300'), { T1: 'UN' }, 'UN')!;
    const long = textOf(point('130300'), { T1: 'WWWWWWW' }, 'WWWWWWW')!;
    expect(Number(short.attrs.fontSize)).toBe(35);
    const size = Number(long.attrs.fontSize);
    expect(textWidth('WWWWWWW', size, true)).toBeLessThanOrEqual(70);
    expect(size).toBeGreaterThan(8);
  });

  it('a long text outside makes the symbol’s box wider', () => {
    const wide = draw(point('130300'), { T: 'W'.repeat(30) }).bounds;
    expect(wide.w).toBeGreaterThan(draw(point('130300')).bounds.w + 300);
  });

  it('a period is written as "from -" with the end under it', () => {
    const [from, to] = ['080700ZMAY2026', '120700ZMAY2026'];
    const both = texts(draw(point('130300'), { W: from, W1: to }).parts).map((t) => t.text);
    expect(both).toContain(`${from} -`);
    expect(both).toContain(to);
    expect(textOf(point('130300'), { W: from }, from)).toBeDefined();
    const at = (t: string) => Number(textOf(point('130300'), { W: from, W1: to }, t)!.attrs.x);
    expect(at(to)).toBeLessThan(at(`${from} -`));
  });

  it('a target number and its extension are one text', () => {
    expect(textOf(point('240601'), { AP: 'AB1234', AP1: '-01' }, 'AB1234-01')).toBeDefined();
  });

  it('a hostile point says ENY by itself, where its template has field N', () => {
    expect(textOf(point('130300', '6'), {}, 'ENY')).toBeDefined();
    expect(textOf(point('130300', '3'), {}, 'ENY')).toBeUndefined();
    expect(textOf(point('320101', '6'), {}, 'ENY')).toBeUndefined();
    expect(pointSlots('270701').filter((s) => s.field === 'N')).toHaveLength(2);
    const box = (identity: string) =>
      draw(point('270701', identity)).parts.filter((p) => p.tag === 'path' && p.attrs.d === MINEFIELD).length;
    expect([box('3'), box('6')]).toEqual([1, 0]);
  });

  it('the direction arrow starts under the location', () => {
    const stems = (modifiers: Record<string, string>) =>
      draw(point('281300'), modifiers)
        .parts.filter((p) => p.tag === 'path' && /^M 100,1\d\d ?l/.test(p.attrs.d ?? ''))
        .map((p) => p.attrs.d);
    expect(stems({ Q: '090' })).toEqual(['M 100,100l0,100']);
    expect(stems({ Q: '090', Y: '31UFS10211948' })).toEqual(['M 100,125 l 0,75']);
  });

  it('a text stays text, also when it looks like markup', () => {
    expect(textOf(point('130300'), { H: '<b>&1' }, '<b>&1')?.tag).toBe('text');
  });
});

const MINEFIELD = 'm 25,65 0,70 150,0 0,-70 z';

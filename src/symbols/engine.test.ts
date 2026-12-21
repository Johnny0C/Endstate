// Drawing symbols (plan 4, stage 4.2): every code gives a drawing or the placeholder, and nothing
// outside the allow-list gets through.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Sidc } from '../model/schema';
import { loadCodeList, type CodeList, type Entity } from './codelist';
import { createSymbolEngine, type SymbolDrawing, type SymbolEngine, type SymbolRenderer } from './engine';
import { milsymbolRenderer, ownRenderer } from './milsymbolRenderer';
import { plainSidc } from './sidc';
import { parseSvg, type SvgPart } from './svgParts';
import { isPlaceable, withModifier } from './validate';

let list: CodeList;
let engine: SymbolEngine;
beforeAll(async () => {
  list = await loadCodeList();
  engine = createSymbolEngine(list, [milsymbolRenderer, ownRenderer]);
});

const draw = (sidc: Sidc, modifiers: Record<string, string> = {}) => engine.drawing({ sidc, modifiers });
const drawn = (d: SymbolDrawing) => {
  if (d.state !== 'drawn') throw new Error(`placeholder: ${d.reason}`);
  return d;
};
const flat = (parts: readonly SvgPart[]): SvgPart[] =>
  parts.flatMap((p) => (p.tag === 'g' ? [p, ...flat(p.children)] : [p]));
const INFANTRY = plainSidc('10', '121100');
const placeable = (): { set: Sidc['symbolSet']; e: Entity }[] =>
  list.data.symbolSets.flatMap((s) => s.entities.filter(isPlaceable).map((e) => ({ set: s.code, e })));

describe('every code', () => {
  it('draws each usable point code, or gives the placeholder the code list asks for', () => {
    const wrong = placeable().filter(({ set, e }) => {
      const d = draw(plainSidc(set, e.code));
      const expected = ['milsymbol', 'own'].includes(e.render.engine) ? 'drawn' : 'placeholder';
      return d.state !== expected || d.issues.length > 0 || (d.state === 'drawn' && d.parts.length === 0);
    });
    expect(wrong.map(({ set, e }) => `${set}:${e.code}`)).toEqual([]);
  });

  it('draws more than the empty frame for each code with a drawing', () => {
    const empty = placeable().filter(({ set, e }) => {
      if (e.render.engine !== 'milsymbol' || e.code === '000000') return false;
      const bare = milsymbolRenderer.fingerprint({ sidc: plainSidc(set, '000000'), modifiers: {} });
      return milsymbolRenderer.fingerprint({ sidc: plainSidc(set, e.code), modifiers: {} }) === bare;
    });
    expect(empty.map(({ set, e }) => `${set}:${e.code}`)).toEqual([]);
  });

  it('draws or replaces every modifier and every field value', () => {
    const states = new Map<string, number>();
    const count = (d: SymbolDrawing) => {
      const key = d.state === 'drawn' ? 'drawn' : d.reason;
      states.set(key, (states.get(key) ?? 0) + 1);
    };
    for (const { code: set } of list.data.symbolSets) {
      const e = placeable().find(
        (x) => x.set === set && x.e.code !== '000000' && x.e.render.engine === 'milsymbol',
      );
      const sidc = plainSidc(set, e?.e.code as string);
      for (const sector of ['sector1', 'sector2'] as const) {
        const own = list.data.symbolSets.find((s) => s.code === set)?.[sector]?.modifiers ?? [];
        const common = list.data.commonModifiers[sector].modifiers;
        for (const modifier of own) count(draw(withModifier(sidc, sector, { modifier, common: false })));
        for (const modifier of common) count(draw(withModifier(sidc, sector, { modifier, common: true })));
      }
      for (const field of ['context', 'standardIdentity', 'status', 'hqTfDummy', 'amplifier'] as const) {
        for (const v of list.data.sidcFields[field].values) count(draw({ ...sidc, [field]: v.code }));
      }
    }
    // Only the 12 sector 1 modifiers of control measures have no drawing.
    expect([...states.keys()].sort()).toEqual(['drawn', 'symbol.placeholder.modifier']);
    expect(states.get('symbol.placeholder.modifier')).toBe(12);
  });
});

describe('a drawing', () => {
  it('marks a placed symbol whose code became a heading (decision 42), and does not draw it', () => {
    const d = draw(plainSidc('25', '212900'));
    expect(d).toMatchObject({ state: 'placeholder', reason: 'symbol.placeholder.notSymbol' });
    expect(d.issues.map((i) => i.message)).toEqual(['symbol.invalid.noOwnSymbol']);
  });

  it('uses the fill colours of Table 1-15 for each identity', () => {
    const frameFill = (standardIdentity: string) =>
      flat(drawn(draw({ ...INFANTRY, standardIdentity } as Sidc)).parts)[0]?.attrs.fill;
    const [unknown, friend, neutral, hostile] = [
      'rgb(255,255,128)',
      'rgb(128,224,255)',
      'rgb(170,255,170)',
      'rgb(255,128,128)',
    ];
    expect(['0', '1', '2', '3', '4', '5', '6'].map(frameFill)).toEqual([
      unknown,
      unknown,
      friend,
      friend,
      neutral,
      hostile,
      hostile,
    ]);
  });

  it('has its point in the middle, and at the foot of the staff for a headquarters', () => {
    expect(drawn(draw(INFANTRY)).anchor).toEqual({ x: 100, y: 100 });
    const hq = drawn(draw({ ...INFANTRY, hqTfDummy: '2' }));
    expect(hq.anchor).toEqual({ x: 25, y: 250 });
    // Labels make it wider, but the point stays where it was.
    const labelled = drawn(draw(INFANTRY, { T: '1-11', M: '43 BDE', G: 'reserve' }));
    expect(labelled.anchor.x).toBeCloseTo(100);
    expect(labelled.anchor.y).toBeCloseTo(100);
    expect(labelled.bounds.w).toBeGreaterThan(drawn(draw(INFANTRY)).bounds.w);
  });

  it('keeps hostile text as plain text', () => {
    for (const text of [
      '<script>alert(1)</script>',
      '"/><image href="x"',
      '&lt;b&gt;',
      "a'b&amp;c",
      ']]><!--',
    ]) {
      const texts = flat(drawn(draw(INFANTRY, { T: text })).parts).filter((p) => p.tag === 'text');
      expect(texts.map((p) => p.text)).toEqual([text]);
    }
  });

  it('is cached per configuration', () => {
    expect(draw(INFANTRY, { T: 'A', M: 'B' })).toBe(draw({ ...INFANTRY }, { M: 'B', T: 'A' }));
    expect(draw(INFANTRY, { T: 'A' })).not.toBe(draw(INFANTRY, { T: 'B' }));
  });
});

describe('the placeholder', () => {
  it('carries the code, the official name and the reason', () => {
    expect(draw(plainSidc('10', '165400'))).toEqual({
      state: 'placeholder',
      code: '10 165400',
      name: 'Contractor Support',
      reason: 'symbol.placeholder.entity',
      issues: [],
    });
  });

  it('replaces codes the standard does not have, also when the library would draw them', () => {
    expect(draw(plainSidc('10', '999999'))).toMatchObject({ reason: 'symbol.placeholder.unknown' });
    expect(draw({ ...INFANTRY, status: '9' } as Sidc)).toMatchObject({
      reason: 'symbol.placeholder.unknown',
    });
    expect(draw({ ...INFANTRY, sector1: '99' })).toMatchObject({ reason: 'symbol.placeholder.unknown' });
    expect(draw(plainSidc('25', '140100'))).toMatchObject({ reason: 'symbol.placeholder.notSymbol' });
  });

  it('is used when the library fails or draws something unknown', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken: SymbolRenderer = {
      ...milsymbolRenderer,
      draw: () => {
        throw new Error('broken');
      },
    };
    const d = createSymbolEngine(list, [broken]).drawing({ sidc: INFANTRY, modifiers: {} });
    expect(d).toMatchObject({ state: 'placeholder', reason: 'symbol.placeholder.failed' });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe('issues and undrawn fields', () => {
  it('still draws a symbol that breaks a rule, with the issue', () => {
    const d = draw(INFANTRY, { AM: '100 M' });
    expect(d.state).toBe('drawn');
    expect(d.issues.map((i) => i.field)).toEqual(['text:AM']);
  });

  it('reports what the library leaves out', () => {
    const undrawn = (sidc: Sidc, modifiers: Record<string, string> = {}) =>
      engine.undrawn({ sidc, modifiers });
    expect(undrawn({ ...INFANTRY, amplifier: '16', hqTfDummy: '2' }, { T: '1-11', Q: '045' })).toEqual([]);
    // The sign is ours, and drawn once the owner approved it (stage 9.4).
    expect(undrawn({ ...INFANTRY, context: '4' })).toEqual(list.data.targetSigns ? [] : ['context']);
    expect(undrawn({ ...plainSidc('25', '130100'), context: '4' })).toEqual(['context']);
    // T1 is not in the template of this point (pointFields.test.ts has those that are).
    expect(undrawn(plainSidc('25', '130100'), { T: 'A', T1: 'B' })).toEqual(['text:T1']);
    expect(undrawn(plainSidc('10', '165400'), { T: 'A' })).toEqual(['text:T']);
  });
});

describe('parseSvg', () => {
  const svg = (inner: string) => `<svg viewBox="0 0 10 10">${inner}</svg>`;
  it('reads shapes, groups and text', () => {
    expect(
      parseSvg(svg('<g transform="translate(1,2)"><path d="M0,0 l5 5" fill="none" ></path></g>')),
    ).toEqual({
      viewBox: { x: 0, y: 0, w: 10, h: 10 },
      parts: [
        {
          tag: 'g',
          attrs: { transform: 'translate(1,2)' },
          children: [{ tag: 'path', attrs: { d: 'M0,0 l5 5', fill: 'none' } }],
        },
      ],
    });
  });

  it.each([
    '<script>x</script>',
    '<image href="x"></image>',
    '<path onclick="x"></path>',
    '<path fill="url(#a)"></path>',
    '<path constructor="x"></path>',
    '<circle r="NaN"></circle>',
    '<text x="1"><path d=""></path></text>',
    '<g>',
    'loose text',
    '<path d="M0,0"',
  ])('refuses %s', (inner) => {
    expect(() => parseSvg(svg(inner))).toThrow();
  });
});

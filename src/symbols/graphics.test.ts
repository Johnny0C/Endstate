// Lines and areas (plan 5, stage 5.1): every code has a rule, the rules hold, and the library that will
// draw them works without network.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en';
import type { Sidc } from '../model/schema';
import { loadCodeList, type CodeList } from './codelist';
import { loadGraphicLibrary } from './graphicLibrary';
import {
  graphicFieldIds,
  graphicsData,
  numberedField,
  pointCountFits,
  pointRole,
  pointRule,
  type PointRole,
} from './graphics';
import { plainSidc, sidcToString } from './sidc';
import {
  allowedModifiers,
  allowedTextFields,
  allowedValues,
  fitToEntity,
  isGraphic,
  isHeading,
  isPlaceable,
  textProblem,
  validateGraphic,
  validateSymbol,
} from './validate';

let list: CodeList;
let codes: string[];
beforeAll(async () => {
  list = await loadCodeList();
  codes = list.data.symbolSets.flatMap((s) => s.entities.filter(isGraphic).map((e) => e.code));
});

const points = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i * 10, y: (i * i * 7) % 90 }));
const ECHELON = { amplifier: '15' };
const graphic = (
  entity: string,
  n: number,
  modifiers: Record<string, string> = {},
  sidc: Partial<Sidc> = {},
) => ({ sidc: { ...plainSidc('25', entity), ...sidc }, modifiers, points: points(n) });
const problems = (...args: Parameters<typeof graphic>) =>
  validateGraphic(list, graphic(...args)).map((i) => i.message);
/** The smallest valid graphic. */
const plain = (entity: string) =>
  graphic(entity, pointRule(entity)!.min, {}, graphicsData.graphics[entity]?.needsEchelon ? ECHELON : {});

describe('the data', () => {
  it('covers all 302 lines and areas, and nothing else', () => {
    expect(codes).toHaveLength(302);
    expect(Object.keys(graphicsData.graphics).sort()).toEqual([...codes].sort());
    const used = new Set(Object.values(graphicsData.graphics).map((g) => g.rule));
    expect([...used].sort()).toEqual(Object.keys(graphicsData.rules).sort());
    for (const g of Object.values(graphicsData.graphics)) expect(g.page).toBeGreaterThanOrEqual(397);
  });

  it('every text field of a template has a rule, and only known slots are used', () => {
    for (const code of codes) {
      const ids = graphicFieldIds(code);
      expect(allowedTextFields(list, plainSidc('25', code)).map((f) => f.id)).toEqual(ids);
    }
    const label = graphicsData.graphics['242100']?.labels?.[2]?.text;
    expect(label).toEqual(['MAX RG(2) {AM2}', 'ALT {X2}']);
  });

  it('names what every point does, for every number of points that is allowed', () => {
    const used = new Set<PointRole>();
    for (const rule of Object.values(graphicsData.rules)) {
      for (let n = rule.min; n <= Math.min(rule.max ?? 12, 12); n++) {
        if (!pointCountFits(rule, n)) continue;
        for (let i = 0; i < n; i++) {
          const role = pointRole(rule, i, n)!;
          expect(en[`graphic.point.${role}`]).toBeTruthy();
          used.add(role);
        }
      }
    }
    const texts = Object.keys(en).filter((k) => k.startsWith('graphic.point.'));
    expect(texts.sort()).toEqual([...used].map((r) => `graphic.point.${r}`).sort());
  });
});

describe('the points', () => {
  it('follow the order of the draw rules', () => {
    const roles = (code: string, n: number) =>
      Array.from({ length: n }, (_, i) => pointRole(pointRule(code)!, i, n));
    expect(roles('140300', 3)).toEqual(['lineStart', 'lineBend', 'lineEnd']);
    // An axis of advance: point N is the back of the arrowhead, N-1 the rear (p. 430).
    expect(roles('151401', 5)).toEqual(['arrowTip', 'lineBend', 'lineBend', 'rear', 'arrowheadBack']);
    expect(roles('151401', 3)).toEqual(['arrowTip', 'rear', 'arrowheadBack']);
    expect(roles('272101', 6).slice(2, 4)).toEqual(['innerCorner', 'outerCorner']);
    expect(roles('242200', 4).slice(2)).toEqual(['sectorLeft', 'sectorRight']);
    expect(pointRole(pointRule('140300')!, 2, 2)).toBeUndefined();
  });

  it('refuses too few, too many, and half a pair', () => {
    for (const code of codes) {
      const { min, max } = pointRule(code)!;
      expect(validateGraphic(list, plain(code))).toEqual([]);
      const fields = (n: number) =>
        validateGraphic(list, { ...plain(code), points: points(n) }).map((i) => i.field);
      expect(fields(min - 1)).toEqual(['points']);
      if (max !== null) expect(fields(max + 1)).toEqual(['points']);
    }
    expect(problems('140300', 1)).toEqual(['graphic.invalid.tooFewPoints']);
    expect(problems('140300', 500)).toEqual([]);
    expect(problems('151401', 51)).toEqual(['graphic.invalid.pointRange']);
    expect(problems('152000', 4)).toEqual(['graphic.invalid.exactPoints']);
    expect(problems('272101', 7)).toEqual(['graphic.invalid.pointPairs']);
    expect(problems('272101', 8)).toEqual([]);
  });
});

describe('the rules', () => {
  it('a line or area is not a single symbol, and the other way round', () => {
    expect(problems('130300', 2)).toContain('graphic.invalid.notGraphic');
    expect(problems('110000', 2)).toContain('symbol.invalid.heading');
    expect(problems('999999', 2)).toEqual(['symbol.invalid.entity']);
    const asSymbol = validateSymbol(list, { sidc: plainSidc('25', '140300'), modifiers: {} });
    expect(asSymbol.map((i) => i.message)).toEqual(['symbol.invalid.notPoint']);
  });

  it('Boundary can be placed, with an echelon (decision 45)', () => {
    const boundary = list.entity('25', '110100')!;
    expect([boundary.trainingOnly, isHeading(boundary), isGraphic(boundary)]).toEqual([true, false, true]);
    expect(isPlaceable(boundary)).toBe(false);
    expect(problems('110100', 3, { T: '1 BDE (NLD)', T1: '2 BDE' }, { amplifier: '18' })).toEqual([]);
  });

  it('an echelon only where the template has field B, and always on a mobility corridor', () => {
    const withEchelon = codes.filter((c) => allowedValues(list, 'amplifier', '25', c).length > 1);
    expect(withEchelon).toEqual(['110100', '142100', '151200', '151202', '151203']);
    expect(problems('140300', 2, {}, ECHELON)).toEqual(['graphic.invalid.noEchelon']);
    expect(problems('142100', 2)).toEqual(['graphic.invalid.needsEchelon']);
    expect(problems('142100', 2, {}, ECHELON)).toEqual([]);
  });

  it('modifiers only where the template has a place for them', () => {
    const takes = (sector: 'sector1' | 'sector2') =>
      codes.filter((c) => allowedModifiers(list, sector, '25', c).length > 0);
    expect(takes('sector1')).toEqual(
      expect.arrayContaining(['151100', '152400', '152500', '270707', '270800', '270801', '290101']),
    );
    expect(takes('sector1')).toHaveLength(7);
    expect(takes('sector2')).toEqual(['152400', '152500']);
    expect(problems('290101', 2, {}, { sector1: '16' })).toEqual([]);
    expect(problems('140300', 2, {}, { sector1: '16' })).toEqual(['symbol.invalid.modifier']);
  });

  it('the text fields of the template, with the rules of Table 1-5', () => {
    expect(problems('140300', 2, { T: 'RAVEN' })).toEqual([]);
    expect(problems('140300', 2, { H: 'X' })).toEqual(['symbol.invalid.textField']);
    // X1 is a second altitude and follows X.
    expect(numberedField('X1')).toEqual({ base: 'X', n: 2 });
    expect(numberedField('AN7')).toEqual({ base: 'AN', n: 8 });
    expect(numberedField('T1')).toBeUndefined();
    expect(problems('242200', 4, { AN: '290 DGT', AN1: '030 DGT' })).toEqual([]);
    expect(problems('242200', 4, { AN7: 'NORTH' })).toEqual(['symbol.invalid.textLength']);
    expect(problems('170900', 3, { X: '500FTAGL', X1: '3000FTAGL' })).toEqual([]);
    expect(problems('170900', 3, { X1: 'HIGH' })).toEqual(['symbol.invalid.textFormat']);
    // T1 on a line is not held to the 7 characters of a point.
    const t1 = allowedTextFields(list, plainSidc('25', '110100')).find((f) => f.id === 'T1')!;
    expect(textProblem(t1, '326 EN BN (USA)')).toBeUndefined();
  });

  it('a controlling headquarters (T2) has up to 30 characters (decision 49)', () => {
    for (const T2 of ['II CORPS', '2 ABB (DEU)', 'W'.repeat(30)])
      expect(problems('260300', 2, { T2 })).toEqual([]);
    expect(problems('260300', 2, { T2: 'W'.repeat(31) })).toEqual(['symbol.invalid.textLength']);
  });

  it('planned is allowed, an operational condition or headquarters is not', () => {
    expect(problems('140300', 2, {}, { status: '1' })).toEqual([]);
    expect(problems('140300', 2, {}, { status: '3' })).toEqual(['symbol.invalid.notForSet']);
    expect(problems('140300', 2, {}, { hqTfDummy: '2' })).toEqual(['symbol.invalid.notForSet']);
  });

  it('changing to another graphic drops what its template does not have', () => {
    const { sidc, modifiers } = graphic('110100', 2, { T: 'A', T1: 'B' }, ECHELON);
    const { config, dropped } = fitToEntity(list, { sidc, modifiers }, '25', '140300');
    expect(config.modifiers).toEqual({ T: 'A' });
    expect(config.sidc.amplifier).toBe('00');
    expect(dropped.map((d) => d.field).sort()).toEqual(['amplifier', 'text:T1']);
  });
});

describe('the library', () => {
  it('draws every code it has, and never touches the network', async () => {
    const fetched = vi.fn(() => Promise.reject(new Error('no network')));
    vi.stubGlobal('fetch', fetched);
    // It measures texts on a canvas, which Node does not have.
    const context = { measureText: (text: string) => ({ width: text.length * 8 }) };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    try {
      const { WebRenderer, MSLookup, Modifiers } = await loadGraphicLibrary();
      const draw = (code: string): string => {
        const n = Math.max(
          pointRule(code)!.min,
          MSLookup.getInstance()
            .getMSLInfo('25' + code, 14)!
            .getMinPointCount(),
        );
        const at = Array.from({ length: n }, (_, i) => {
          const a = (i / n) * 2 * Math.PI;
          return `${(0.005 + 0.003 * Math.cos(a)).toFixed(6)},${(0.0035 + 0.002 * Math.sin(a)).toFixed(6)}`;
        }).join(' ');
        const modifiers = new Map([
          [Modifiers.AM_DISTANCE, '200,300'],
          [Modifiers.AN_AZIMUTH, '0,45'],
        ]);
        return WebRenderer.RenderSymbol2D(
          'id',
          'name',
          '',
          sidcToString(plainSidc('25', code)),
          at,
          1000,
          700,
          '0,0,0.01,0.007',
          modifiers,
          new Map(),
          WebRenderer.OUTPUT_FORMAT_GEOSVG,
        );
      };
      const known = codes.filter((c) => MSLookup.getInstance().getMSLInfo('25' + c, 14));
      expect(codes.filter((c) => !known.includes(c))).toEqual(['142000']);
      expect(known.filter((c) => !/<path/.test(draw(c)))).toEqual([]);
      expect(fetched).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 60_000);
});

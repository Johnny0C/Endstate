import { beforeAll, describe, expect, it } from 'vitest';
import { richProject } from '../test/fixtures';
import type { Sidc } from '../model/schema';
import { indexCodeList, loadCodeList, type CodeList } from './codelist';
import { plainSidc, sidcFromString, sidcToString } from './sidc';
import {
  allowedModifiers,
  allowedTextFields,
  allowedValues,
  drawingCounts,
  fitToEntity,
  invalidSymbols,
  isGraphic,
  isPlaceable,
  modifierOf,
  textProblem,
  validateSymbol,
  withModifier,
} from './validate';

let list: CodeList;
beforeAll(async () => {
  list = await loadCodeList();
});

const INFANTRY = plainSidc('10', '121100');
/** A symbol of a set with a main icon: "Unspecified" (000000) comes first and takes no modifiers. */
const firstOf = (set: string) => {
  const e = list.data.symbolSets
    .find((s) => s.code === set)
    ?.entities.find((x) => isPlaceable(x) && x.code !== '000000');
  if (!e) throw new Error(`no point symbol in set ${set}`);
  return e.code;
};
const fieldsOf = (sidc: Sidc, modifiers: Record<string, string> = {}, rotation?: number) =>
  validateSymbol(list, { sidc, modifiers, rotation }).map((i) => i.field);
const messagesOf = (sidc: Sidc, modifiers: Record<string, string> = {}, rotation?: number) =>
  validateSymbol(list, { sidc, modifiers, rotation }).map((i) => i.message);

describe('date-time groups (decision 34)', () => {
  it.each([
    ['151700ADEC2026', true],
    ['151700ADEC26', true],
    ['15170030ADEC26', true],
    ['O/O', true],
    ['151700ADEC6', false],
    ['151700ADEC026', false],
    ['321700ADEC26', false],
    ['152500ADEC26', false],
    ['151700DEC26', false],
  ])('%s', (text, ok) => {
    for (const id of ['W', 'W1']) {
      const field = list.textField(id);
      if (!field) throw new Error(id);
      expect(textProblem(field, text) === undefined).toBe(ok);
    }
  });
});

describe('code list', () => {
  it('refuses a file of another format', () => {
    expect(() => indexCodeList({ ...list.data, formatVersion: 1 })).toThrow(/format 1/);
  });
});

describe('drawing counts', () => {
  it('add up, and no unchecked drawing counts as checked', () => {
    const { total, checked, unchecked, missing } = drawingCounts(list);
    expect(checked + unchecked + missing).toBe(total);
    const placeable = list.data.symbolSets.flatMap((s) => s.entities).filter(isPlaceable);
    expect(total).toBe(placeable.length);
    expect(checked).toBe(placeable.filter((e) => e.render.checked).length);
  });

  it('count lines and areas apart from the single symbols', () => {
    const { total, checked, unchecked, missing } = drawingCounts(list, isGraphic);
    expect(total).toBe(302);
    expect(checked + unchecked + missing).toBe(total);
  });
});

describe('SIDC string', () => {
  it('puts every field in its place', () => {
    const sidc: Sidc = {
      ...INFANTRY,
      context: '1',
      standardIdentity: '6',
      status: '2',
      hqTfDummy: '3',
      amplifier: '16',
      sector1: '98',
      sector2: '76',
      commonSector1: '1',
      commonSector2: '0',
    };
    expect(sidcToString(sidc)).toBe('141610231612110098761000000000');
    expect(sidcFromString(sidcToString(sidc))).toEqual(sidc);
  });

  it('round-trips all 1,145 codes that Annex A does not mark as a heading', () => {
    const usable = list.data.symbolSets.flatMap((s) =>
      s.entities.filter((e) => !e.trainingOnly).map((e) => plainSidc(s.code, e.code)),
    );
    expect(usable).toHaveLength(1145);
    for (const sidc of usable) {
      const text = sidcToString(sidc);
      expect(text).toHaveLength(30);
      expect(sidcFromString(text)).toEqual(sidc);
    }
  });

  it('refuses what cannot be stored', () => {
    const ok = sidcToString(INFANTRY);
    expect(sidcFromString(ok.slice(1))).toBeUndefined(); // 29 digits
    expect(sidcFromString(ok.slice(0, 29) + 'A')).toBeUndefined();
    expect(sidcFromString('13' + ok.slice(2))).toBeUndefined(); // another version
    expect(sidcFromString(ok.slice(0, 4) + '30' + ok.slice(6))).toBeUndefined(); // sea surface
    expect(sidcFromString(ok.slice(0, 29) + '1')).toBeUndefined(); // geographical entity
    expect(sidcFromString(ok.slice(0, 22) + '1' + ok.slice(23))).toBeUndefined(); // reserved digit
  });
});

describe('validateSymbol', () => {
  it('accepts every placeable symbol in its plain form', () => {
    for (const s of list.data.symbolSets) {
      for (const e of s.entities.filter(isPlaceable))
        expect(messagesOf(plainSidc(s.code, e.code))).toEqual([]);
    }
  });

  it('refuses unknown codes, headings, and lines or areas', () => {
    expect(messagesOf(plainSidc('10', '999999'))).toEqual(['symbol.invalid.entity']);
    for (const s of list.data.symbolSets) {
      for (const e of s.entities) {
        const messages = messagesOf(plainSidc(s.code, e.code));
        if (e.trainingOnly && !e.hasTemplate) expect(messages).toEqual(['symbol.invalid.heading']);
        else if (e.noOwnSymbol) expect(messages).toEqual(['symbol.invalid.noOwnSymbol']);
        else if (e.geometry?.kind !== 'point') expect(messages).toEqual(['symbol.invalid.notPoint']);
      }
    }
  });

  it('a location (Y) has 10 to 22 characters (decision 43)', () => {
    const withY = (n: number) =>
      validateSymbol(list, { sidc: INFANTRY, modifiers: { Y: 'H'.repeat(n) } }).map((i) => i.message);
    for (const n of [10, 12, 22]) expect(withY(n)).toEqual([]);
    for (const n of [9, 23]) expect(withY(n)).toEqual(['symbol.invalid.textLength']);
  });

  it('the two codes without a symbol of their own cannot be placed, and have no fields (decision 42)', () => {
    for (const code of ['160200', '212900']) {
      expect(isPlaceable(list.entity('25', code)!)).toBe(false);
      expect(allowedTextFields(list, plainSidc('25', code))).toEqual([]);
      expect(isPlaceable(list.entity('25', code.slice(0, 5) + '1')!)).toBe(true);
    }
  });

  it('checks the single code fields per symbol set', () => {
    expect(fieldsOf({ ...INFANTRY, amplifier: '16', status: '3', hqTfDummy: '2' })).toEqual([]);
    expect(messagesOf({ ...INFANTRY, context: '9' })).toEqual(['symbol.invalid.value']);
    expect(messagesOf({ ...INFANTRY, standardIdentity: '7' })).toEqual(['symbol.invalid.value']);
    expect(messagesOf({ ...INFANTRY, status: '6' })).toEqual(['symbol.invalid.value']);
    expect(messagesOf({ ...INFANTRY, hqTfDummy: '8' })).toEqual(['symbol.invalid.value']);
    expect(messagesOf({ ...INFANTRY, amplifier: '99' })).toEqual(['symbol.invalid.value']);
    // Echelons are for units, operational condition is not for civilian units, a task force is a unit.
    expect(messagesOf({ ...plainSidc('15', firstOf('15')), amplifier: '16' })).toEqual([
      'symbol.invalid.notForSet',
    ]);
    expect(messagesOf({ ...plainSidc('11', firstOf('11')), status: '3' })).toEqual([
      'symbol.invalid.notForSet',
    ]);
    expect(messagesOf({ ...plainSidc('15', firstOf('15')), hqTfDummy: '4' })).toEqual([
      'symbol.invalid.notForSet',
    ]);
    expect(messagesOf({ ...plainSidc('15', firstOf('15')), amplifier: '31' })).toEqual([]);
    // Naval towed arrays apply to none of our sets.
    expect(messagesOf({ ...INFANTRY, amplifier: '61' })).toEqual(['symbol.invalid.notForSet']);
  });

  it('checks sector modifiers, common ones included', () => {
    const own = allowedModifiers(list, 'sector1', '10', '121100').find((c) => !c.common);
    const common = list.commonModifier('sector1', '146');
    if (!own || !common) throw new Error('modifiers missing');
    expect(fieldsOf(withModifier(INFANTRY, 'sector1', own))).toEqual([]);
    const withCommon = withModifier(INFANTRY, 'sector1', { modifier: common, common: true });
    expect([withCommon.commonSector1, withCommon.sector1]).toEqual(['1', '46']);
    expect(modifierOf(list, withCommon, 'sector1')?.modifier).toBe(common);
    expect(fieldsOf(withCommon)).toEqual([]);
    expect(withModifier(withCommon, 'sector1', undefined)).toEqual(INFANTRY);
    expect(fieldsOf({ ...INFANTRY, sector2: '99' })).toEqual(['sector2']);
    expect(fieldsOf({ ...INFANTRY, commonSector2: '2' })).toEqual(['sector2']);
  });

  it('allows a limited modifier only with the entities in its remark', () => {
    let checked = 0;
    for (const s of list.data.symbolSets) {
      for (const sector of ['sector1', 'sector2'] as const) {
        for (const modifier of s[sector]?.modifiers ?? []) {
          if (!modifier.onlyWith) continue;
          checked++;
          for (const e of s.entities) {
            const sidc = withModifier(plainSidc(s.code, e.code), sector, { modifier, common: false });
            expect(fieldsOf(sidc).includes(sector)).toBe(!modifier.onlyWith.includes(e.code));
          }
        }
      }
    }
    expect(checked).toBe(65);
  });

  it('wants no modifiers on an unspecified symbol', () => {
    const bare = plainSidc('10', '000000');
    expect(allowedModifiers(list, 'sector1', '10', '000000')).toEqual([]);
    expect(fieldsOf({ ...bare, sector1: '01' })).toContain('sector1');
  });

  it('checks which text fields apply, and their length, format and values', () => {
    expect(messagesOf(INFANTRY, { T: '1-11', M: '43 Mechbrig', W: '151700ADEC2026' })).toEqual([]);
    expect(messagesOf(INFANTRY, { T: 'x'.repeat(31) })).toEqual(['symbol.invalid.textLength']);
    expect(messagesOf(INFANTRY, { T: '' })).toEqual(['symbol.invalid.textLength']);
    expect(messagesOf(INFANTRY, { W: '15-12-2026' })).toEqual(['symbol.invalid.textFormat']);
    expect(messagesOf(INFANTRY, { W: '322500ADEC2026' })).toEqual(['symbol.invalid.textFormat']);
    expect(messagesOf(INFANTRY, { K: 'FO' })).toEqual([]);
    expect(messagesOf(INFANTRY, { K: 'XX' })).toEqual(['symbol.invalid.textValue']);
    expect(messagesOf(INFANTRY, { Q: '360' })).toEqual([]);
    expect(messagesOf(INFANTRY, { Q: '361' })).toEqual(['symbol.invalid.textFormat']);
    expect(messagesOf(INFANTRY, { AP: 'AB1234' })).toEqual(['symbol.invalid.textField']); // targets only
    expect(messagesOf(INFANTRY, { ZZ: 'x' })).toEqual(['symbol.invalid.textField']);
  });

  it('allows reinforced or reduced only with the echelons the standard names', () => {
    expect(messagesOf({ ...INFANTRY, amplifier: '16' }, { F: '±' })).toEqual([]);
    expect(messagesOf(INFANTRY, { F: '+' })).toEqual(['symbol.invalid.textField']);
    expect(messagesOf({ ...INFANTRY, amplifier: '22' }, { F: '+' })).toEqual(['symbol.invalid.textField']);
    expect(allowedTextFields(list, INFANTRY).some((f) => f.id === 'F')).toBe(false);
  });

  it('uses the short length of T1 for point symbols', () => {
    const point = plainSidc('25', '130300');
    expect(messagesOf(point, { T1: '1234567' })).toEqual([]);
    expect(messagesOf(point, { T1: '12345678' })).toEqual(['symbol.invalid.textLength']);
  });

  it('allows rotation only for the four symbols, in their steps', () => {
    expect(messagesOf(INFANTRY, {}, 0)).toEqual([]);
    expect(messagesOf(INFANTRY, {}, 90)).toEqual(['symbol.invalid.rotation']);
    expect(messagesOf(plainSidc('25', '130400'), {}, 37)).toEqual([]);
    expect(messagesOf(plainSidc('25', '281300'), {}, 270)).toEqual([]);
    expect(messagesOf(plainSidc('25', '281300'), {}, 45)).toEqual(['symbol.invalid.rotationStep']);
  });
});

describe('fitToEntity', () => {
  it('keeps what still applies and reports the rest', () => {
    const before = {
      sidc: { ...INFANTRY, standardIdentity: '6', amplifier: '16', hqTfDummy: '2', status: '1' },
      modifiers: { T: '1-11', F: '+', AA: 'HQ' },
    };
    const target = firstOf('15');
    const { config, dropped } = fitToEntity(list, before, '15', target);
    expect(config.sidc).toEqual({ ...plainSidc('15', target), standardIdentity: '6', status: '1' });
    expect(config.modifiers).toEqual({ T: '1-11' });
    expect(dropped.map((d) => d.field).sort()).toEqual(['amplifier', 'hqTfDummy', 'text:AA', 'text:F']);
    expect(validateSymbol(list, config)).toEqual([]);
    expect(before.modifiers).toEqual({ T: '1-11', F: '+', AA: 'HQ' });
  });

  it("never carries a symbol set's own modifier to another set, but keeps a common one", () => {
    const own = allowedModifiers(list, 'sector1', '10', '121100').find((c) => c.modifier.code === '01');
    const common = list.commonModifier('sector2', '100');
    if (!own || !common) throw new Error('modifiers missing');
    let sidc = withModifier(INFANTRY, 'sector1', own);
    sidc = withModifier(sidc, 'sector2', { modifier: common, common: true });
    const target = firstOf('15');
    const { config, dropped } = fitToEntity(list, { sidc, modifiers: {} }, '15', target);
    expect(dropped.map((d) => d.field)).toEqual(['sector1']);
    expect(config.sidc.sector1).toBe('00');
    expect([config.sidc.commonSector2, config.sidc.sector2]).toEqual(['1', '00']);
    expect(fitToEntity(list, { sidc, modifiers: {} }, '10', '120500').dropped).toEqual([]);
  });

  it('always ends in a valid symbol, whatever it starts from', () => {
    const start = {
      sidc: { ...plainSidc('25', '281300'), amplifier: '18' },
      modifiers: { T1: 'A', W1: '151900ADEC2026' },
      rotation: 90,
    };
    for (const s of list.data.symbolSets) {
      for (const e of s.entities.filter(isPlaceable)) {
        expect(validateSymbol(list, fitToEntity(list, start, s.code, e.code).config)).toEqual([]);
      }
    }
  });
});

describe('invalidSymbols', () => {
  it('marks the invalid symbols of a project and changes nothing', () => {
    const project = richProject();
    expect(invalidSymbols(list, project).size).toBe(0);
    const symbol = project.sketches.flatMap((s) => s.objects).find((o) => o.kind === 'symbol');
    if (symbol?.kind !== 'symbol') throw new Error('no symbol in the fixture');
    symbol.sidc = { ...symbol.sidc, entity: '999999' };
    const copy = structuredClone(project);
    expect([...invalidSymbols(list, project).keys()]).toEqual([symbol.id]);
    expect(project).toEqual(copy);
  });
});

it('offers only values that validate', () => {
  for (const s of list.data.symbolSets) {
    const base = plainSidc(s.code, firstOf(s.code));
    for (const field of ['context', 'standardIdentity', 'status', 'hqTfDummy', 'amplifier'] as const) {
      for (const v of allowedValues(list, field, s.code))
        expect(fieldsOf({ ...base, [field]: v.code })).toEqual([]);
    }
    for (const sector of ['sector1', 'sector2'] as const) {
      for (const c of allowedModifiers(list, sector, s.code, base.entity)) {
        expect(fieldsOf(withModifier(base, sector, c))).toEqual([]);
      }
    }
  }
});

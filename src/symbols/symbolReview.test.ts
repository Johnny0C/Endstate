// What was found when the common symbols and the modifiers were compared with the standard (stage 9.3).
import { describe, expect, it } from 'vitest';
import common from '../../data/app6e-v1/common-symbols.json';
import review from '../../data/app6e-v1/symbol-review.json';
import { loadCodeList } from './codelist';
import { ownDrawings } from './corrections';

const list = await loadCodeList();
const codes = common.groups.flatMap((g) => Object.entries(g.codes));
const render = (key: string) => {
  const [set, code] = key.split(':') as [string, string];
  return list.data.symbolSets.find((s) => s.code === set)?.entities.find((e) => e.code === code);
};

describe('the common symbols', () => {
  it('are all in the code list, once, by their official name', () => {
    expect(new Set(codes.map(([key]) => key)).size).toBe(codes.length);
    for (const [key, name] of codes) expect([key, render(key)?.name]).toEqual([key, name]);
  });

  it('are the only ones with findings, each in one list', () => {
    const { different, small, missing } = review.symbols;
    const found = [different, small, missing].flatMap((l) => Object.keys(l));
    expect(new Set(found).size).toBe(found.length);
    const keys = codes.map(([key]) => key);
    expect(found.filter((k) => !keys.includes(k))).toEqual([]);
  });

  it('have a drawing, or one that waits for the owner', () => {
    const undrawn = codes.map(([key]) => key).filter((k) => render(k)?.render.engine === 'placeholder');
    for (const key of Object.keys(review.symbols.missing)) expect(ownDrawings[key]?.missing, key).toBe(true);
    expect(undrawn.filter((k) => !(k in review.symbols.missing))).toEqual([]);
  });
});

describe('the findings on modifiers', () => {
  it('name modifiers of the code list', () => {
    const { different, small } = review.amplifiers;
    const keys = [...Object.keys(different), ...Object.keys(small)];
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys.filter((k) => k.startsWith('modifier/'))) {
      const [, set, sector, code] = key.split('/') as [string, string, '1' | '2', string];
      const table =
        set === 'common'
          ? list.data.commonModifiers[`sector${sector}`]
          : list.data.symbolSets.find((s) => s.code === set)?.[`sector${sector}`];
      expect([key, table?.modifiers.some((m) => m.code === code)]).toEqual([key, true]);
    }
  });
});

// Drawings corrected to the standard (plan 4, stage 4.2c): only the main icon may change, and our own
// drawings must fit the library they are laid over.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Sidc } from '../model/schema';
import { indexCodeList, loadCodeList, type CodeList, type CodeListData } from './codelist';
import { correctedLibraries, iconFits, ownDrawings, ownModifiers } from './corrections';
import { createSymbolEngine, type Picture } from './engine';
import { milsymbolRenderer, ownRenderer, uncorrectedRenderer } from './milsymbolRenderer';
import { plainSidc } from './sidc';
import type { SvgPart } from './svgParts';
import type { SymbolConfig } from './validate';

let list: CodeList;
beforeAll(async () => {
  list = await loadCodeList();
});

const config = (key: string, more: Partial<Sidc> = {}, modifiers = {}): SymbolConfig => {
  const [set, entity] = key.split(':') as [Sidc['symbolSet'], string];
  return { sidc: { ...plainSidc(set, entity), ...more }, modifiers };
};
const json = (p: SvgPart) => JSON.stringify(p);
/** The parts of a picture that are not in the other one. */
const changed = (a: Picture, b: Picture) => {
  const other = new Set(b.parts.map(json));
  return a.parts.filter((p) => !other.has(json(p)));
};
const LABELS = { T: '1-11', M: '43 BDE' };

describe('icons at the size of the standard', () => {
  it('are made for the library in use and for existing codes', () => {
    for (const library of correctedLibraries) expect(library).toBe(`milsymbol ${milsymbolRenderer.version}`);
    for (const key of Object.keys(iconFits)) {
      const [set, code] = key.split(':') as [string, string];
      expect(list.entity(set, code)?.render.engine, key).toBe('milsymbol');
    }
  });

  it('change only the icon, for every identity: not the frame, the labels, the point or the bounds', () => {
    for (const key of Object.keys(iconFits)) {
      for (const standardIdentity of ['0', '3', '4', '6'] as const) {
        const c = config(key, { standardIdentity, hqTfDummy: '2' }, LABELS);
        const [before, after] = [uncorrectedRenderer.draw(c), milsymbolRenderer.draw(c)];
        expect(after.parts.length, key).toBeGreaterThan(0);
        // One group: the scaled icon.
        const [icon, ...more] = changed(after, before);
        expect(more, key).toEqual([]);
        expect(icon?.tag, key).toBe('g');
        const texts = (p: Picture) =>
          p.parts.filter((x) => x.tag === 'text' && Object.values(LABELS).includes(x.text));
        expect(texts(after), key).toEqual(texts(before));
        expect(texts(after), key).toHaveLength(2);
        expect([after.anchor, after.bounds], key).toEqual([before.anchor, before.bounds]);
      }
    }
  });

  it('halve a rifle, keep its lines wide enough, and keep its size next to a modifier', () => {
    const iconOf = (more: Partial<Sidc>) => {
      const c = config('15:110100', more);
      return json(changed(milsymbolRenderer.draw(c), uncorrectedRenderer.draw(c))[0] as SvgPart);
    };
    const { scale } = iconFits['15:110100'] as { scale: number };
    expect(scale).toBeCloseTo(0.48, 1);
    const alone = iconOf({});
    expect(alone).toContain(`scale(${scale})`);
    const width = Number(/"strokeWidth":"([\d.]+)"/.exec(alone)?.[1]);
    expect(width * scale).toBeCloseTo(2);
    expect(iconOf({ sector1: '01' })).toBe(alone);
  });

  it('do not leak into the next symbol', () => {
    const before = uncorrectedRenderer.fingerprint(config('15:110100'));
    milsymbolRenderer.draw(config('15:110100', { sector1: '01' }));
    expect(uncorrectedRenderer.fingerprint(config('15:110100'))).toBe(before);
  });
});

describe('our own drawings', () => {
  it('can all be drawn, for every identity, and differ from the library only in the icon', () => {
    expect(Object.keys(ownDrawings)).toHaveLength(52);
    for (const key of Object.keys(ownDrawings)) {
      for (const standardIdentity of ['0', '3', '4', '6'] as const) {
        const c = config(key, { standardIdentity });
        const [library, own] = [uncorrectedRenderer.draw(c), ownRenderer.draw(c)];
        const drawing = ownDrawings[key]!;
        // An empty edit: the library has the standard's drawing, only under another name.
        const asLibrary = 'edit' in drawing && !drawing.edit.length;
        expect(JSON.stringify(own.parts) === JSON.stringify(library.parts), key).toBe(asLibrary);
        if (asLibrary) expect(drawing.missing, key).toBe(true);
        expect(own.parts.length, key).toBeGreaterThan(0);
        if (key.startsWith('25:')) continue;
        expect(own.parts[0], key).toEqual(library.parts[0]);
        expect([own.anchor, own.bounds], key).toEqual([library.anchor, library.bounds]);
      }
    }
  });

  it('do not follow the frame where the standard keeps the lines in the main sector (decision 37)', () => {
    const refining = Object.keys(ownDrawings).filter((key) => ownDrawings[key]?.refines);
    expect(refining).toHaveLength(6);
    for (const key of refining) {
      const icon = (standardIdentity: '3' | '6') => {
        const own = ownDrawings[key] as { parts: unknown[] };
        const { parts } = ownRenderer.draw(config(key, { standardIdentity }));
        return JSON.stringify(parts.slice(-own.parts.length));
      };
      expect(icon('3'), key).toBe(icon('6'));
    }
  });

  it('keep the point of a control measure where the library has it', () => {
    for (const key of Object.keys(ownDrawings).filter((k) => k.startsWith('25:'))) {
      const point = (r: typeof ownRenderer) => r.draw(config(key)).anchor;
      expect(point(ownRenderer).x, key).toBeCloseTo(point(uncorrectedRenderer).x);
      expect(point(ownRenderer).y, key).toBeCloseTo(point(uncorrectedRenderer).y);
    }
  });

  it('stay a placeholder until the code list releases them, and then take modifiers and labels', () => {
    const key = '10:161600';
    const engineWith = (engine: 'own' | 'placeholder') => {
      const data = structuredClone(list.data) as CodeListData;
      const set = data.symbolSets.find((s) => s.code === '10');
      const entity = set?.entities.find((e) => e.code === '161600');
      if (entity) entity.render = { engine };
      return createSymbolEngine(indexCodeList(data), [milsymbolRenderer, ownRenderer]);
    };
    expect(engineWith('placeholder').drawing(config(key)).state).toBe('placeholder');
    const engine = engineWith('own');
    const full = config(key, { sector1: '02', amplifier: '16' }, { T: 'A' });
    expect(engine.drawing(full)).toMatchObject({ state: 'drawn', issues: [] });
    expect(engine.undrawn(full)).toEqual([]);
  });
});

describe('our own sector modifiers (stage 9.4)', () => {
  const sectorOf = (key: string) => (key.split('/')[1] === '1' ? 'sector1' : 'sector2');
  const texts = (p: Picture) => p.parts.flatMap((x) => (x.tag === 'text' ? [x.text] : []));
  /** The code list with our signs and the colour of civilians approved, or not. */
  const engineWith = (approved: boolean) => {
    const data = structuredClone(list.data) as CodeListData;
    for (const key of Object.keys(ownModifiers)) {
      const [set, , code] = key.split('/');
      const table = data.symbolSets.find((s) => s.code === set)?.[sectorOf(key)];
      const modifier = table?.modifiers.find((m) => m.code === code);
      if (!modifier) throw new Error(`${key} does not exist`);
      modifier.render = { engine: approved ? 'own' : 'milsymbol' };
    }
    if (approved) Object.assign(data, { standardCivilians: true, targetSigns: true });
    else {
      delete data.standardCivilians;
      delete data.targetSigns;
    }
    return createSymbolEngine(indexCodeList(data), [milsymbolRenderer, ownRenderer]);
  };
  const ENTITY: Record<string, string> = { '10': '10:121100', '20': '20:110600', '40': '40:110101' };

  it('replace only that sign, for every identity, once they are approved', () => {
    const [before, after] = [engineWith(false), engineWith(true)];
    expect(Object.keys(ownModifiers)).toHaveLength(15);
    for (const key of Object.keys(ownModifiers)) {
      const [set, , code] = key.split('/') as [string, string, string];
      for (const standardIdentity of ['0', '3', '4', '6'] as const) {
        const c = config(ENTITY[set]!, { standardIdentity, [sectorOf(key)]: code }, LABELS);
        const [a, b] = [before.drawing(c), after.drawing(c)];
        if (a.state !== 'drawn' || b.state !== 'drawn') throw new Error(`${key} is not drawn`);
        // One sign of the library goes; the rest stays, in place.
        expect(changed(a, b), key).toHaveLength(1);
        expect(changed(b, a).length, key).toBeGreaterThan(0);
        expect([b.anchor, b.bounds], key).toEqual([a.anchor, a.bounds]);
        expect(after.undrawn(c), key).toEqual(before.undrawn(c));
      }
    }
  });

  it('take the right sector next to another modifier, own or common, also on our own icon', () => {
    const engine = engineWith(true);
    const shown = (key: string, more: Partial<Sidc>) => {
      const d = engine.drawing(config(key, more));
      if (d.state !== 'drawn') throw new Error(`${key} is not drawn`);
      return texts(d);
    };
    expect(shown('10:121100', { sector1: '73', sector2: '45' })).toEqual(['LHS', 'SPT']);
    expect(shown('10:121100', { sector1: '74', sector2: '10', commonSector2: '1' })).toEqual(['PLS', 'AUT']);
    expect(shown('10:121801', { sector1: '56', sector2: '45' })).toEqual(['WPN', 'SPT']);
    expect(shown('20:110600', { sector1: '06', sector2: '05' }).slice(-2)).toEqual(['CO', 'AER']);
    // The same digits as a common modifier are another sign.
    expect(shown('10:121100', { sector1: '30', commonSector1: '1' })).toEqual([]);
    expect(shown('10:121100', { sector1: '43', commonSector1: '1' })).toEqual(['CIV']);
  });

  it('come with the restricted target and no strike signs, on every frame but not on control measures', () => {
    const [before, after] = [engineWith(false), engineWith(true)];
    const drawn = (engine: typeof after, c: SymbolConfig) => {
      const d = engine.drawing(c);
      if (d.state !== 'drawn') throw new Error('not drawn');
      return d;
    };
    for (const key of ['10:121100', '11:110100', '15:110100', '20:110600', '27:110201', '40:110101'])
      for (const standardIdentity of ['1', '3', '4', '6'] as const) {
        const plain = drawn(after, config(key, { standardIdentity }));
        for (const context of ['3', '4'] as const) {
          const c = config(key, { standardIdentity, context });
          const d = drawn(after, c);
          // The symbol itself, with the sign on top and at the same point.
          expect(d.parts.slice(0, plain.parts.length), key).toEqual(plain.parts);
          expect(json(d.parts[plain.parts.length]!), key).toContain('#ffff00');
          expect(d.anchor, key).toEqual(plain.anchor);
          expect(d.bounds.y, key).toBeLessThanOrEqual(26);
          expect(d.bounds.x + d.bounds.w, key).toBeGreaterThanOrEqual(175);
          expect(after.undrawn(c), key).toEqual([]);
          expect(before.undrawn(c), key).toEqual(['context']);
        }
      }
    // In an exercise: the sign and the library's letter.
    const both = drawn(after, config('10:121100', { context: '5' }));
    expect(texts(both)).toEqual(texts(drawn(after, config('10:121100', { context: '1' }))));
    expect(json(both.parts.at(-1)!)).toBe(json(drawn(after, config('10:121100', { context: '3' })).parts.at(-1)!));
    expect(after.undrawn(config('25:130100', { context: '3' }))).toEqual(['context']);
  });

  it('do not leak into the next symbol', () => {
    const c = config('10:121100', { sector1: '73' });
    engineWith(true).drawing(c);
    expect(texts(milsymbolRenderer.draw(c))).toEqual(['CIV']);
  });

  it('give civilians the colour of their identity instead of pink', () => {
    const fill = (approved: boolean, key: string, standardIdentity: '1' | '3' | '4' | '6') => {
      const d = engineWith(approved).drawing(config(key, { standardIdentity }));
      return d.state === 'drawn' ? d.parts[0]?.attrs.fill : undefined;
    };
    for (const key of ['11:110100', '15:160400']) {
      const like = key.startsWith('11') ? '10:121100' : '15:110100';
      for (const identity of ['1', '3', '4', '6'] as const) {
        expect(fill(true, key, identity)).toBe(fill(true, like, identity));
        if (identity !== '6') expect(fill(false, key, identity)).not.toBe(fill(true, key, identity));
      }
    }
  });
});

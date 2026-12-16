// Drawings corrected to the standard (plan 4, stage 4.2c): only the main icon may change, and our own
// drawings must fit the library they are laid over.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Sidc } from '../model/schema';
import { indexCodeList, loadCodeList, type CodeList, type CodeListData } from './codelist';
import { correctedLibraries, iconFits, ownDrawings } from './corrections';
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
    expect(Object.keys(ownDrawings)).toHaveLength(47);
    for (const key of Object.keys(ownDrawings)) {
      for (const standardIdentity of ['0', '3', '4', '6'] as const) {
        const c = config(key, { standardIdentity });
        const [library, own] = [uncorrectedRenderer.draw(c), ownRenderer.draw(c)];
        expect(JSON.stringify(own.parts), key).not.toBe(JSON.stringify(library.parts));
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

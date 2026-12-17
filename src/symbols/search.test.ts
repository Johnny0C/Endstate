// The category tree and the search over the real code list (plan 4, stage 4.4).
import { beforeAll, describe, expect, it } from 'vitest';
import { loadCodeList, type CodeList } from './codelist';
import abbreviations from '../../data/aap15/search.json';
import { categoryPath, graphicContext, libraryTree, searchIndex, searchSymbols, type LibraryGroup } from './search';
import { isGraphic, isPlaceable } from './validate';

let list: CodeList;
beforeAll(async () => {
  list = await loadCodeList();
});

const keysOf = (g: LibraryGroup): string[] => [...g.entries.map((e) => e.key), ...g.groups.flatMap(keysOf)];

describe('library tree', () => {
  it('holds every symbol that can be placed exactly once, and nothing else', () => {
    const keys = libraryTree(list).flatMap(keysOf);
    const placeable = list.data.symbolSets.flatMap((s) =>
      s.entities.filter(isPlaceable).map((e) => `${s.code}:${e.code}`),
    );
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual(placeable.sort());
  });

  it('follows the standard: a symbol with its neighbours, its subtypes in a category of that name', () => {
    const tree = libraryTree(list);
    expect(tree.map((g) => g.key)).toEqual(list.data.symbolSets.map((s) => s.code));
    const manoeuvre = tree[0]?.groups.find((g) => g.name === 'Movement and Manoeuvre');
    expect(manoeuvre?.entries.map((e) => e.entity.name)).toContain('Infantry');
    const infantry = manoeuvre?.groups.find((g) => g.name === 'Infantry');
    expect(infantry?.key).toBe('10:121100');
    expect(infantry?.entries.every((e) => e.entity.code.startsWith('1211'))).toBe(true);
    expect(infantry?.count).toBe(infantry?.entries.length);
  });

  it('counts all symbols below a category and leaves out empty ones', () => {
    const check = (g: LibraryGroup) => {
      expect(g.count).toBe(keysOf(g).length);
      expect(g.count).toBeGreaterThan(0);
      g.groups.forEach(check);
    };
    const tree = libraryTree(list);
    tree.forEach(check);
    const control = tree.find((g) => g.key === '25');
    expect(control?.groups.some((g) => g.name === 'Command and Control Points')).toBe(true);
    expect(control?.groups.some((g) => g.name === 'Command and Control Lines')).toBe(false);
  });

  it('for lines and areas: every one of them once, in the categories of set 25', () => {
    const tree = libraryTree(list, 'graphics');
    const graphics = list.data.symbolSets.flatMap((s) =>
      s.entities.filter(isGraphic).map((e) => `${s.code}:${e.code}`),
    );
    expect(tree.map((g) => g.key)).toEqual(['25']);
    expect(tree[0]?.entries).toEqual([]); // The panel leaves this level out.
    expect(tree.flatMap(keysOf).sort()).toEqual(graphics.sort());
  });

  it('tells lines and areas with the same name apart by their heading', () => {
    expect(graphicContext(list, '151403')).toBe('Axis of Advance');
    expect(graphicContext(list, '140602')).toBe('Direction of Attack');
    expect(graphicContext(list, '270501')).toBe('Obstacle Effects');
    expect(graphicContext(list, '140300')).toBeUndefined();
    const graphics = list.data.symbolSets.flatMap((s) => s.entities.filter(isGraphic));
    const shown = graphics.map((e) => `${e.name}|${graphicContext(list, e.code) ?? ''}`.toLowerCase());
    expect(shown.filter((name, i) => shown.indexOf(name) !== i)).toEqual([]);
  });

  it('gives the category path of a symbol', () => {
    expect(categoryPath(list, '10', '121100')).toEqual(['LAND UNIT', 'Movement and Manoeuvre']);
    expect(categoryPath(list, '10', '000000')).toEqual(['LAND UNIT']);
  });
});

describe('symbol search', () => {
  const search = (text: string) => searchSymbols(searchIndex(list), text);
  const keys = (text: string) => search(text)?.entries.map((e) => e.key) ?? [];
  const first = (text: string) => search(text)?.entries[0]?.entity.name;

  it('an empty query gives no result list; nonsense gives an empty one', () => {
    expect(search('')).toBeUndefined();
    expect(search('  - ')).toBeUndefined();
    expect(search('qqqq')).toEqual({ entries: [], others: 0, abbreviations: [] });
  });

  it('the exact name comes first, then names that start with it', () => {
    expect(keys('infantry')[0]).toBe('10:121100');
    expect(first('INF')).toBe('Infantry');
  });

  it('ignores capitals, hyphens and the order of the words', () => {
    expect(keys('civil-military cooperation')).toContain('10:110300');
    expect(keys('Civil–Military')).toContain('10:110300');
    expect(keys('cooperation civil')).toContain('10:110300');
  });

  it('every word must fit: in the name, inside a word, or in the category', () => {
    const names = search('liaison recon')?.entries.map((e) => e.entity.name);
    expect(names).toContain('Reconnaissance and Liaison Element');
    expect(names).not.toContain('Liaison');
    expect(keys('fantry')).toContain('10:121100');
    expect(keys('manoeuvre infantry')).toContain('10:121100');
  });

  it('a match in the name comes before one in the category only', () => {
    const entries = search('fires')?.entries ?? [];
    const inName = entries.map((e) => /\bfires/i.test(e.entity.name));
    expect(inName.lastIndexOf(true)).toBeLessThan(inName.indexOf(false));
  });

  it('finds codes: whole, the start, and with the symbol set', () => {
    expect(keys('121100')[0]).toBe('10:121100');
    expect(keys('10121100')).toEqual(['10:121100']);
    expect(keys('10 121100')[0]).toBe('10:121100');
    expect(keys('25:281300')[0]).toBe('25:281300');
    expect(keys('1211').every((k) => k.includes('1211'))).toBe(true);
  });

  it('reports matching lines and areas, but never lists them or headings', () => {
    const boundary = search('light line');
    expect(boundary?.others).toBeGreaterThan(0);
    expect(keys('light line')).not.toContain('25:110200');
    const lines = searchSymbols(searchIndex(list), 'main attack', 'graphics');
    expect(lines?.entries.slice(0, 2).map((e) => e.key)).toEqual(['25:140602', '25:151403']);
    expect(lines?.entries.every((e) => isGraphic(e.entity))).toBe(true);
    const all = searchSymbols(searchIndex(list), 'control')?.entries ?? [];
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((e) => isPlaceable(e.entity))).toBe(true);
  });
});

describe('abbreviations (AAP-15)', () => {
  const search = (text: string) => searchSymbols(searchIndex(list, abbreviations), text);
  const names = (text: string) => search(text)?.entries.map((e) => e.entity.name) ?? [];
  const meanings = (text: string) => search(text)?.abbreviations.map((a) => a.meaning) ?? [];

  it('finds what an abbreviation stands for, before words that only start with it', () => {
    expect(names('APC')[0]).toBe('Armoured Personnel Carrier');
    expect(names('mbt')[0]).toBe('Tank');
    const sp = names('SP');
    expect(sp[0]).toMatch(/Start Point|Supply Point|Self.Propelled/);
    expect(sp.indexOf('Special Forces')).toBeGreaterThan(0);
    expect(meanings('APC')).toEqual(['armoured personnel carrier']);
  });

  it('works together with other words, and as more than one word', () => {
    expect(names('APC recovery')).toEqual(['Armoured Personnel Carrier, Recovery']);
    expect(names('info ops')[0]).toBe('Information Operations');
    expect(names('A/C').length).toBeGreaterThan(0);
  });

  it('names only the meanings that found something, and none for an ordinary word', () => {
    for (const m of meanings('CP')) {
      const finds = abbreviations.find((a) => a.abbr === 'CP' && a.meaning === m)?.finds ?? '?';
      expect(search(finds)!.entries.length + search(finds)!.others).toBeGreaterThan(0);
    }
    expect(meanings('infantry')).toEqual([]);
  });

  it('leaves out the one the owner refused, and every other one finds a name in the code list', () => {
    expect(abbreviations.some((a) => a.abbr === 'ACP' && a.meaning === 'airborne command post')).toBe(false);
    expect(abbreviations.length).toBe(312);
    const all = JSON.stringify(list.data)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ');
    const lost = abbreviations.filter(
      (a) => !all.includes(a.finds.toLowerCase().replace(/[^a-z0-9]+/g, ' ')),
    );
    expect(lost).toEqual([]);
  });
});

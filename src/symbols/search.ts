// Finding symbols (plan 4, stage 4.4): the category tree and the search, both from the official code
// list. Only symbols that can be placed are in them; headings of the standard become categories.
import type { CodeList, Entity, SymbolSetCode } from './codelist';
import { isPlaceable } from './validate';

export interface LibraryEntry {
  /** "10:121100" */
  key: string;
  set: SymbolSetCode;
  entity: Entity;
}

/**
 * A category: its own symbols first, then the categories below it. A symbol that has subtypes is listed
 * with its neighbours, and its subtypes are in a category of the same name.
 */
export interface LibraryGroup {
  /** "10" for a symbol set, "10:120000" below it. */
  key: string;
  name: string;
  entries: LibraryEntry[];
  groups: LibraryGroup[];
  /** All symbols in it, those of the categories below included. */
  count: number;
}

export const entryKey = (set: string, code: string) => `${set}:${code}`;

/** One category per symbol set, in the order of the standard. Categories without symbols are left out. */
export function libraryTree(list: CodeList): LibraryGroup[] {
  return list.data.symbolSets
    .map((set) => {
      const children = new Map<string | undefined, Entity[]>();
      for (const e of set.entities) {
        const siblings = children.get(e.parent);
        if (siblings) siblings.push(e);
        else children.set(e.parent, [e]);
      }
      const build = (key: string, name: string, parent: string | undefined): LibraryGroup => {
        const below = children.get(parent) ?? [];
        const entries = below
          .filter(isPlaceable)
          .map((entity) => ({ key: entryKey(set.code, entity.code), set: set.code, entity }));
        const groups = below
          .map((e) => build(entryKey(set.code, e.code), e.name, e.code))
          .filter((g) => g.count > 0);
        const count = entries.length + groups.reduce((n, g) => n + g.count, 0);
        return { key, name, entries, groups, count };
      };
      return build(set.code, set.name, undefined);
    })
    .filter((g) => g.count > 0);
}

/** Where a symbol is in the standard: its symbol set, then the headings above it. */
export function categoryPath(list: CodeList, set: string, code: string): string[] {
  const path: string[] = [];
  let parent = list.entity(set, code)?.parent;
  while (parent !== undefined) {
    const e = list.entity(set, parent);
    if (!e) break;
    path.unshift(e.name);
    parent = e.parent;
  }
  const setName = list.data.symbolSets.find((s) => s.code === set)?.name;
  return setName === undefined ? path : [setName, ...path];
}

// ---- Search ----

interface Indexed extends LibraryEntry {
  name: string;
  nameWords: string[];
  categoryWords: string[];
  /** Symbol set and entity together: "10121100". */
  digits: string;
  placeable: boolean;
}
export type SearchIndex = readonly Indexed[];

export interface SearchResult {
  entries: LibraryEntry[];
  /** Lines and areas that match too. They cannot be placed until Phase 5. */
  linesAndAreas: number;
}

/** Lower case, without accents, and with every other sign as a space: "Civil–Military" is "civil military". */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const isLineOrArea = (e: Entity) =>
  !e.trainingOnly && (e.geometry?.kind === 'line' || e.geometry?.kind === 'area');

export function searchIndex(list: CodeList): SearchIndex {
  return list.data.symbolSets.flatMap((set) =>
    set.entities
      .filter((e) => isPlaceable(e) || isLineOrArea(e))
      .map((entity) => {
        const name = plain(entity.name);
        return {
          key: entryKey(set.code, entity.code),
          set: set.code,
          entity,
          name,
          nameWords: name.split(' '),
          categoryWords: plain(categoryPath(list, set.code, entity.code).join(' ')).split(' '),
          digits: set.code + entity.code,
          placeable: isPlaceable(entity),
        };
      }),
  );
}

/** How well one word fits: 2 a word of the name or the code starts with it, 3 inside the name, 4 the category. */
function wordRank(e: Indexed, word: string): number | undefined {
  if (e.nameWords.some((w) => w.startsWith(word))) return 2;
  if (/^\d{2,}$/.test(word)) {
    if (word === e.set || e.entity.code.startsWith(word)) return 2;
    if (word.length > 2 && e.digits.startsWith(word)) return 2;
  }
  if (word.length > 2 && e.name.includes(word)) return 3;
  if (e.categoryWords.some((w) => w.startsWith(word))) return 4;
  return undefined;
}

function rank(e: Indexed, query: string, words: readonly string[]): number | undefined {
  if (e.name === query || e.entity.code === query || e.digits === words.join('')) return 0;
  if (e.name.startsWith(query)) return 1;
  let worst = 0;
  for (const word of words) {
    const r = wordRank(e, word);
    if (r === undefined) return undefined;
    worst = Math.max(worst, r);
  }
  return worst;
}

/**
 * The symbols in which every word of the query is found, in the name, the code or the category. The best
 * first; among equals the shortest name, then the order of the standard. Undefined for an empty query.
 */
export function searchSymbols(index: SearchIndex, text: string): SearchResult | undefined {
  const query = plain(text);
  if (!query) return undefined;
  const words = query.split(' ');
  const found: { e: Indexed; r: number }[] = [];
  let linesAndAreas = 0;
  for (const e of index) {
    const r = rank(e, query, words);
    if (r === undefined) continue;
    if (e.placeable) found.push({ e, r });
    else linesAndAreas++;
  }
  // The sort is stable, so equals keep the order of the standard.
  found.sort((a, b) => a.r - b.r || a.e.name.length - b.e.name.length);
  return { entries: found.map(({ e }) => e), linesAndAreas };
}

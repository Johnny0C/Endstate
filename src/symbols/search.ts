// Finding symbols (plan 4, stage 4.4), and lines and areas (plan 5, stage 5.4): the category tree and the
// search, both from the official code list. Only what can be placed is in them; headings of the standard
// become categories. The symbol library and the Tactical graphics panel each ask for their own kind.
import type { CodeList, Entity, SymbolSetCode } from './codelist';
import { isGraphic, isPlaceable } from './validate';

/** Single symbols, or the lines and areas of symbol set 25. */
export type LibraryKind = 'symbols' | 'graphics';
const isOfKind = (kind: LibraryKind) => (kind === 'symbols' ? isPlaceable : isGraphic);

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
export function libraryTree(list: CodeList, kind: LibraryKind = 'symbols'): LibraryGroup[] {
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
          .filter(isOfKind(kind))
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

/** The names that more than one line or area has, such as "Main Attack" and "Circular". */
const sharedNames = new WeakMap<CodeList, ReadonlySet<string>>();
function namesSharedIn(list: CodeList): ReadonlySet<string> {
  let shared = sharedNames.get(list);
  if (!shared) {
    const all = list.data.symbolSets.flatMap((s) => s.entities.filter(isGraphic)).map((e) => plain(e.name));
    shared = new Set(all.filter((name, i) => all.indexOf(name) !== i));
    sharedNames.set(list, shared);
  }
  return shared;
}

/** The heading a line or area is under, when its name alone does not tell which one it is. */
export function graphicContext(list: CodeList, code: string): string | undefined {
  const e = list.entity('25', code);
  if (!e?.parent || !isGraphic(e) || !namesSharedIn(list).has(plain(e.name))) return undefined;
  return list.entity('25', e.parent)?.name;
}

// ---- Search ----

/** An abbreviation of AAP-15 (data/aap15/search.json) and the words it stands for in the official names. */
export interface Abbreviation {
  abbr: string;
  meaning: string;
  finds: string;
}

interface Indexed extends LibraryEntry {
  name: string;
  nameWords: string[];
  categoryWords: string[];
  /** Symbol set and entity together: "10121100". */
  digits: string;
  placeable: boolean;
}
export interface SearchIndex {
  entries: readonly Indexed[];
  /** By the abbreviation as it is searched for: "a c" for "A/C". */
  abbreviations: ReadonlyMap<string, readonly Abbreviation[]>;
}

export interface SearchResult {
  entries: LibraryEntry[];
  /** How many of the other kind match too: lines and areas, or single symbols. */
  others: number;
  /** What the abbreviations in the query stand for, as far as that found something. */
  abbreviations: Abbreviation[];
}

/** Lower case, without accents, and with every other sign as a space: "Civil–Military" is "civil military". */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function searchIndex(list: CodeList, abbreviations: readonly Abbreviation[] = []): SearchIndex {
  const byText = new Map<string, Abbreviation[]>();
  for (const a of abbreviations) {
    const key = plain(a.abbr);
    byText.set(key, [...(byText.get(key) ?? []), { ...a, finds: plain(a.finds) }]);
  }
  const entries = list.data.symbolSets.flatMap((set) =>
    set.entities
      .filter((e) => isPlaceable(e) || isGraphic(e))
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
  return { entries, abbreviations: byText };
}

/** The abbreviations among these that stand for words in the symbol's name. */
const standsFor = (e: Indexed, all: readonly Abbreviation[] | undefined) =>
  (all ?? []).filter((a) => ` ${e.name} `.includes(` ${a.finds} `));

/**
 * How well one word fits: 1 it is an abbreviation of words in the name, 3 a word of the name or the code
 * starts with it, 4 inside the name, 5 the category.
 */
function wordRank(e: Indexed, word: string, abbreviated: boolean): number | undefined {
  if (abbreviated) return 1;
  if (e.nameWords.some((w) => w.startsWith(word))) return 3;
  if (/^\d{2,}$/.test(word)) {
    if (word === e.set || e.entity.code.startsWith(word)) return 3;
    if (word.length > 2 && e.digits.startsWith(word)) return 3;
  }
  if (word.length > 2 && e.name.includes(word)) return 4;
  if (e.categoryWords.some((w) => w.startsWith(word))) return 5;
  return undefined;
}

/**
 * The symbols in which every word of the query is found: in the name (also as an abbreviation), the code or
 * the category. The best first; among equals the shortest name, then the order of the standard. Undefined
 * for an empty query.
 */
export function searchSymbols(
  index: SearchIndex,
  text: string,
  kind: LibraryKind = 'symbols',
): SearchResult | undefined {
  const query = plain(text);
  if (!query) return undefined;
  const words = query.split(' ');
  const digits = words.join('');
  // An abbreviation can be the whole query ("info ops", "a/c") or one of its words.
  const whole = index.abbreviations.get(query);
  const perWord = words.map((w) => index.abbreviations.get(w));
  const used = new Set<Abbreviation>();

  const rank = (e: Indexed): number | undefined => {
    const asWhole = standsFor(e, whole);
    const asWord = perWord.map((all) => standsFor(e, all));
    let worst: number | undefined = 0;
    for (const [i, word] of words.entries()) {
      const r = wordRank(e, word, !!asWord[i]?.length);
      worst = r === undefined || worst === undefined ? undefined : Math.max(worst, r);
    }
    if (worst !== undefined) for (const a of asWord.flat()) used.add(a);
    for (const a of asWhole) used.add(a);
    if (e.name === query || e.entity.code === query || e.digits === digits) return 0;
    if (asWhole.length) return 1;
    if (e.name.startsWith(query)) return Math.min(worst ?? 2, 2);
    return worst;
  };

  const found: { e: Indexed; r: number }[] = [];
  let others = 0;
  for (const e of index.entries) {
    const r = rank(e);
    if (r === undefined) continue;
    if (e.placeable === (kind === 'symbols')) found.push({ e, r });
    else others++;
  }
  // The sort is stable, so equals keep the order of the standard.
  found.sort((a, b) => a.r - b.r || a.e.name.length - b.e.name.length);
  return { entries: found.map(({ e }) => e), others, abbreviations: [...used] };
}

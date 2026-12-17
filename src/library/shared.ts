// What several symbols have in common (plan 4, stage 4.5): the builder edits one symbol or many, and
// offers only what the standard allows for all of them. Pure functions.
import type { Sidc } from '../model/schema';
import type { CodeField, CodeList, FieldValue, Sector, TextField } from '../symbols/codelist';
import { graphicOf } from '../symbols/graphics';
import {
  allowedModifiers,
  allowedTextFields,
  allowedValues,
  type ModifierChoice,
  type SymbolConfig,
} from '../symbols/validate';

/** The value they all have, or 'mixed'. */
export function common<C extends SymbolConfig, T extends string | number | boolean>(
  configs: readonly C[],
  get: (c: C) => T,
): T | 'mixed' {
  const first = get(configs[0] as C);
  return configs.every((c) => get(c) === first) ? first : 'mixed';
}

/** One of each kind: what is allowed depends only on the symbol set, the entity and the echelon. */
export function kindsOf(configs: readonly SymbolConfig[]): Sidc[] {
  const kinds = new Map(
    configs.map(({ sidc }) => [`${sidc.symbolSet}${sidc.entity}${sidc.amplifier}`, sidc] as const),
  );
  return [...kinds.values()];
}

function inAll<T>(kinds: readonly Sidc[], allowed: (sidc: Sidc) => T[], id: (item: T) => unknown): T[] {
  const [first, ...rest] = kinds.map(allowed);
  const others = rest.map((items) => new Set(items.map(id)));
  return (first ?? []).filter((item) => others.every((o) => o.has(id(item))));
}

export const sharedValues = (list: CodeList, field: CodeField, kinds: readonly Sidc[]): FieldValue[] =>
  inAll(
    kinds,
    (s) => {
      const values = allowedValues(list, field, s.symbolSet, s.entity);
      // "None" is no choice where the standard calls the echelon mandatory.
      const needed = field === 'amplifier' && s.symbolSet === '25' && graphicOf(s.entity)?.needsEchelon;
      return needed ? values.filter((v) => v.code !== '00') : values;
    },
    (v) => v.code,
  );

/** A symbol set's own modifiers are only shared within that set: the same code means something else in another. */
export const sharedModifiers = (list: CodeList, sector: Sector, kinds: readonly Sidc[]): ModifierChoice[] =>
  inAll(
    kinds,
    (s) => allowedModifiers(list, sector, s.symbolSet, s.entity),
    (c) => c.modifier,
  );

export const sharedTextFields = (list: CodeList, kinds: readonly Sidc[]): TextField[] =>
  inAll(
    kinds,
    (s) => allowedTextFields(list, s),
    (f) => f.id,
  );

/** The same symbol with another text in a field; an empty text removes it. */
export function withText(c: SymbolConfig, id: string, text: string): SymbolConfig {
  const modifiers = Object.fromEntries(Object.entries(c.modifiers).filter(([k]) => k !== id));
  return { ...c, modifiers: text ? { ...modifiers, [id]: text } : modifiers };
}

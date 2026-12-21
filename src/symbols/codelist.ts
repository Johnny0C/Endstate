// The APP-6(E) Ver 1 code list (data/app6e-v1/codelist.json), typed and indexed. It is the app's only
// definition of which codes exist and what may be combined (decision 9), never a drawing library.
// Loaded on demand, as its own file, because only symbols need it; it is precached for offline use.
import type { Sidc } from '../model/schema';

export type SymbolSetCode = Sidc['symbolSet'];

/** How a code is drawn. "own": by us, after the standard (decision 35). "placeholder": valid, but shown as "Symbol not available" (decision 12). */
export interface RenderInfo {
  engine: 'milsymbol' | 'own' | 'mil-sym-ts' | 'placeholder' | 'none';
  reason?: string;
  libraryName?: string | null;
  /** A person compared the drawing with the standard's picture; missing = not yet checked. */
  checked?: true;
}

export interface Entity {
  /** 6 digits: entity, type, subtype. */
  code: string;
  name: string;
  remarks?: string;
  level: 'entity' | 'type' | 'subtype';
  parent?: string;
  /** A heading in the standard: shown in the tree, never placed as a symbol. */
  trainingOnly: boolean;
  /** Marked as a heading, but Chapter 8 gives it a template and draw rules, so it can be placed (decision 45). */
  hasTemplate?: { page: number };
  /** The standard gives it no symbol of its own, so it is a heading too (decision 42). */
  noOwnSymbol?: { page: number };
  page: number;
  /** Missing on headings. How many points a line or area has is in graphics.ts, not here. */
  geometry?: { kind: 'point' | 'line' | 'area'; minPoints: number; maxPoints: number | null };
  /** Only on the few point symbols that may be rotated; null = by any angle. */
  rotation?: { stepDegrees: number | null; page: number };
  render: RenderInfo;
}

/** A drawing exists, but a person has not approved it, or judged it different from the standard's picture. */
export const drawingWaits = (e: Entity): boolean =>
  e.render.reason === 'own-drawing-waiting' || e.render.reason === 'drawing-differs';

export interface SectorModifier {
  /** 2 digits; 3 for a common modifier (its first digit is SIDC digit 21 or 22). */
  code: string;
  name: string;
  remarks?: string;
  page: number;
  /** The entities it may be used with; missing = all in its symbol set. */
  onlyWith?: string[];
  render: RenderInfo;
}
export interface ModifierTable {
  table: string;
  modifiers: SectorModifier[];
}

export interface FieldValue {
  code: string;
  name: string;
  footnote?: string;
  page: number;
  /** The symbol sets it applies to; missing = all. */
  symbolSets?: SymbolSetCode[];
  /** Standard identities only. */
  group?: 'Unknown' | 'Friend' | 'Neutral' | 'Hostile';
  /** Amplifiers (SIDC digits 9-10) only. */
  kind?: 'echelon' | 'mobility' | 'towedArray' | 'leadership';
}
export type CodeField = 'context' | 'standardIdentity' | 'status' | 'hqTfDummy' | 'amplifier';

/** A text amplifier (Table 1-5), e.g. T "Unique Designation". */
export interface TextField {
  id: string;
  name: string;
  min: number;
  max: number;
  maxForPoints?: number;
  pattern?: string;
  example?: string;
  values?: { code: string; name: string }[];
  /** Only with these echelons (field F). */
  echelons?: string[];
  symbolSets: SymbolSetCode[];
  page: number;
}

export interface CodeListData {
  formatVersion: number;
  edition: string;
  sidcVersion: string;
  acknowledgement: string;
  reasons: Record<string, string>;
  /** The owner approved civilians in the colour of their identity (stage 9.4); until then the library's pink. */
  standardCivilians?: true;
  /** The owner approved our restricted target and no strike signs; until then they are not drawn. */
  targetSigns?: true;
  sidcFields: Record<CodeField, { table: string; values: FieldValue[] }>;
  textFields: TextField[];
  symbolSets: {
    code: SymbolSetCode;
    name: string;
    entityTable: string;
    entities: Entity[];
    sector1: ModifierTable | null;
    sector2: ModifierTable | null;
  }[];
  commonModifiers: { sector1: ModifierTable; sector2: ModifierTable };
}

export type Sector = 'sector1' | 'sector2';

export interface CodeList {
  data: CodeListData;
  entity(symbolSet: string, code: string): Entity | undefined;
  /** A modifier of a symbol set's own table. "00" (none) is in some tables; it is never needed here. */
  modifier(symbolSet: string, sector: Sector, code: string): SectorModifier | undefined;
  /** A common modifier by its 3-digit code (Tables A-50 and A-51). */
  commonModifier(sector: Sector, code: string): SectorModifier | undefined;
  value(field: CodeField, code: string): FieldValue | undefined;
  textField(id: string): TextField | undefined;
}

const FORMAT_VERSION = 2;

export function indexCodeList(data: CodeListData): CodeList {
  if (data.formatVersion !== FORMAT_VERSION) {
    throw new Error(`The symbol code list has format ${data.formatVersion}, not ${FORMAT_VERSION}.`);
  }
  const entities = new Map<string, Entity>();
  const modifiers = new Map<string, SectorModifier>();
  const addTable = (key: string, table: ModifierTable | null) => {
    for (const m of table?.modifiers ?? []) modifiers.set(`${key}:${m.code}`, m);
  };
  for (const set of data.symbolSets) {
    for (const e of set.entities) entities.set(`${set.code}:${e.code}`, e);
    addTable(`${set.code}:sector1`, set.sector1);
    addTable(`${set.code}:sector2`, set.sector2);
  }
  addTable('common:sector1', data.commonModifiers.sector1);
  addTable('common:sector2', data.commonModifiers.sector2);
  const values = new Map<string, FieldValue>();
  for (const [field, { values: list }] of Object.entries(data.sidcFields)) {
    for (const v of list) values.set(`${field}:${v.code}`, v);
  }
  const textFields = new Map(data.textFields.map((f) => [f.id, f]));
  return {
    data,
    entity: (set, code) => entities.get(`${set}:${code}`),
    modifier: (set, sector, code) => modifiers.get(`${set}:${sector}:${code}`),
    commonModifier: (sector, code) => modifiers.get(`common:${sector}:${code}`),
    value: (field, code) => values.get(`${field}:${code}`),
    textField: (id) => textFields.get(id),
  };
}

let loading: Promise<CodeList> | undefined;

/** The code list, loaded and indexed once. A failed load is tried again the next time. */
export function loadCodeList(): Promise<CodeList> {
  loading ??= import('../../data/app6e-v1/codelist.json').then(
    (m) => indexCodeList(m.default as unknown as CodeListData),
    (e: unknown) => {
      loading = undefined;
      throw e;
    },
  );
  return loading;
}

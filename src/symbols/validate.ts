// What APP-6(E) Ver 1 allows for a symbol (master prompt §5.2), from the code list. Pure functions.
// - `allowed*`: the choices to offer for a symbol, so that an invalid one cannot be made.
// - `validateSymbol` and `validateGraphic`: every problem of a given configuration, for anything that comes
//   from outside the builder (a stored project, a favourite).
// - `fitToEntity`: after another base symbol is picked, drops what no longer applies, and says what.
// - `changeConfig`: the same after one field was changed, e.g. another echelon drops field F.
// The rules, their sources and what is NOT checked: docs/phase4/validation-rules.md,
// and for lines and areas docs/phase5/graphics-rules.md.
import type { StringKey } from '../i18n/en';
import type { Project, Sidc } from '../model/schema';
import {
  graphicFieldIds,
  graphicOf,
  numberedField,
  pointCountFits,
  pointRule,
  takesEchelon,
  takesModifier,
} from './graphics';
import { pointFieldIds } from './pointFields';
import type { CodeField, CodeList, Entity, FieldValue, Sector, SectorModifier, TextField } from './codelist';

export interface SymbolConfig {
  sidc: Sidc;
  /** Text amplifiers by field id, e.g. { T: '1-11' }. */
  modifiers: Readonly<Record<string, string>>;
  rotation?: number | undefined;
}

/** A line or area: the same attributes, with control points in mm instead of a place and a size. */
export interface GraphicConfig {
  sidc: Sidc;
  modifiers: Readonly<Record<string, string>>;
  points: readonly { x: number; y: number }[];
}

export interface SymbolIssue {
  /** What is wrong: a SIDC field, `text:<id>`, `rotation`, or the `points` of a line or area. */
  field: CodeField | 'entity' | Sector | 'rotation' | 'points' | `text:${string}`;
  message: StringKey;
  params: Record<string, string | number>;
}

const CODE_FIELDS: readonly CodeField[] = ['context', 'standardIdentity', 'status', 'hqTfDummy', 'amplifier'];
const SECTORS: readonly Sector[] = ['sector1', 'sector2'];
const NONE: Readonly<Record<CodeField, string>> = {
  context: '0',
  standardIdentity: '3',
  status: '0',
  hqTfDummy: '0',
  amplifier: '00',
};

/** "Unspecified": only a frame. The standard then wants all sector digits zero (A.11). */
const isUnspecified = (entity: string) => entity === '000000';

/** A category in the tree, never a symbol: marked so by the standard, or without a symbol of its own (decision 42). */
export const isHeading = (e: Entity) => (e.trainingOnly && !e.hasTemplate) || e.noOwnSymbol !== undefined;

/** A single-point symbol that may be placed: not a heading, and not a line or area. */
export const isPlaceable = (e: Entity) => !isHeading(e) && e.geometry?.kind === 'point';

/** A line or area that may be placed, with several control points (Phase 5). */
export const isGraphic = (e: Entity) =>
  !isHeading(e) && (e.geometry?.kind === 'line' || e.geometry?.kind === 'area');

export type DrawingCounts = Record<'total' | 'checked' | 'unchecked' | 'missing', number>;

/** How many of the symbols, or of the lines and areas, have a drawing that a person checked, for the About screen. */
export function drawingCounts(list: CodeList, counted: (e: Entity) => boolean = isPlaceable): DrawingCounts {
  const counts = { total: 0, checked: 0, unchecked: 0, missing: 0 };
  for (const e of list.data.symbolSets.flatMap((s) => s.entities)) {
    if (!counted(e)) continue;
    counts.total++;
    counts[e.render.engine === 'placeholder' ? 'missing' : e.render.checked ? 'checked' : 'unchecked']++;
  }
  return counts;
}

const isLineOrArea = (list: CodeList, symbolSet: string, entity: string): boolean => {
  const e = list.entity(symbolSet, entity);
  return !!e && isGraphic(e);
};

/**
 * The values of a code field that apply to a symbol set. With an entity also what its own template takes:
 * a line or area has an echelon only where the template has field B.
 */
export function allowedValues(
  list: CodeList,
  field: CodeField,
  symbolSet: Sidc['symbolSet'],
  entity?: string,
): FieldValue[] {
  const noEchelon =
    field === 'amplifier' && !!entity && isLineOrArea(list, symbolSet, entity) && !takesEchelon(entity);
  return list.data.sidcFields[field].values.filter(
    (v) => (!v.symbolSets || v.symbolSets.includes(symbolSet)) && (!noEchelon || v.code === NONE.amplifier),
  );
}

/** A modifier with the digits it is stored as. */
export interface ModifierChoice {
  modifier: SectorModifier;
  common: boolean;
}

/**
 * The sector modifiers allowed for an entity: its symbol set's own, then the common ones. A line or area has
 * only its own, and only where its template has a place for them.
 */
export function allowedModifiers(
  list: CodeList,
  sector: Sector,
  symbolSet: Sidc['symbolSet'],
  entity: string,
): ModifierChoice[] {
  if (isUnspecified(entity)) return [];
  const own = list.data.symbolSets.find((s) => s.code === symbolSet)?.[sector]?.modifiers ?? [];
  const graphic = isLineOrArea(list, symbolSet, entity);
  if (graphic && !takesModifier(entity, sector)) return [];
  // Table A-9 and A.13 name no symbol set the common tables are closed to, so neither do we.
  const common = graphic ? [] : list.data.commonModifiers[sector].modifiers;
  return [
    ...own
      .filter((m) => !/^0+$/.test(m.code) && (!m.onlyWith || m.onlyWith.includes(entity)))
      .map((modifier) => ({ modifier, common: false })),
    ...common.map((modifier) => ({ modifier, common: true })),
  ];
}

/** The modifier a symbol uses in a sector; undefined for none, null when its code does not exist. */
export function modifierOf(list: CodeList, sidc: Sidc, sector: Sector): ModifierChoice | undefined | null {
  const digits = sidc[sector];
  const flag = sector === 'sector1' ? sidc.commonSector1 : sidc.commonSector2;
  if (flag === '0' && digits === '00') return undefined;
  const common = flag !== '0';
  const modifier = common
    ? list.commonModifier(sector, flag + digits)
    : list.modifier(sidc.symbolSet, sector, digits);
  return modifier ? { modifier, common } : null;
}

/** The same symbol with another modifier in a sector (undefined = none). */
export function withModifier(sidc: Sidc, sector: Sector, choice: ModifierChoice | undefined): Sidc {
  const code = choice?.modifier.code ?? '00';
  const flag = choice?.common ? (code[0] as string) : '0';
  const digits = choice?.common ? code.slice(1) : code;
  return sector === 'sector1'
    ? { ...sidc, sector1: digits, commonSector1: flag }
    : { ...sidc, sector2: digits, commonSector2: flag };
}

/**
 * The text fields allowed for a symbol. Field F depends on the echelon too (1.2.13). A single control
 * measure has the fields in its own template (decision 33), in that order: these differ per symbol, and
 * the template is also right where Table 1-5 does not name the symbol set (field G of CBRN events). Lines
 * and areas likewise.
 */
export function allowedTextFields(list: CodeList, sidc: Sidc): TextField[] {
  const entity = list.entity(sidc.symbolSet, sidc.entity);
  // Also for a code that became a heading (decision 42): it has no template, so no fields.
  if (sidc.symbolSet === '25' && entity && (isPlaceable(entity) || entity.noOwnSymbol)) {
    return pointFieldIds(sidc.entity).flatMap((id) => list.textField(id) ?? []);
  }
  if (entity && isGraphic(entity)) {
    return graphicFieldIds(sidc.entity).flatMap((id) => graphicField(list, id) ?? []);
  }
  return list.data.textFields.filter(
    (f) => f.symbolSets.includes(sidc.symbolSet) && (!f.echelons || f.echelons.includes(sidc.amplifier)),
  );
}

/** A field of a line or area. X1 follows the rules of X, AM1 those of AM, and so on; the limit for points is left out. */
function graphicField(list: CodeList, id: string): TextField | undefined {
  const numbered = numberedField(id);
  const found = list.textField(numbered?.base ?? id);
  if (!found) return undefined;
  const { maxForPoints: _, ...field } = found;
  return numbered ? { ...field, id, name: `${field.name} ${numbered.n}` } : field;
}

/** The longest text in a field. */
export const maxLength = (f: TextField) => f.maxForPoints ?? f.max;

/** What is wrong with a text, or undefined. An empty text means "not used" and is not stored. */
export function textProblem(f: TextField, text: string): SymbolIssue | undefined {
  const issue = (message: StringKey, params: Record<string, string | number> = {}): SymbolIssue => ({
    field: `text:${f.id}`,
    message,
    params: { id: f.id, name: f.name, ...params },
  });
  if (f.values) {
    if (f.values.some((v) => v.code === text)) return undefined;
    return issue('symbol.invalid.textValue', { values: f.values.map((v) => v.code).join(', ') });
  }
  const length = [...text].length;
  if (length < f.min || length > maxLength(f)) {
    return issue('symbol.invalid.textLength', { min: f.min, max: maxLength(f) });
  }
  if (f.pattern && !new RegExp(f.pattern).test(text)) {
    return issue('symbol.invalid.textFormat', { example: f.example ?? '' });
  }
  return undefined;
}

/**
 * The text as the field wants it, when only capitals or leading zeros are missing ("151700adec26",
 * a direction of "45"). Any other text is returned as typed.
 */
export function normalizeText(f: TextField, text: string): string {
  if (!textProblem(f, text)) return text;
  const tries = [text.toUpperCase(), ...(f.id === 'Q' && /^\d+$/.test(text) ? [text.padStart(3, '0')] : [])];
  return tries.find((s) => !textProblem(f, s)) ?? text;
}

/** What is wrong with the base symbol itself, when it should be a single point or a line or area. */
function entityProblems(list: CodeList, sidc: Sidc, wanted: 'point' | 'graphic'): SymbolIssue[] {
  const entity = list.entity(sidc.symbolSet, sidc.entity);
  const problem = (message: StringKey, params: SymbolIssue['params'] = { name: entity?.name ?? '' }) => [
    { field: 'entity' as const, message, params },
  ];
  if (!entity) return problem('symbol.invalid.entity', { code: sidc.entity, set: sidc.symbolSet });
  if (entity.noOwnSymbol) return problem('symbol.invalid.noOwnSymbol');
  if (isHeading(entity)) return problem('symbol.invalid.heading');
  if (wanted === 'point' && !isPlaceable(entity)) return problem('symbol.invalid.notPoint');
  if (wanted === 'graphic' && !isGraphic(entity)) return problem('graphic.invalid.notGraphic');
  return [];
}

/** Every problem of a single-point symbol; an empty list means it is valid as far as we check. */
export function validateSymbol(list: CodeList, config: SymbolConfig): SymbolIssue[] {
  return [...entityProblems(list, config.sidc, 'point'), ...attributeProblems(list, config)];
}

/** Every problem of a line or area: as for a symbol, and its control points. */
export function validateGraphic(list: CodeList, config: GraphicConfig): SymbolIssue[] {
  const { sidc, modifiers, points } = config;
  const wrongKind = entityProblems(list, sidc, 'graphic');
  const issues = [...wrongKind, ...attributeProblems(list, { sidc, modifiers })];
  const rule = wrongKind.length ? undefined : pointRule(sidc.entity);
  if (!rule) return issues;
  const params = { name: list.entity(sidc.symbolSet, sidc.entity)?.name ?? '' };
  if (graphicOf(sidc.entity)?.needsEchelon && sidc.amplifier === NONE.amplifier) {
    issues.push({ field: 'amplifier', message: 'graphic.invalid.needsEchelon', params });
  }
  if (!pointCountFits(rule, points.length)) {
    const { min, max } = rule;
    const limits = { ...params, min, count: points.length, ...(max === null ? {} : { max }) };
    const message: StringKey = rule.step
      ? 'graphic.invalid.pointPairs'
      : max === null
        ? 'graphic.invalid.tooFewPoints'
        : min === max
          ? 'graphic.invalid.exactPoints'
          : 'graphic.invalid.pointRange';
    issues.push({ field: 'points', message, params: limits });
  }
  return issues;
}

/** What is wrong with everything but the base symbol and its points. */
function attributeProblems(list: CodeList, config: SymbolConfig): SymbolIssue[] {
  const { sidc, modifiers, rotation } = config;
  const issues: SymbolIssue[] = [];
  const entity = list.entity(sidc.symbolSet, sidc.entity);
  const name = entity?.name ?? sidc.entity;

  for (const field of CODE_FIELDS) {
    const value = list.value(field, sidc[field]);
    if (!value) {
      issues.push({ field, message: 'symbol.invalid.value', params: { code: sidc[field] } });
    } else if (value.symbolSets && !value.symbolSets.includes(sidc.symbolSet)) {
      issues.push({ field, message: 'symbol.invalid.notForSet', params: { name: value.name } });
    } else if (!allowedValues(list, field, sidc.symbolSet, sidc.entity).includes(value)) {
      issues.push({ field, message: 'graphic.invalid.noEchelon', params: { name } });
    }
  }

  for (const sector of SECTORS) {
    const used = modifierOf(list, sidc, sector);
    if (used === undefined) continue;
    if (used === null) {
      issues.push({ field: sector, message: 'symbol.invalid.value', params: { code: sidc[sector] } });
      continue;
    }
    const ok = allowedModifiers(list, sector, sidc.symbolSet, sidc.entity).some(
      (c) => c.modifier === used.modifier,
    );
    if (!ok) {
      issues.push({
        field: sector,
        message: 'symbol.invalid.modifier',
        params: { name: used.modifier.name, symbol: name },
      });
    }
  }

  const fields = allowedTextFields(list, sidc);
  for (const [id, text] of Object.entries(modifiers)) {
    const field = fields.find((f) => f.id === id);
    if (!field) {
      issues.push({
        field: `text:${id}`,
        message: 'symbol.invalid.textField',
        params: { id, name: list.textField(id)?.name ?? id },
      });
      continue;
    }
    const problem = textProblem(field, text);
    if (problem) issues.push(problem);
  }

  if (rotation !== undefined && rotation !== 0) {
    const step = entity?.rotation?.stepDegrees;
    if (!entity?.rotation) {
      issues.push({ field: 'rotation', message: 'symbol.invalid.rotation', params: { name } });
    } else if (step && rotation % step !== 0) {
      issues.push({ field: 'rotation', message: 'symbol.invalid.rotationStep', params: { name, step } });
    }
  }
  return issues;
}

/**
 * The configuration without its name: a name belongs to one unit or line, so it does not go along when
 * another one is picked in a library (owner, 2026-12-21). T1 is a name only on lines and areas; on
 * points it is the purpose.
 */
export function withoutName(config: SymbolConfig, fields: readonly ('T' | 'T1')[]): SymbolConfig {
  const kept = Object.entries(config.modifiers).filter(([id]) => !fields.some((f) => f === id));
  return { ...config, modifiers: Object.fromEntries(kept) };
}

/**
 * The configuration moved to another base symbol: everything that is still valid there is kept, the
 * rest goes back to its neutral value. `dropped` lists what was lost, to tell the user.
 */
export function fitToEntity(
  list: CodeList,
  config: SymbolConfig,
  symbolSet: Sidc['symbolSet'],
  entity: string,
): { config: SymbolConfig; dropped: SymbolIssue[] } {
  let sidc: Sidc = { ...config.sidc, symbolSet, entity };
  // A symbol set's own modifier codes mean something else in another set: never carry the digits over.
  if (symbolSet !== config.sidc.symbolSet) {
    for (const sector of SECTORS) {
      const used = modifierOf(list, config.sidc, sector);
      if (used && !used.common) sidc = withModifier(sidc, sector, undefined);
    }
  }
  const lostOwn = SECTORS.flatMap((sector): SymbolIssue[] => {
    const used = modifierOf(list, config.sidc, sector);
    if (!used || used.common || symbolSet === config.sidc.symbolSet) return [];
    return [
      {
        field: sector,
        message: 'symbol.invalid.modifier',
        params: { name: used.modifier.name, symbol: list.entity(symbolSet, entity)?.name ?? entity },
      },
    ];
  });
  const { modifiers, rotation } = config;
  const settled = settle(list, { sidc, modifiers, rotation }, new Set());
  return { config: settled.config, dropped: [...lostOwn, ...settled.dropped] };
}

/**
 * A configuration after one change by the user: what is no longer allowed because of it is dropped and
 * reported. A problem that was already there stays, because a stored symbol is never repaired silently.
 */
export function changeConfig(
  list: CodeList,
  before: SymbolConfig,
  after: SymbolConfig,
): { config: SymbolConfig; dropped: SymbolIssue[] } {
  return settle(list, after, new Set(validateSymbol(list, before).map((i) => i.field)));
}

/** Puts every invalid field back to its neutral value, except the `kept` ones and the entity. */
function settle(
  list: CodeList,
  config: SymbolConfig,
  kept: ReadonlySet<SymbolIssue['field']>,
): { config: SymbolConfig; dropped: SymbolIssue[] } {
  let { sidc, rotation } = config;
  let modifiers: Record<string, string> = { ...config.modifiers };
  const dropped: SymbolIssue[] = [];
  // Two rounds are enough, but the loop is bounded anyway: dropping an echelon can drop field F.
  for (let round = 0; round < 3; round++) {
    const issues = validateSymbol(list, { sidc, modifiers, rotation }).filter(
      (i) => i.field !== 'entity' && !kept.has(i.field),
    );
    if (issues.length === 0) break;
    for (const issue of issues) {
      dropped.push(issue);
      if (issue.field === 'sector1' || issue.field === 'sector2') {
        sidc = withModifier(sidc, issue.field, undefined);
      } else if (issue.field === 'rotation') {
        rotation = undefined;
      } else if (issue.field.startsWith('text:')) {
        const lost = issue.field.slice(5);
        modifiers = Object.fromEntries(Object.entries(modifiers).filter(([id]) => id !== lost));
      } else {
        const field = issue.field as CodeField;
        sidc = { ...sidc, [field]: NONE[field] };
      }
    }
  }
  return {
    config: { sidc, modifiers, ...(rotation === undefined ? {} : { rotation }) },
    dropped,
  };
}

/**
 * The stored symbols, lines and areas of a project that the standard does not allow, by object id. They are kept as
 * they are and marked, never repaired or removed.
 */
export function invalidSymbols(list: CodeList, project: Project): Map<string, SymbolIssue[]> {
  const out = new Map<string, SymbolIssue[]>();
  for (const sketch of project.sketches) {
    for (const o of sketch.objects) {
      if (o.kind === 'drawing') continue;
      const issues = o.kind === 'symbol' ? validateSymbol(list, o) : validateGraphic(list, o);
      if (issues.length) out.set(o.id, issues);
    }
  }
  return out;
}

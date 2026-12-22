// Tactical graphics: the lines and areas of symbol set 25 (plan 5, stage 5.1). Which points a graphic has,
// in which order and what each one does, and which texts its template has and where. Read by hand from
// the draw rules and templates in Chapter 8: data/app6e-v1/graphics.json. The rendering library has
// point counts of its own, but they are never used: some differ from the standard.
// The rules and their sources: docs/phase5/graphics-rules.md.
import data from '../../data/app6e-v1/graphics.json';
import type { StringKey } from '../i18n/en';

/** What a point does, as a hint while placing: the last part of `graphic.point.*` in en.ts. */
export type PointRole = StringKey extends infer K
  ? K extends `graphic.point.${infer R}`
    ? R
    : never
  : never;

export interface PointRule {
  min: number;
  /** null = no limit. */
  max: number | null;
  /** Points come two by two (after the first ones). */
  step?: 2;
  first?: PointRole[];
  /** Every point between `first` and `last`. */
  more?: PointRole;
  last?: PointRole[];
  /** The first half of the points, then the second half. */
  halves?: [PointRole, PointRole];
  /** After the first ones, two by two. */
  pairs?: [PointRole, PointRole];
  /** At most this many points stand for a distance or an angle in the standard: we have no map scale. */
  added?: number;
  /** The shape between the points is free. */
  free?: true;
}

/** A text of the template: one entry per line, e.g. "NAI {T}". */
export interface GraphicLabel {
  at: string;
  text: string[];
}

interface Graphic {
  /** Printed page of the template. */
  page: number;
  rule: string;
  labels?: GraphicLabel[];
  /** The texts repeat on every segment. */
  segments?: true;
  /** The template has dashed lines in present status too. */
  dashed?: 'all' | 'part';
  /** An obstacle: printed in green, whatever the identity (8.1.4). */
  green?: true;
  /** The standard calls the echelon mandatory. */
  needsEchelon?: true;
}

interface GraphicsData {
  rules: Record<string, PointRule>;
  graphics: Record<string, Graphic>;
}
export const graphicsData = data as unknown as GraphicsData;

export const graphicOf = (entity: string): Graphic | undefined => graphicsData.graphics[entity];

export function pointRule(entity: string): PointRule | undefined {
  const graphic = graphicOf(entity);
  return graphic && graphicsData.rules[graphic.rule];
}

/** Whether a graphic can have this many points. */
export function pointCountFits(rule: PointRule, count: number): boolean {
  if (count < rule.min || (rule.max !== null && count > rule.max)) return false;
  return !rule.step || (count - rule.min) % rule.step === 0;
}

/**
 * What point `index` (from 0) does in a graphic of `count` points. While placing, `count` is how many
 * there will be at least, so that the end points get their own hint.
 */
export function pointRole(rule: PointRule, index: number, count: number): PointRole | undefined {
  if (index < 0 || index >= count) return undefined;
  if (rule.halves) return rule.halves[index < count / 2 ? 0 : 1];
  const first = rule.first ?? [];
  if (index < first.length) return first[index];
  if (rule.pairs) return rule.pairs[(index - first.length) % 2];
  const last = rule.last ?? [];
  const fromEnd = index - (count - last.length);
  return fromEnd >= 0 ? last[fromEnd] : rule.more;
}

/** Every `{...}` of a template, in its order, once. */
function slotsOf(entity: string): string[] {
  const texts = graphicOf(entity)?.labels?.flatMap((l) => l.text) ?? [];
  return [...new Set(texts.flatMap((t) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string)))];
}

/**
 * Not text fields: the echelon (B) and the modifiers are in the code, the enemy mark (N) follows the
 * identity, and a unit symbol (A) is placed by itself. A country code (AS, AS1) cannot be stored,
 * because the standard does not give the list: it is typed in the designation.
 */
const NOT_TYPED: ReadonlySet<string> = new Set(['A', 'B', 'N', 'AS', 'AS1', 'sector1', 'sector2']);

/** The ids of the text fields the user can fill in, in the order of the template. */
export const graphicFieldIds = (entity: string): string[] =>
  slotsOf(entity).filter((id) => !NOT_TYPED.has(id));

/** The assembly area: it can be written as a tactical assembly area (decision 53). */
export const canBeTactical = (entity: string): boolean => entity === '150200';

/** Areas whose text stands in the middle: it can stand at the top instead, clear of the symbols inside (owner, 2026-12-22). */
export const canTextTop = (entity: string): boolean => {
  const g = graphicOf(entity);
  return g?.rule === 'area' && !!g.labels?.some((l) => l.at === 'centre');
};

/**
 * Whether it can be drawn as a curve through its points: where the shape between them is free (decision 48).
 * An overhead wire (282003) runs straight from pylon to pylon.
 */
export const canBeSmooth = (entity: string): boolean => !!pointRule(entity)?.free && entity !== '282003';

/** The standard prints these arrows curved, so a new one starts smooth (decision 51). */
const STARTS_SMOOTH: ReadonlySet<string> = new Set([
  '151401',
  '151402',
  '151403',
  '151404',
  '151406',
  '152300',
  '342900',
]);
export const startsSmooth = (entity: string): boolean => STARTS_SMOOTH.has(entity);

/** Whether the template has a place for the echelon. */
export const takesEchelon = (entity: string): boolean => slotsOf(entity).includes('B');

/** Whether the template has a place for a modifier. */
export const takesModifier = (entity: string, sector: 'sector1' | 'sector2'): boolean =>
  slotsOf(entity).includes(sector);

/**
 * A field of a template that Table 1-5 does not list by itself, because it is a second or later value of
 * one that it does: X1 (the other altitude), AM1 (the next range), AN1 (the other side of a sector).
 */
export function numberedField(id: string): { base: string; n: number } | undefined {
  const m = /^(X|AM|AN)([1-9])$/.exec(id);
  return m ? { base: m[1] as string, n: Number(m[2]) + 1 } : undefined;
}

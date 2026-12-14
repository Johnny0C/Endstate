// Paper sizes (CLAUDE.md decision 10, data model §3.1). The page size in mm is always derived from
// the stored Paper value, never stored twice.
import type { StringKey } from '../i18n/en';

export const ISO_SIZES = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6'] as const;
export type IsoSize = (typeof ISO_SIZES)[number];
export type Orientation = 'portrait' | 'landscape';

/** Portrait width x height in mm (ISO 216). */
export const ISO_MM: Record<IsoSize, { w: number; h: number }> = {
  A0: { w: 841, h: 1189 },
  A1: { w: 594, h: 841 },
  A2: { w: 420, h: 594 },
  A3: { w: 297, h: 420 },
  A4: { w: 210, h: 297 },
  A5: { w: 148, h: 210 },
  A6: { w: 105, h: 148 },
};

/** The order sizes are offered in the new-project dialog: A4 and A3 first (decision 10). */
export const ISO_SIZES_DIALOG_ORDER: readonly IsoSize[] = ['A4', 'A3', 'A0', 'A1', 'A2', 'A5', 'A6'];

/** Custom size limits per side. 5080 mm is the PDF page limit; jsPDF silently cuts larger pages. */
export const CUSTOM_MIN_MM = 10;
export const CUSTOM_MAX_MM = 5080;

/** The smallest supported paper; templates must fit it in either orientation (template rule 7). */
export const SMALLEST_SIDE_MM = ISO_MM.A6.w;

export type Paper =
  | { kind: 'iso'; size: IsoSize; orientation: Orientation }
  | { kind: 'custom'; widthMm: number; heightMm: number };

export function pageSizeMm(paper: Paper): { w: number; h: number } {
  if (paper.kind === 'custom') return { w: paper.widthMm, h: paper.heightMm };
  const { w, h } = ISO_MM[paper.size];
  return paper.orientation === 'portrait' ? { w, h } : { w: h, h: w };
}

export type SideCheck = { ok: true; value: number } | { ok: false; error: StringKey };

/**
 * Checks one custom side as typed by the user. Accepts a number or text ("297", "297.5", "297,5").
 * Refuses, with a message key, anything empty, not a number, or outside 10..5080 mm.
 */
export function checkCustomSide(input: string | number): SideCheck {
  const text = typeof input === 'number' ? String(input) : input.trim().replace(',', '.');
  if (text === '') return { ok: false, error: 'paper.custom.empty' };
  if (!/^\d+(\.\d+)?$/.test(text)) return { ok: false, error: 'paper.custom.notNumber' };
  const value = Number(text);
  if (value < CUSTOM_MIN_MM || value > CUSTOM_MAX_MM) return { ok: false, error: 'paper.custom.range' };
  return { ok: true, value };
}

export function isCustomSideValid(mm: number): boolean {
  return Number.isFinite(mm) && mm >= CUSTOM_MIN_MM && mm <= CUSTOM_MAX_MM;
}

/** Short description for lists, e.g. "A4 landscape" or "500 × 300 mm". Not translated: sizes are names. */
export function describePaper(paper: Paper, orientationLabel: (o: Orientation) => string): string {
  if (paper.kind === 'custom') return `${paper.widthMm} × ${paper.heightMm} mm`;
  return `${paper.size} ${orientationLabel(paper.orientation)}`;
}

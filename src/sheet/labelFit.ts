// Fits a vertical block label into its left strip (decision 22): the text wraps onto several
// lines; if it does not fit at the normal size it drops to the minimum; if it still does not fit it
// is clipped and flagged. Pure apart from the default measure, so it is unit-tested with a fake one.

/** Label sizes in mm on A4, largest first: 8.5 pt (the sheet's normal label), then 7 pt (the minimum). */
export const NORMAL_LABEL_MM = 3;
/** 7 pt, the smallest a label may be set (decision 22). */
export const MINIMUM_LABEL_MM = (7 * 25.4) / 72;
export const LABEL_SIZES_MM = [NORMAL_LABEL_MM, MINIMUM_LABEL_MM] as const;
/** Line spacing used for the fit; the CSS uses the same value so the lines are what was measured. */
export const LABEL_LINE_HEIGHT = 1.15;

/** Width in mm of `text` set in the label's bold face at `sizeMm`. */
export type Measure = (text: string, sizeMm: number) => number;

export interface LabelFit {
  sizeMm: number;
  lines: string[];
  /** True if the text does not fit even at the minimum size: it is clipped on paper. */
  overflow: boolean;
}

/** Splits text into lines no wider than `maxMm`, or undefined if a single word is too wide. */
function wrap(text: string, maxMm: number, sizeMm: number, measure: Measure): string[] | undefined {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate, sizeMm) <= maxMm) {
      current = candidate;
      continue;
    }
    if (!current) return undefined; // one word wider than the line
    lines.push(current);
    current = word;
    if (measure(word, sizeMm) > maxMm) return undefined;
  }
  lines.push(current);
  return lines;
}

/**
 * Fits `text` into a strip `stripMm` wide and `lengthMm` long (the block's height, minus padding).
 * The first size whose wrapped lines fit the strip is used. The sizes are multiplied by `scale`,
 * the sheet's text scale (textScale.ts).
 */
export function fitVerticalLabel(
  text: string,
  lengthMm: number,
  stripMm: number,
  measure: Measure = canvasMeasure,
  scale = 1,
): LabelFit {
  for (const base of LABEL_SIZES_MM) {
    const sizeMm = base * scale;
    const lines = wrap(text, lengthMm, sizeMm, measure);
    if (lines && lines.length * sizeMm * LABEL_LINE_HEIGHT <= stripMm) {
      return { sizeMm, lines, overflow: false };
    }
  }
  const minimum = MINIMUM_LABEL_MM * scale;
  return { sizeMm: minimum, lines: wrap(text, lengthMm, minimum, measure) ?? [text], overflow: true };
}

let context: CanvasRenderingContext2D | null | undefined;

/**
 * Measures with the sheet's own font (Roboto, bold), on a canvas. Measured at 100 px and scaled, so
 * the result does not depend on the screen zoom. Without a canvas (tests, server) it estimates.
 */
export const canvasMeasure: Measure = (text, sizeMm) => {
  if (context === undefined) {
    context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (!context) return text.length * 0.6 * sizeMm;
  context.font = '700 100px Roboto, sans-serif';
  return (context.measureText(text).width / 100) * sizeMm;
};

// Text on the planning sheet grows with the paper (owner, 2026-12-19): every text size, and the
// room around text, is multiplied by the page's short side over A4's (210 mm). A3 gives 1.41, A2 2,
// A1 2.83, A0 4. Smaller pages keep the A4 sizes, so 7 pt stays the smallest text anywhere.
// Lines, the layout, dividers and the sketches in frames do not scale. Pure.

/** The short side of A4, where the sheet's text has its base sizes. */
export const A4_SHORT_MM = 210;

/** The factor for the sheet's text on a page of this size; never below 1. */
export function textScale(page: { w: number; h: number }): number {
  const short = Math.min(page.w, page.h);
  return Number.isFinite(short) && short > A4_SHORT_MM ? short / A4_SHORT_MM : 1;
}

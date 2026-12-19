// "Fit to the project's paper" for a sketch (decision 69, stage 8.5): the sketch is enlarged or
// reduced to fill the project's paper inside its margins, centred, in the orientation that gives it
// the larger scale, and the scale is printed small in a corner. Pure.

/** The room kept free around a fitted sketch, for the marking and the scale (as the sheet's margins). */
export const FIT_MARGIN_MM = 8;

export interface Fitted {
  /** The page: the project's paper, turned when that fits the sketch better. */
  page: { w: number; h: number };
  /** Where the sketch is drawn on the page, in mm. */
  box: { x: number; y: number; w: number; h: number };
  /** Printed mm per mm of the sketch (above 1 enlarged, below 1 reduced). */
  scale: number;
}

export function fitToPaper(
  sketch: { w: number; h: number },
  paper: { w: number; h: number },
  margin = FIT_MARGIN_MM,
): Fitted {
  const scaleOn = (p: { w: number; h: number }) =>
    Math.min((p.w - 2 * margin) / sketch.w, (p.h - 2 * margin) / sketch.h);
  const turned = { w: paper.h, h: paper.w };
  const page = scaleOn(turned) > scaleOn(paper) ? turned : paper;
  const scale = Math.max(0, scaleOn(page));
  const w = sketch.w * scale;
  const h = sketch.h * scale;
  return { page, box: { x: (page.w - w) / 2, y: (page.h - h) / 2, w, h }, scale };
}

/**
 * The scale as printed on the paper, in Dutch like the sheet: "Schaal 1:0,45" for a sketch printed
 * 2.2 times larger, "Schaal 1:2,5" for one printed at 40 %. Two decimals at most.
 */
export function scaleText(scale: number): string {
  const ratio = 1 / scale;
  const shown = ratio >= 100 ? Math.round(ratio).toString() : String(Math.round(ratio * 100) / 100);
  return `Schaal 1:${shown.replace('.', ',')}`;
}

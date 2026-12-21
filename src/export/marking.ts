// The classification marking (decision 67, stage 8.4): one line in black bold capitals, top and
// bottom centre of the page, on screen and on every exported page. Pure: the items are drawn by
// SheetPicture.tsx (exports) and SheetView's MarkingOverlay (screen) alike.
import { PT_TO_MM, type TextMeasure } from '../canvas/render';
import type { Classification } from '../model/schema';
import { baseline, type FontBox } from '../sheet/textFit';
import { ellipsize, PAPER, type PictureItem } from './pictureLayout';

/** The marking's size on A4, before the text scale (decision 65). */
export const MARKING_PT = 9;
/** Never smaller (the sheet's own minimum, decision 22). */
export const MARKING_MIN_PT = 7;
const LINE_HEIGHT = 1.2;
/** Room between the text and the edge of its margin or white box. */
const PAD_MM = 1;

/** "NATO RESTRICTED REL TO NLD", or undefined when there is no marking. */
export function markingText(c: Classification | undefined): string | undefined {
  if (!c) return undefined;
  const caveat = c.caveat?.trim().toUpperCase();
  return caveat ? `${c.level} ${caveat}` : c.level;
}

/** The value to store from the form's fields: no level means no marking; an empty caveat is left out. */
export function classificationOf(level: string, caveat: string): Classification | undefined {
  if (!level) return undefined;
  const text = caveat.trim();
  return { level: level as Classification['level'], ...(text ? { caveat: text } : {}) };
}

export interface MarkingPlace {
  /** The page size in mm. */
  page: { w: number; h: number };
  /** The text scale of the page (decision 65). */
  scale: number;
  /**
   * The empty margins above and below the content, in mm (the planning sheet's). The marking stands in
   * them when it fits there at 7 pt or more; otherwise, and on a blank canvas or a sketch page, it
   * stands on the content, on a white box.
   */
  margins?: { top: number; bottom: number } | undefined;
  /** Something may lie under the margins (the whole-page sketch): then a white box there too. */
  covered?: boolean;
}

/** The items that draw `text` top and bottom centre, in mm on the page. */
export function markingItems(
  text: string,
  { page, scale, margins, covered = false }: MarkingPlace,
  measure: TextMeasure,
  fontBox: FontBox,
): PictureItem[] {
  const ptMm = (pt: number) => pt * PT_TO_MM;
  const min = ptMm(MARKING_MIN_PT);
  let size = ptMm(MARKING_PT) * scale;
  const fitsIn = (m: number) => (m - 2 * PAD_MM) / LINE_HEIGHT;
  const inMargin = margins !== undefined && Math.min(fitsIn(margins.top), fitsIn(margins.bottom)) >= min;
  if (inMargin) size = Math.min(size, fitsIn(margins.top), fitsIn(margins.bottom));
  const width = (sizeMm: number) => (s: string) =>
    measure(s, { family: 'Roboto', sizePt: sizeMm / PT_TO_MM, bold: true, italic: false });
  // Narrow pages: smaller first, then cut off with "…".
  const room = page.w - 2 * (PAD_MM + 2);
  const wide = width(size)(text);
  if (wide > room) size = Math.max(min, (size * room) / wide);
  const shown = ellipsize(text, room, width(size));
  const tw = width(size)(shown);
  const lineBox = size * LINE_HEIGHT;
  const base = baseline(size, LINE_HEIGHT, fontBox('Roboto', true));

  const items: PictureItem[] = [];
  const at = (top: number, boxed: boolean) => {
    if (boxed) {
      items.push({
        kind: 'rect',
        x: page.w / 2 - tw / 2 - PAD_MM,
        y: top - PAD_MM,
        w: tw + 2 * PAD_MM,
        h: lineBox + 2 * PAD_MM,
        fill: PAPER.bg,
      });
    }
    items.push({
      kind: 'text',
      x: page.w / 2,
      y: top + base,
      sizeMm: size,
      runs: [{ text: shown, bold: true }],
      color: PAPER.ink,
      anchor: 'middle',
    });
  };
  if (inMargin) {
    at((margins.top - lineBox) / 2, covered);
    at(page.h - margins.bottom + (margins.bottom - lineBox) / 2, covered);
  } else {
    at(PAD_MM, true);
    at(page.h - PAD_MM - lineBox, true);
  }
  return items;
}

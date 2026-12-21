// Where the text of the sheet's blocks and fields stands, how it wraps, and whether it fits (Phase 9,
// stage 9.5). Used by the exports (pictureLayout.ts) and by the mark on screen, so both agree on what
// is cut off. Pure: text widths and font boxes are passed in.
import { PT_TO_MM, wrapWords, type TextMeasure } from '../canvas/render';
import type { Project } from '../model/schema';
import { LABEL_STRIP_MM, layoutSheet, type Rect } from './layout';
import { textScale } from './textScale';

/** The sheet's text sizes in mm on A4 (times the text scale): about 10 pt text and 8.5 pt bold labels. */
export const TEXT_MM = 3.5;
export const LABEL_MM = 3;
export const SHEET_LINE_HEIGHT = 1.25;
/** Block borders, phase lines and the task table's rules (not scaled with the text). */
export const LINE_MM = 0.35;
/** Less than this below the edge is not worth a mark: nothing readable is lost. */
const TOLERANCE_MM = 0.05;

/** A font's ascent and descent, in em: where the baseline sits in a CSS line box. */
export type FontBox = (family: string, bold: boolean) => { ascent: number; descent: number };

/** Where the baseline of a line of text lies below the top of its line box (CSS line-height). */
export function baseline(
  sizeMm: number,
  lineHeight: number,
  box: { ascent: number; descent: number },
): number {
  return (lineHeight * sizeMm - (box.ascent + box.descent) * sizeMm) / 2 + box.ascent * sizeMm;
}

/**
 * Wraps text as a textarea does (white-space: pre-wrap, overflow-wrap: break-word): typed line breaks
 * start new lines, lines break between words, and a word wider than the line is broken anywhere.
 */
export function wrapTextArea(text: string, maxMm: number, width: (s: string) => number): string[] {
  const broken = (word: string): string[] => {
    if (width(word) <= maxMm) return [word];
    const parts: string[] = [];
    let current = '';
    for (const char of word) {
      if (current && width(current + char) > maxMm) {
        parts.push(current);
        current = char;
      } else current += char;
    }
    parts.push(current);
    return parts;
  };
  return text.split('\n').flatMap((paragraph) => {
    const words = paragraph.split(' ').flatMap((w) => (w ? broken(w) : [w]));
    return wrapWords(words.join(' '), maxMm, width);
  });
}

/** The text of one block, or of one field of a block. */
export interface BlockText {
  blockId: string;
  /** For a field: its id. */
  fieldId?: string;
  labelKey: string | undefined;
  /** The text's box on the page: what falls outside it is cut off. */
  box: Rect;
  /** Where the first line starts in the box. */
  x: number;
  top: number;
  sizeMm: number;
  lines: string[];
  /** Part of the text is cut off. */
  overflow: boolean;
}

/** The texts of all blocks and fields of the sheet, as they are laid out on the page. */
export function layoutBlockTexts(
  sheet: Pick<Project['sheet'], 'template' | 'splitSizes' | 'labels' | 'blocks'>,
  page: { w: number; h: number },
  measure: TextMeasure,
  fontBox: FontBox,
): BlockText[] {
  const k = textScale(page);
  const width = (sizeMm: number, bold: boolean) => (s: string) =>
    measure(s, { family: 'Roboto', sizePt: sizeMm / PT_TO_MM, bold, italic: false });
  const [sizeMm, labelMm] = [TEXT_MM * k, LABEL_MM * k];
  const texts: BlockText[] = [];

  /** A textarea's text: 1 mm (×k) above it, unless `padTop` says otherwise, and 1.5 mm at the sides. */
  const add = (ids: Pick<BlockText, 'blockId' | 'fieldId' | 'labelKey'>, text: string, box: Rect, padTop: number) => {
    const lines = wrapTextArea(text, box.w - 3 * k, width(sizeMm, false));
    const last = lines.findLastIndex((l) => l.trim() !== '');
    const font = fontBox('Roboto', false);
    const bottom =
      padTop +
      last * sizeMm * SHEET_LINE_HEIGHT +
      baseline(sizeMm, SHEET_LINE_HEIGHT, font) +
      font.descent * sizeMm;
    texts.push({
      ...ids,
      box,
      x: box.x + 1.5 * k,
      top: box.y + padTop,
      sizeMm,
      lines,
      overflow: last >= 0 && (box.w <= 0 || bottom > box.h + TOLERANCE_MM),
    });
  };

  for (const { block, rect } of layoutSheet(sheet.template, sheet.splitSizes, page).blocks) {
    const content = sheet.blocks[block.id];
    // The block's content is clipped to the inside of its borders.
    const inside = { x: rect.x, y: rect.y, w: rect.w - LINE_MM, h: rect.h - LINE_MM };
    const labelHeight = k + labelMm * SHEET_LINE_HEIGHT;

    if (block.kind === 'fields' && content?.kind === 'fields') {
      const fields = block.fields ?? [];
      const h = inside.h / Math.max(1, fields.length);
      fields.forEach((f, i) => {
        const y = inside.y + i * h;
        const ids = { blockId: block.id, fieldId: f.id, labelKey: f.labelKey };
        const text = content.fields[f.id] ?? '';
        if (block.labelPosition === 'top') {
          add(ids, text, { x: inside.x, y: y + labelHeight, w: inside.w, h: h - labelHeight }, 0.5 * k);
        } else {
          // Beside its label: as wide as the label (nowrap), at least 16 mm (×k).
          const labelW = Math.max(16 * k, 1.5 * k + width(labelMm, true)(sheet.labels[f.labelKey] ?? ''));
          add(ids, text, { x: inside.x + labelW, y, w: inside.w - labelW, h }, k);
        }
      });
    }
    if (block.kind === 'text' && content?.kind === 'text') {
      const strip = block.labelPosition === 'left-vertical';
      const left = strip ? Math.min(LABEL_STRIP_MM * k, inside.w) : 0;
      const above = strip ? 0 : labelHeight;
      add(
        { blockId: block.id, labelKey: block.labelKey },
        content.text,
        { x: inside.x + left, y: inside.y + above, w: inside.w - left, h: inside.h - above },
        k,
      );
    }
  }
  return texts;
}

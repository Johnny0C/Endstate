// The planning sheet (or a blank canvas page) as a list of things to draw, in mm on the page (Phase 8,
// stage 8.1). Pure: the same layout functions as the sheet on screen (SheetView.tsx and its CSS), so
// the picture matches what is on screen. Drawn as SVG by SheetPicture.tsx.
// Left out, as on every export (plan 8, choice 3): selection, handles, dividers, the dim layer, the
// "clipped" marks, the overflow marks of labels, the task table and phase columns, and the frames'
// outlines and names (owner, 2026-12-19): a frame prints as its sketch on white paper.
import type { TextMeasure } from '../canvas/render';
import { PT_TO_MM, wrapWords } from '../canvas/render';
import { pageSizeMm } from '../model/paper';
import type { Project } from '../model/schema';
import type { BlockNode } from '../model/template';
import { fitVerticalLabel } from '../sheet/labelFit';
import { contentRect, LABEL_STRIP_MM, layoutSheet, type Rect } from '../sheet/layout';
import {
  COLUMN_LINE_HEIGHT,
  COLUMN_PAD_X_MM,
  COLUMN_PAD_Y_MM,
  layoutPhaseColumns,
  lineGeometry,
} from '../sheet/lineLayout';
import {
  CELL_PAD_X_MM,
  CELL_PAD_Y_MM,
  layoutTaskTable,
  TABLE_LINE_HEIGHT,
  TASK_COLUMNS,
  tableRect,
  type TableRow,
} from '../sheet/taskLayout';
import { textScale } from '../sheet/textScale';
import { markingItems, markingText } from './marking';
import { FIT_MARGIN_MM, fitToPaper, scaleText } from './fit';

/** The sheet's colours (src/shell/tokens.css, --paper-*). */
export const PAPER = {
  bg: '#ffffff',
  ink: '#000000',
  /** Blocks over a whole-page sketch (variant A). */
  overlay: { color: '#ffffff', opacity: 0.82 },
  phase: '#1a3a8a',
} as const;

/** The sheet's sizes, as in SheetView.tsx and workspace.css, in mm on A4 (times the text scale). */
const TEXT_MM = 3.5;
const LABEL_MM = 3;
const SHEET_LINE_HEIGHT = 1.25;
const LABEL_LINE_HEIGHT = 1.15;
/** Block borders, phase lines and the task table's rules (not scaled with the text). */
export const LINE_MM = 0.35;
const RULE_MM = 0.18;

/** A font's ascent and descent, in em: where the baseline sits in a CSS line box. */
export type FontBox = (family: string, bold: boolean) => { ascent: number; descent: number };

export interface TextRun {
  text: string;
  bold: boolean;
}

export type PictureItem =
  | {
      kind: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      fill: string;
      opacity?: number;
      clip?: string;
    }
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      widthMm: number;
      dash: 'dotted';
      clip?: string;
    }
  | {
      kind: 'text';
      /** The baseline's start (or middle, with anchor "middle"). */
      x: number;
      y: number;
      sizeMm: number;
      runs: TextRun[];
      color: string;
      anchor?: 'middle' | 'end';
      /** Turned around x, y (degrees); -90 reads upwards. */
      rotate?: number;
      clip?: string;
    }
  | { kind: 'sketch'; sketchId: string; x: number; y: number; w: number; h: number; clip?: string };

export interface Clip extends Rect {
  id: string;
}

export interface SheetPictureLayout {
  w: number;
  h: number;
  clips: Clip[];
  items: PictureItem[];
  /** Tasks left out because the table has no room for them (as on screen). */
  missingTasks: number;
}

/** Where the baseline of a line of text lies below the top of its line box (CSS line-height). */
export function baseline(
  sizeMm: number,
  lineHeight: number,
  box: { ascent: number; descent: number },
): number {
  return (lineHeight * sizeMm - (box.ascent + box.descent) * sizeMm) / 2 + box.ascent * sizeMm;
}

/** Text cut to fit `maxMm`, with "…" (CSS text-overflow: ellipsis). */
export function ellipsize(text: string, maxMm: number, width: (s: string) => number): string {
  if (width(text) <= maxMm) return text;
  let cut = text;
  while (cut && width(`${cut}…`) > maxMm) cut = cut.slice(0, -1);
  return cut ? `${cut}…` : '';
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

/** Lays out the sheet of `project`, with the text widths of `measure` and the font boxes of `fontBox`. */
export function layoutSheetPicture(
  project: Project,
  measure: TextMeasure,
  fontBox: FontBox,
): SheetPictureLayout {
  const page = pageSizeMm(project.paper);
  const k = textScale(page);
  const layout = layoutSheet(project.sheet.template, project.sheet.splitSizes, page);
  const { labels, pageSketch } = project.sheet;
  const overSketch = pageSketch !== undefined;
  const clips: Clip[] = [];
  const items: PictureItem[] = [];
  let missingTasks = 0;
  const clip = (id: string, r: Rect) => {
    clips.push({ id, x: r.x, y: r.y, w: Math.max(0, r.w), h: Math.max(0, r.h) });
    return id;
  };
  const roboto = (sizeMm: number, bold: boolean) => (s: string) =>
    measure(s, { family: 'Roboto', sizePt: sizeMm / PT_TO_MM, bold, italic: false });
  const base = (sizeMm: number, lineHeight: number, bold: boolean) =>
    baseline(sizeMm, lineHeight, fontBox('Roboto', bold));
  /** Lines of text, one below the other, from the top of the first line box. */
  const lines = (
    texts: readonly string[],
    x: number,
    top: number,
    sizeMm: number,
    lineHeight: number,
    bold: boolean,
    clipId: string,
  ) =>
    texts.forEach((text, i) => {
      if (text === '') return;
      items.push({
        kind: 'text',
        x,
        y: top + i * sizeMm * lineHeight + base(sizeMm, lineHeight, bold),
        sizeMm,
        runs: [{ text, bold }],
        color: PAPER.ink,
        clip: clipId,
      });
    });

  // The whole-page sketch lies under everything (variant A).
  if (pageSketch && project.sketches.some((s) => s.id === pageSketch.sketchId)) {
    items.push({ kind: 'sketch', sketchId: pageSketch.sketchId, x: 0, y: 0, ...page });
  }

  // The outer border of the space inside the margins: its top and left edge.
  if (layout.blocks.length > 0) {
    const r = layout.inner;
    items.push({ kind: 'rect', x: r.x, y: r.y, w: r.w, h: LINE_MM, fill: PAPER.ink });
    items.push({ kind: 'rect', x: r.x, y: r.y, w: LINE_MM, h: r.h, fill: PAPER.ink });
  }

  /** The frames of a sketch area (or of the blank canvas page), at 1:1, clipped to the area. */
  const frames = (area: Rect, clipId: string) => {
    for (const f of project.sheet.frames) {
      if (!project.sketches.some((s) => s.id === f.sketchId)) continue;
      const [x, y] = [area.x + f.x, area.y + f.y];
      // White paper under the sketch, which covers the whole-page sketch, as on screen. No outline.
      items.push({ kind: 'rect', x, y, w: f.w, h: f.h, fill: PAPER.bg, clip: clipId });
      items.push({ kind: 'sketch', sketchId: f.sketchId, x, y, w: f.w, h: f.h, clip: clipId });
    }
  };

  if (project.mode === 'blankCanvas') {
    frames({ x: 0, y: 0, ...page }, clip('page', { x: 0, y: 0, ...page }));
  }

  layout.blocks.forEach(({ block, rect }, index) => {
    const id = `b${index}`;
    if (overSketch) {
      items.push({ kind: 'rect', ...rect, fill: PAPER.overlay.color, opacity: PAPER.overlay.opacity });
    }
    items.push({
      kind: 'rect',
      x: rect.x + rect.w - LINE_MM,
      y: rect.y,
      w: LINE_MM,
      h: rect.h,
      fill: PAPER.ink,
    });
    items.push({
      kind: 'rect',
      x: rect.x,
      y: rect.y + rect.h - LINE_MM,
      w: rect.w,
      h: LINE_MM,
      fill: PAPER.ink,
    });
    // The block's content is clipped to the inside of its borders.
    const inside = { x: rect.x, y: rect.y, w: rect.w - LINE_MM, h: rect.h - LINE_MM };
    const blockClip = clip(id, inside);
    blockBody(block, rect, inside, id, blockClip);
  });

  function topLabel(text: string, inside: Rect, top: number, padRight: number, clipId: string): number {
    const sizeMm = LABEL_MM * k;
    const room = inside.w - 1.5 * k - padRight;
    lines(
      [ellipsize(text, room, roboto(sizeMm, true))],
      inside.x + 1.5 * k,
      top + k,
      sizeMm,
      SHEET_LINE_HEIGHT,
      true,
      clipId,
    );
    return top + k + sizeMm * SHEET_LINE_HEIGHT;
  }

  /** A textarea's text: padding 1 mm (×k) above and below, 1.5 mm at the sides. */
  function textArea(text: string, box: Rect, padTop: number, id: string) {
    const sizeMm = TEXT_MM * k;
    const areaClip = clip(id, box);
    const wrapped = wrapTextArea(text, box.w - 3 * k, roboto(sizeMm, false));
    lines(wrapped, box.x + 1.5 * k, box.y + padTop, sizeMm, SHEET_LINE_HEIGHT, false, areaClip);
  }

  function blockBody(block: BlockNode, rect: Rect, inside: Rect, id: string, blockClip: string) {
    const label = block.labelKey !== undefined ? (labels[block.labelKey] ?? '') : '';
    const content = project.sheet.blocks[block.id];

    if (block.kind === 'fields' && content?.kind === 'fields') {
      const fields = block.fields ?? [];
      const fh = inside.h / Math.max(1, fields.length);
      fields.forEach((f, i) => {
        const top = inside.y + i * fh;
        const fieldLabel = labels[f.labelKey] ?? '';
        const text = content.fields[f.id] ?? '';
        if (block.labelPosition === 'top') {
          const below = topLabel(fieldLabel, inside, top, 1.5 * k, blockClip);
          textArea(text, { x: inside.x, y: below, w: inside.w, h: top + fh - below }, 0.5 * k, `${id}f${i}`);
        } else {
          // Beside its text: as wide as the label (nowrap), at least 16 mm (×k).
          const sizeMm = LABEL_MM * k;
          const labelW = Math.max(16 * k, 1.5 * k + roboto(sizeMm, true)(fieldLabel));
          lines([fieldLabel], inside.x + 1.5 * k, top + k, sizeMm, SHEET_LINE_HEIGHT, true, blockClip);
          textArea(text, { x: inside.x + labelW, y: top, w: inside.w - labelW, h: fh }, k, `${id}f${i}`);
        }
      });
      return;
    }

    const strip = block.labelPosition === 'left-vertical';
    let top = inside.y;
    if (strip) verticalLabel(label, inside, id);
    else top = topLabel(label, inside, inside.y, block.labelPosition === 'top' ? 1.5 * k : 0, blockClip);

    if (block.kind === 'text' && content?.kind === 'text') {
      const left = strip ? Math.min(LABEL_STRIP_MM * k, inside.w) : 0;
      textArea(
        content.text,
        { x: inside.x + left, y: top, w: inside.w - left, h: inside.y + inside.h - top },
        k,
        `${id}t`,
      );
    }
    if (block.kind === 'tasks') taskTable(block, rect, id);
    if (block.kind === 'sketchArea') {
      const area = contentRect(block, rect, k);
      const areaClip = clip(`${id}a`, {
        x: area.x,
        y: area.y,
        w: Math.min(area.w, inside.x + inside.w - area.x),
        h: Math.min(area.h, inside.h),
      });
      frames(area, areaClip);
    }
  }

  /** A label in the left strip, read upwards, wrapped to fit (decision 22). */
  function verticalLabel(text: string, inside: Rect, id: string) {
    const stripMm = LABEL_STRIP_MM * k;
    const fit = fitVerticalLabel(
      text,
      inside.h + LINE_MM - 2 * k,
      stripMm,
      (s, sizeMm) => roboto(sizeMm, true)(s),
      k,
    );
    const lh = fit.sizeMm * LABEL_LINE_HEIGHT;
    const stripClip = clip(`${id}s`, { x: inside.x, y: inside.y, w: stripMm, h: inside.h });
    const cy = inside.y + inside.h / 2;
    fit.lines.forEach((line, i) => {
      if (!line) return;
      const x = inside.x + i * lh + base(fit.sizeMm, LABEL_LINE_HEIGHT, true);
      items.push({
        kind: 'text',
        x,
        y: cy,
        sizeMm: fit.sizeMm,
        runs: [{ text: line, bold: true }],
        color: PAPER.ink,
        anchor: 'middle',
        rotate: -90,
        clip: stripClip,
      });
    });
    // The strip's right edge.
    items.push({
      kind: 'rect',
      x: inside.x + stripMm - LINE_MM,
      y: inside.y,
      w: LINE_MM,
      h: inside.h,
      fill: PAPER.ink,
    });
  }

  /** The table of tasks (decision 58), as TaskTable.tsx draws it. Rows that do not fit are left out. */
  function taskTable(block: BlockNode, rect: Rect, id: string) {
    const area = tableRect(block, rect, k);
    const table = layoutTaskTable(
      project.tasks,
      project.phases,
      labels,
      { w: area.w, h: area.h },
      measure,
      k,
    );
    missingTasks += table.missing;
    const tableClip = clip(`${id}tt`, area);
    let y = area.y;
    const row = (r: TableRow, bold: boolean) => {
      let x = area.x;
      TASK_COLUMNS.forEach((c, i) => {
        const w = table.widthsMm[c];
        lines(
          r.cells[c],
          x + CELL_PAD_X_MM * k,
          y + CELL_PAD_Y_MM * k,
          table.sizeMm,
          TABLE_LINE_HEIGHT,
          bold,
          tableClip,
        );
        items.push({
          kind: 'rect',
          x,
          y: y + r.heightMm - RULE_MM,
          w,
          h: RULE_MM,
          fill: PAPER.ink,
          clip: tableClip,
        });
        if (i < TASK_COLUMNS.length - 1) {
          items.push({
            kind: 'rect',
            x: x + w - RULE_MM,
            y,
            w: RULE_MM,
            h: r.heightMm,
            fill: PAPER.ink,
            clip: tableClip,
          });
        }
        x += w;
      });
      y += r.heightMm;
    };
    row(table.header, true);
    for (const r of table.rows) row(r, false);
  }

  // The phase lines and the Tijdlijn's columns (decision 60), above the blocks.
  const g = lineGeometry(project.sheet.template, project.sheet.splitSizes, page);
  if (g && project.phases.length > 0) {
    layoutPhaseColumns(project.phases, g, measure).forEach((c, i) => {
      const box = {
        x: c.x + COLUMN_PAD_X_MM * g.scale,
        y: g.timeline.y + COLUMN_PAD_Y_MM * g.scale,
        w: Math.max(0, c.lineX - c.x - 2 * COLUMN_PAD_X_MM * g.scale),
        h: Math.max(0, g.timeline.h - 2 * COLUMN_PAD_Y_MM * g.scale),
      };
      const columnClip = clip(`p${i}`, box);
      c.lines.forEach((runs, n) => {
        items.push({
          kind: 'text',
          x: box.x,
          y:
            box.y +
            n * c.sizeMm * COLUMN_LINE_HEIGHT +
            base(c.sizeMm, COLUMN_LINE_HEIGHT, runs[0]?.bold ?? false),
          sizeMm: c.sizeMm,
          runs,
          color: PAPER.phase,
          clip: columnClip,
        });
      });
      items.push({
        kind: 'line',
        x1: c.lineX,
        y1: g.timeline.y,
        x2: c.lineX,
        y2: g.bottom,
        color: PAPER.phase,
        widthMm: LINE_MM,
        dash: 'dotted',
      });
    });
  }

  // What is clipped to an empty box is not drawn at all: an empty clip hides everything in SVG, but
  // svg2pdf.js skips an empty clip shape and would draw the content unclipped (a phase column too
  // narrow for its text, stage 8.2).
  const empty = new Set(clips.filter((c) => !(c.w > 0 && c.h > 0)).map((c) => c.id));
  const marking = markingText(project.classification);
  return {
    ...page,
    clips: clips.filter((c) => !empty.has(c.id)),
    items: [
      ...items.filter((i) => i.clip === undefined || !empty.has(i.clip)),
      // On top of everything (decision 67): in the sheet's margins, or on a white box on a blank canvas.
      ...(marking ? markingItems(marking, sheetMarkingPlace(project), measure, fontBox) : []),
    ],
    missingTasks,
  };
}

/** Where the marking stands on the sheet or blank canvas page (stage 8.4): shared by screen and export. */
export function sheetMarkingPlace(project: {
  paper: Project['paper'];
  mode: Project['mode'];
  sheet: Pick<Project['sheet'], 'template' | 'pageSketch'>;
}) {
  const page = pageSizeMm(project.paper);
  const blocks = project.mode === 'planningSheet';
  const m = project.sheet.template.marginsMm;
  return {
    page,
    scale: textScale(page),
    margins: blocks ? { top: m.top, bottom: m.bottom } : undefined,
    covered: project.sheet.pageSketch !== undefined,
  };
}

export interface SketchPageLayout {
  page: { w: number; h: number };
  /** Where the sketch is drawn on the page. */
  box: { x: number; y: number; w: number; h: number };
  /** On top of the sketch: the marking, and for a fitted sketch its scale. */
  items: PictureItem[];
}

/** The scale's size on A4: small, the sheet's minimum (decision 22). */
const SCALE_PT = 7;

/**
 * One sketch on a page of its own (decision 69): at 1:1 on a page of its own size, or fitted to the
 * project's paper (stage 8.5) with "Schaal 1:…" small in the bottom right margin.
 */
export function layoutSketchPage(
  project: Project,
  sketch: { widthMm: number; heightMm: number },
  fit: boolean,
  measure: TextMeasure,
  fontBox: FontBox,
): SketchPageLayout {
  const own = { w: sketch.widthMm, h: sketch.heightMm };
  const marking = markingText(project.classification);
  if (!fit) {
    const items = marking ? markingItems(marking, { page: own, scale: textScale(own) }, measure, fontBox) : [];
    return { page: own, box: { x: 0, y: 0, ...own }, items };
  }
  const fitted = fitToPaper(own, pageSizeMm(project.paper));
  const { page } = fitted;
  const k = textScale(page);
  const m = FIT_MARGIN_MM;
  const items: PictureItem[] = marking
    ? markingItems(marking, { page, scale: k, margins: { top: m, bottom: m } }, measure, fontBox)
    : [];
  // As large as the sheet's smallest text, but never more than the margin holds.
  const size = Math.min(SCALE_PT * PT_TO_MM * k, (m - 2) / 1.2);
  items.push({
    kind: 'text',
    x: page.w - m,
    y: page.h - m + (m - size * 1.2) / 2 + baseline(size, 1.2, fontBox('Roboto', false)),
    sizeMm: size,
    runs: [{ text: scaleText(fitted.scale), bold: false }],
    color: PAPER.ink,
    anchor: 'end',
  });
  return { page, box: fitted.box, items };
}

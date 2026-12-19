// The phase lines and the Tijdlijn's columns on the sheet (decision 60, stage R2), in mm. Pure; drawn
// by PhaseLines.tsx. A line runs from the top of the Tijdlijn down through the sketch area and stops
// at Opgedragen deeltaken. Each column shows its phase's name and start: "Fase 1  17-12-2026 0600".
import type { TextMeasure } from '../canvas/render';
import type { Phase, Project } from '../model/schema';
import type { SheetTemplate } from '../model/template';
import { linePositions, phaseColumns } from '../planning/lines';
import { sheetStart } from '../planning/period';
import { MINIMUM_LABEL_MM } from './labelFit';
import { contentRect, layoutSheet, type Rect } from './layout';
import { pageSizeMm } from '../model/paper';
import { textScale } from './textScale';

/** Lines stay at least this far from each other and from the Tijdlijn's left edge. */
export const LINE_GAP_MM = 2;
/** One arrow-key press moves a line this far; with Shift, ten times as far. */
export const LINE_KEY_STEP_MM = 1;
export const LINE_KEY_STEP_BIG_MM = 10;

/** Text sizes on A4, largest first: the sheet's normal text (10 pt), 8.5 pt, and never below 7 pt.
 * Sizes and paddings are multiplied by the sheet's text scale (LineGeometry.scale). */
export const COLUMN_SIZES_MM = [3.5, 3, MINIMUM_LABEL_MM] as const;
export const COLUMN_LINE_HEIGHT = 1.2;
export const COLUMN_PAD_X_MM = 1;
export const COLUMN_PAD_Y_MM = 0.8;
/** Between the name and the start on one line. */
const SEPARATOR = '\u2002';
/** Room for rounding between the measured and the drawn width. */
const SLACK_MM = 0.2;

export interface LineGeometry {
  /** The Tijdlijn's content, after its label strip: positions are shares of its width. */
  timeline: Rect;
  /** Where the lines end: the bottom of the sketch area below the Tijdlijn, or of the Tijdlijn. */
  bottom: number;
  /** The sheet's text scale for this page (textScale.ts). */
  scale: number;
}

/** Where the lines go, or undefined when the sheet has no Tijdlijn (a blank canvas). */
export function lineGeometry(
  template: Pick<SheetTemplate, 'root' | 'marginsMm'>,
  splitSizes: Readonly<Record<string, number[]>>,
  page: { w: number; h: number },
): LineGeometry | undefined {
  const layout = layoutSheet(template, splitSizes, page);
  const box = layout.blocks.find((b) => b.block.kind === 'timeline');
  if (!box) return undefined;
  const scale = textScale(page);
  const timeline = contentRect(box.block, box.rect, scale);
  const end = timeline.y + timeline.h;
  // The sketch area that the lines run down through: below the Tijdlijn, and under its width.
  const below = layout.blocks.filter(
    ({ block, rect }) =>
      block.kind === 'sketchArea' &&
      rect.y >= end - 1e-6 &&
      rect.x < timeline.x + timeline.w &&
      rect.x + rect.w > timeline.x,
  );
  const bottom = Math.max(end, ...below.map(({ rect }) => rect.y + rect.h));
  return { timeline, bottom, scale };
}

export const projectLineGeometry = (project: Project) =>
  lineGeometry(project.sheet.template, project.sheet.splitSizes, pageSizeMm(project.paper));

/** A line's position in mm from the Tijdlijn's left edge, and back. */
export const lineMm = (at: number, g: LineGeometry) => at * g.timeline.w;
export const lineShare = (mm: number, g: LineGeometry) => (g.timeline.w > 0 ? mm / g.timeline.w : 0);
export const gapShare = (g: LineGeometry) => lineShare(LINE_GAP_MM, g);

/** A piece of a column's text: the name is bold, the start is not. */
export interface Run {
  text: string;
  bold: boolean;
}

export interface PhaseColumn {
  phaseId: string;
  /** x of the column's left edge and its line, in mm on the page. */
  x: number;
  lineX: number;
  sizeMm: number;
  /** One or two lines. */
  lines: Run[][];
  /** True when the text does not fit even at 7 pt on two lines: it is cut off and marked. */
  overflow: boolean;
}

/**
 * Fits a phase's name and start into a column `maxW` wide and `maxH` high. Tries, at each size from
 * the largest: both on one line; the start on a second line; the name wrapped once (no start). At
 * 7 pt it settles for the two-line form, cut off and marked.
 */
export function fitColumnText(
  name: string,
  start: string,
  maxW: number,
  maxH: number,
  measure: TextMeasure,
  scale = 1,
): Pick<PhaseColumn, 'sizeMm' | 'lines' | 'overflow'> {
  const at = (sizeMm: number) => {
    const sizePt = (sizeMm * 72) / 25.4;
    const width = (r: Run) => measure(r.text, { family: 'Roboto', sizePt, bold: r.bold, italic: false });
    const fits = (lines: Run[][]) =>
      lines.length * sizeMm * COLUMN_LINE_HEIGHT <= maxH + 1e-6 &&
      lines.every((line) => line.reduce((w, r) => w + width(r), 0) + SLACK_MM <= maxW);
    const nameRun: Run = { text: name, bold: true };
    const startRun: Run = { text: start, bold: false };
    const candidates: Run[][][] = [];
    if (start) {
      candidates.push([[nameRun, { text: SEPARATOR + start, bold: false }]], [[nameRun], [startRun]]);
    } else {
      candidates.push([[nameRun]]);
      const words = name.split(/\s+/).filter(Boolean);
      for (let k = 1; k < words.length; k++) {
        candidates.push([
          [{ text: words.slice(0, k).join(' '), bold: true }],
          [{ text: words.slice(k).join(' '), bold: true }],
        ]);
      }
    }
    return { fit: candidates.find(fits), fallback: candidates[start ? 1 : 0] ?? [[nameRun]] };
  };
  for (const base of COLUMN_SIZES_MM) {
    const sizeMm = base * scale;
    const { fit } = at(sizeMm);
    if (fit) return { sizeMm, lines: fit, overflow: false };
  }
  const sizeMm = MINIMUM_LABEL_MM * scale;
  return { sizeMm, lines: at(sizeMm).fallback, overflow: true };
}

/** Every phase's column: where it starts, where its line stands, and its text. */
export function layoutPhaseColumns(
  phases: readonly Pick<Phase, 'id' | 'name' | 'start' | 'startTime' | 'lineAt'>[],
  g: LineGeometry,
  measure: TextMeasure,
): PhaseColumn[] {
  const columns = phaseColumns(linePositions(phases));
  const maxH = g.timeline.h - 2 * COLUMN_PAD_Y_MM * g.scale;
  return phases.map((p, i) => {
    const { from, to } = columns[i] ?? { from: 0, to: 0 };
    const x = g.timeline.x + lineMm(from, g);
    const lineX = g.timeline.x + lineMm(to, g);
    const maxW = lineX - x - 2 * COLUMN_PAD_X_MM * g.scale;
    return { phaseId: p.id, x, lineX, ...fitColumnText(p.name, sheetStart(p), maxW, maxH, measure, g.scale) };
  });
}

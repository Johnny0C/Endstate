// The table of tasks in the Opgedragen deeltaken block (decision 58): column widths, wrapped lines and
// which rows fit, in mm. Pure; drawn by TaskTable.tsx. The text gets smaller, down to 7 pt, until all
// tasks fit. What then still does not fit is left out as whole rows, and counted (plan 6, choice 8).
import { wrapWords, type TextMeasure } from '../canvas/render';
import type { Phase, Sheet, Task } from '../model/schema';
import type { BlockNode } from '../model/template';
import { sheetStart } from '../planning/period';
import defaultTemplate from '../templates/sheet-template.default.json';
import { MINIMUM_LABEL_MM } from './labelFit';
import { contentRect, type Rect } from './layout';

export const TASK_COLUMNS = ['nr', 'task', 'who', 'time', 'phase'] as const;
export type TaskColumn = (typeof TASK_COLUMNS)[number];

/** The headings are sheet labels, so they can be renamed per project (decision 5). */
export const HEADING_KEYS = {
  nr: 'deeltaakNr',
  task: 'deeltaakNaam',
  who: 'deeltaakWie',
  time: 'deeltaakTijd',
  phase: 'deeltaakFase',
} as const satisfies Record<TaskColumn, keyof typeof defaultTemplate.labels>;

export const isHeadingKey = (key: string) => Object.values<string>(HEADING_KEYS).includes(key);

export const defaultHeading = (column: TaskColumn): string => defaultTemplate.labels[HEADING_KEYS[column]];

/** A heading. Projects from before stage 6.2 have none stored until one is renamed. */
export const headingOf = (labels: Sheet['labels'], column: TaskColumn): string =>
  labels[HEADING_KEYS[column]] ?? defaultHeading(column);

/** Text sizes on A4, largest first: the sheet's normal text (10 pt), 8.5 pt, and 7 pt. Sizes and
 * paddings are multiplied by the sheet's text scale (textScale.ts). */
export const TABLE_SIZES_MM = [3.5, 3, MINIMUM_LABEL_MM] as const;
export const TABLE_LINE_HEIGHT = 1.25;
export const CELL_PAD_X_MM = 1;
export const CELL_PAD_Y_MM = 0.4;
/** Room for rounding between the measured and the drawn width. */
const SLACK_MM = 0.2;
/** The most a column may take of the width; the name of the task gets all that is left. */
const MAX_SHARE = { nr: 0.1, who: 0.2, time: 0.28, phase: 0.2 } as const;
/** Height of a label above a block's content, where the label is not in the strip. */
const TOP_LABEL_MM = 5;
/** The block's own right and bottom line. */
const LINE_MM = 0.35;

type Cells = Record<TaskColumn, string[]>;

export interface TableRow {
  cells: Cells;
  heightMm: number;
}

export interface TaskTableLayout {
  sizeMm: number;
  widthsMm: Record<TaskColumn, number>;
  header: TableRow;
  rows: (TableRow & { taskId: string })[];
  /** Tasks that are not on the sheet, because the block is too low. */
  missing: number;
}

/** Where the table goes inside its block. */
export function tableRect(block: BlockNode, rect: Rect, scale = 1): Rect {
  const area = contentRect(block, rect, scale);
  const top = block.labelPosition === 'left-vertical' ? 0 : TOP_LABEL_MM * scale;
  return {
    x: area.x,
    y: area.y + top,
    w: Math.max(0, area.w - LINE_MM),
    h: Math.max(0, area.h - top - LINE_MM),
  };
}

/** Breaks a word that is wider than the line. Every part has at least one character. */
function breakWord(word: string, maxMm: number, width: (s: string) => number): string[] {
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
}

function wrapCell(text: string, maxMm: number, width: (s: string) => number): string[] {
  const words = text.split(/[ \t\n]+/).filter(Boolean);
  return wrapWords(words.flatMap((w) => breakWord(w, maxMm, width)).join(' '), maxMm, width);
}

export function layoutTaskTable(
  tasks: readonly Task[],
  phases: readonly Pick<Phase, 'id' | 'name'>[],
  labels: Sheet['labels'],
  size: { w: number; h: number },
  measure: TextMeasure,
  scale = 1,
): TaskTableLayout {
  const phaseNames = new Map(phases.map((p) => [p.id, p.name]));
  const texts = tasks.map((x, i): Record<TaskColumn, string> => ({
    nr: String(i + 1),
    task: x.name,
    who: x.responsible ?? '',
    time: sheetStart(x),
    phase: (x.phaseId !== undefined && phaseNames.get(x.phaseId)) || '',
  }));

  const layoutAt = (sizeMm: number): TaskTableLayout => {
    const sizePt = (sizeMm * 72) / 25.4;
    const plain = (s: string) => measure(s, { family: 'Roboto', sizePt, bold: false, italic: false });
    const strong = (s: string) => measure(s, { family: 'Roboto', sizePt, bold: true, italic: false });
    const pad = 2 * CELL_PAD_X_MM * scale + SLACK_MM;
    const wrapColumn = (c: TaskColumn, maxMm: number) => ({
      head: wrapCell(headingOf(labels, c), maxMm, strong),
      body: texts.map((row) => wrapCell(row[c], maxMm, plain)),
    });
    /** A column no wider than its widest line. */
    const narrow = (c: keyof typeof MAX_SHARE) => {
      const lines = wrapColumn(c, size.w * MAX_SHARE[c] - pad);
      const widest = Math.max(...lines.head.map(strong), ...lines.body.map((x) => Math.max(...x.map(plain))));
      return { ...lines, w: widest + pad };
    };
    const nr = narrow('nr');
    const who = narrow('who');
    const time = narrow('time');
    const phase = narrow('phase');
    const rest = Math.max(pad, size.w - nr.w - who.w - time.w - phase.w);
    const columns = { nr, who, time, phase, task: { ...wrapColumn('task', rest - pad), w: rest } };

    const row = (of: (c: (typeof columns)[TaskColumn]) => string[]): TableRow => {
      const cells: Cells = {
        nr: of(columns.nr),
        task: of(columns.task),
        who: of(columns.who),
        time: of(columns.time),
        phase: of(columns.phase),
      };
      const lines = Math.max(...TASK_COLUMNS.map((c) => cells[c].length));
      return { cells, heightMm: lines * sizeMm * TABLE_LINE_HEIGHT + 2 * CELL_PAD_Y_MM * scale };
    };
    const header = row((c) => c.head);
    const rows: TaskTableLayout['rows'] = [];
    let y = header.heightMm;
    for (const [i, task] of tasks.entries()) {
      const next = row((c) => c.body[i] ?? []);
      y += next.heightMm;
      if (y > size.h + 1e-6) break;
      rows.push({ ...next, taskId: task.id });
    }
    return {
      sizeMm,
      widthsMm: { nr: nr.w, task: rest, who: who.w, time: time.w, phase: phase.w },
      header,
      rows,
      missing: tasks.length - rows.length,
    };
  };

  let layout = layoutAt(TABLE_SIZES_MM[0] * scale);
  for (const sizeMm of TABLE_SIZES_MM.slice(1)) {
    if (layout.missing === 0) break;
    layout = layoutAt(sizeMm * scale);
  }
  return layout;
}

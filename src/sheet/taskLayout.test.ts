// The table of tasks on the sheet (stage 6.2): columns, wrapped lines, text size and what fits.
import { describe, expect, it } from 'vitest';
import type { TextMeasure } from '../canvas/render';
import type { Task } from '../model/schema';
import { createProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { setLabel } from './ops';
import {
  CELL_PAD_Y_MM,
  headingOf,
  layoutTaskTable,
  TABLE_LINE_HEIGHT,
  TABLE_SIZES_MM,
  TASK_COLUMNS,
} from './taskLayout';

// Every character is half as wide as the text is high.
const measure: TextMeasure = (s, font) => (s.length * 0.5 * font.sizePt * 25.4) / 72;
const PHASE = { id: 'p', name: 'Aanval' };
const task = (n: number, more: Partial<Task> = {}): Task => ({ id: `t${n}`, name: `Taak ${n}`, ...more });
const many = (n: number) => Array.from({ length: n }, (_, i) => task(i + 1));
const lay = (tasks: Task[], w = 270, h = 25) => layoutTaskTable(tasks, [PHASE], {}, { w, h }, measure);
const rowMm = (sizeMm: number, lines = 1) => lines * sizeMm * TABLE_LINE_HEIGHT + 2 * CELL_PAD_Y_MM;

describe('task table', () => {
  it('has the Dutch headings, numbers in the order of the tasks, and only the start (decision 60)', () => {
    const start = '2026-12-17T06:00:00+01:00';
    const end = '2026-12-17T17:00:00+01:00';
    const t = lay([
      task(1, { responsible: 'A-Cie', start, end, phaseId: 'p' }),
      task(2, { start }),
      task(3, { end }),
      task(4),
    ]);
    expect(TASK_COLUMNS.map((c) => t.header.cells[c])).toEqual([['Nr'], ['Deeltaak'], ['Wie'], ['Tijd'], ['Fase']]);
    const cells = t.rows.map((r) => TASK_COLUMNS.map((c) => r.cells[c].join('|').replaceAll(' ', ' ')));
    expect(cells).toEqual([
      ['1', 'Taak 1', 'A-Cie', '17-12-2026 0600', 'Aanval'],
      ['2', 'Taak 2', '', '17-12-2026 0600', ''],
      ['3', 'Taak 3', '', '', ''],
      ['4', 'Taak 4', '', '', ''],
    ]);
    expect(t.missing).toBe(0);
  });

  it('shows a start of only a time without a date (decision 61)', () => {
    const t = lay([task(1, { startTime: '05:00' })]);
    expect(t.rows[0]!.cells.time).toEqual(['0500']);
  });

  it('fills the width exactly, and the task gets what the other columns leave', () => {
    const t = lay([task(1, { responsible: 'A-Cie' })]);
    expect(TASK_COLUMNS.reduce((sum, c) => sum + t.widthsMm[c], 0)).toBeCloseTo(270);
    expect(t.widthsMm.task).toBeGreaterThan(200);
  });

  it('makes the text smaller before it leaves tasks out, never below 7 pt', () => {
    const height = (size: number, tasks: number) => (tasks + 1) * rowMm(size);
    expect(lay(many(4), 270, height(3.5, 4)).sizeMm).toBe(3.5);
    expect(lay(many(4), 270, height(3.5, 4) - 0.1).sizeMm).toBe(3);
    const full = lay(many(9), 270, height(TABLE_SIZES_MM[2], 6));
    expect(full.sizeMm * (72 / 25.4)).toBeCloseTo(7);
    expect(full.rows.map((r) => r.taskId)).toEqual(['t1', 't2', 't3', 't4', 't5', 't6']);
    expect(full.missing).toBe(3);
  });

  it('wraps a long name, and the row gets the height of its lines', () => {
    const t = lay([task(1, { name: 'Verken de route naar de brug '.repeat(8) })], 150, 60);
    const row = t.rows[0]!;
    expect(row.cells.task.length).toBeGreaterThan(1);
    expect(row.heightMm).toBeCloseTo(rowMm(t.sizeMm, row.cells.task.length));
    const font = { family: 'Roboto', sizePt: (t.sizeMm * 72) / 25.4, bold: false, italic: false } as const;
    for (const line of row.cells.task) expect(measure(line, font)).toBeLessThan(t.widthsMm.task);
  });

  it('breaks a word that is wider than its column, and loses no letters', () => {
    const word = 'Verkenningseenheid'.repeat(5);
    const t = lay([task(1, { responsible: word })], 150, 60);
    expect(t.rows[0]!.cells.who.length).toBeGreaterThan(1);
    expect(t.rows[0]!.cells.who.join('')).toBe(word);
    expect(t.widthsMm.who).toBeLessThanOrEqual(150 * 0.2 + 1e-6);
  });

  it('shows only the start of a task that has an end stored, on one line', () => {
    const t = lay([task(1, { start: '2026-12-17T06:00:00+01:00', end: '2026-12-18T17:00:00+01:00' })], 180, 60);
    expect(t.rows[0]!.cells.time).toEqual(['17-12-2026\u00a00600']);
  });

  it('counts every task when nothing fits, and an empty list has only the headings', () => {
    expect(lay(many(2), 270, 3)).toMatchObject({ rows: [], missing: 2 });
    expect(lay([])).toMatchObject({ rows: [], missing: 0, sizeMm: 3.5 });
    expect(lay(many(2), 0, 0).missing).toBe(2);
  });

  it('headings are renamed per project, also in a project that does not have them stored', () => {
    const project = richProject();
    const store = createProjectStore(project);
    for (const key of Object.keys(store.getState().sheet.labels).filter((k) => k.startsWith('deeltaak'))) {
      store.commit((d) => void Reflect.deleteProperty(d.sheet.labels, key));
    }
    expect(headingOf(store.getState().sheet.labels, 'who')).toBe('Wie');
    store.commit(setLabel('deeltaakWie', 'Eenheid'));
    expect(headingOf(store.getState().sheet.labels, 'who')).toBe('Eenheid');
    store.undo();
    expect(headingOf(store.getState().sheet.labels, 'who')).toBe('Wie');
  });
});

// Sheet text grows with the paper (owner, 2026-12-19): the factor, and each place that uses it.
import { describe, expect, it } from 'vitest';
import type { TextMeasure } from '../canvas/render';
import { pageSizeMm, type Paper } from '../model/paper';
import { blocksOf } from '../model/template';
import { richProject } from '../test/fixtures';
import { sketchAreaRect } from './frames';
import { fitVerticalLabel, LABEL_SIZES_MM, MINIMUM_LABEL_MM, NORMAL_LABEL_MM } from './labelFit';
import { contentRect, LABEL_STRIP_MM, layoutSheet } from './layout';
import { COLUMN_SIZES_MM, fitColumnText, layoutPhaseColumns, projectLineGeometry } from './lineLayout';
import { layoutTaskTable, TABLE_SIZES_MM, tableRect } from './taskLayout';
import { textScale } from './textScale';

const iso = (size: string, orientation: 'portrait' | 'landscape' = 'landscape') =>
  ({ kind: 'iso', size, orientation }) as Paper;
const scaleOf = (paper: Paper) => textScale(pageSizeMm(paper));
// Every character is half as wide as the text is high.
const measure: TextMeasure = (s, font) => (s.length * 0.5 * font.sizePt * 25.4) / 72;

describe('the factor', () => {
  it('is 1 on A4 and grows with the short side: A3 1.41, A2 2, A1 2.83, A0 4', () => {
    expect(scaleOf(iso('A4'))).toBe(1);
    expect(scaleOf(iso('A3'))).toBeCloseTo(297 / 210, 9);
    expect(scaleOf(iso('A2'))).toBeCloseTo(2, 2);
    expect(scaleOf(iso('A1'))).toBeCloseTo(2.83, 2);
    expect(scaleOf(iso('A0'))).toBeCloseTo(4, 2);
  });

  it('is the same in portrait and landscape', () => {
    expect(scaleOf(iso('A2', 'portrait'))).toBe(scaleOf(iso('A2', 'landscape')));
  });

  it('never goes below 1, so 7 pt stays the smallest text on A5 and A6', () => {
    expect(scaleOf(iso('A5'))).toBe(1);
    expect(scaleOf(iso('A6'))).toBe(1);
    expect(textScale({ w: 5080, h: 150 })).toBe(1);
  });

  it('follows the short side of a custom size', () => {
    expect(textScale({ w: 800, h: 525 })).toBeCloseTo(2.5, 9);
  });
});

describe('where it is used', () => {
  const project = richProject(); // A3 landscape
  const k = scaleOf(project.paper);
  const block = (kind: string) => blocksOf(project.sheet.template).find((b) => b.kind === kind)!;

  it('widens the label strip, so content starts further right', () => {
    const b = { ...block('text'), labelPosition: 'left-vertical' as const };
    const rect = { x: 0, y: 0, w: 100, h: 50 };
    expect(contentRect(b, rect, 2).x).toBe(LABEL_STRIP_MM * 2);
    expect(contentRect(b, rect).x).toBe(LABEL_STRIP_MM);
  });

  it('puts frames on the sheet after the wider strip (A2: 6 mm further right)', () => {
    const a2 = { ...project, paper: iso('A2') };
    const page = pageSizeMm(a2.paper);
    const box = layoutSheet(a2.sheet.template, a2.sheet.splitSizes, page).blocks.find(
      (b) => b.block.kind === 'sketchArea',
    )!;
    const unscaled = contentRect(box.block, box.rect);
    expect(sketchAreaRect(a2)!.x - unscaled.x).toBeCloseTo(LABEL_STRIP_MM * (scaleOf(a2.paper) - 1), 9);
  });

  it('scales vertical labels, also their minimum', () => {
    const fit = fitVerticalLabel('Opdracht', 100, LABEL_STRIP_MM * 2, (t, s) => t.length * 0.6 * s, 2);
    expect(fit).toEqual({ sizeMm: NORMAL_LABEL_MM * 2, lines: ['Opdracht'], overflow: false });
    const tight = fitVerticalLabel('Opgedragen deeltaken lang', 10, LABEL_STRIP_MM * 2, (t, s) => t.length * 0.6 * s, 2);
    expect(tight.overflow).toBe(true);
    expect(tight.sizeMm).toBeCloseTo(MINIMUM_LABEL_MM * 2, 9);
    expect(LABEL_SIZES_MM.at(-1)).toBe(MINIMUM_LABEL_MM);
  });

  it('scales the task table: its text, its smallest text and the label above it', () => {
    const tasks = [{ id: 't1', name: 'Taak 1' }];
    const roomy = layoutTaskTable(tasks, [], {}, { w: 400, h: 100 }, measure, 2);
    expect(roomy.sizeMm).toBeCloseTo(TABLE_SIZES_MM[0] * 2, 9);
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `t${i}`, name: `Taak ${i}` }));
    const full = layoutTaskTable(many, [], {}, { w: 400, h: 30 }, measure, 2);
    expect(full.sizeMm).toBeCloseTo(MINIMUM_LABEL_MM * 2, 9);
    const top = { ...block('tasks'), labelPosition: 'top' as const };
    const rect = { x: 0, y: 0, w: 200, h: 50 };
    expect(tableRect(top, rect, 2).y).toBeCloseTo(2 * tableRect(top, rect).y, 9);
  });

  it('scales the Tijdlijn columns through the line geometry', () => {
    const g = projectLineGeometry(project)!;
    expect(g.scale).toBeCloseTo(k, 9);
    const cols = layoutPhaseColumns([{ id: 'a', name: 'Fase 1', lineAt: 0.5 }], g, measure);
    expect(cols[0]!.sizeMm).toBeCloseTo(COLUMN_SIZES_MM[0] * k, 9);
    const cut = fitColumnText('Een heel lange fasenaam', '17-12-2026 0600', 5, 3, measure, 2);
    expect(cut.overflow).toBe(true);
    expect(cut.sizeMm).toBeCloseTo(MINIMUM_LABEL_MM * 2, 9);
  });
});

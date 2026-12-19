// Phase lines on the sheet (decision 60, stage R2): where they run, the columns, and text fitting.
import { describe, expect, it } from 'vitest';
import type { TextMeasure } from '../canvas/render';
import { pageSizeMm } from '../model/paper';
import { blocksOf } from '../model/template';
import { richProject } from '../test/fixtures';
import { MINIMUM_LABEL_MM } from './labelFit';
import { contentRect, layoutSheet } from './layout';
import {
  COLUMN_LINE_HEIGHT,
  COLUMN_SIZES_MM,
  fitColumnText,
  layoutPhaseColumns,
  lineGeometry,
  lineMm,
  lineShare,
  projectLineGeometry,
} from './lineLayout';

// Every character is half as wide as the text is high.
const measure: TextMeasure = (s, font) => (s.length * 0.5 * font.sizePt * 25.4) / 72;
const START = '17-12-2026\u00a00600';

describe('where the phase lines run', () => {
  it('from the top of the Tijdlijn, after its label strip, down to the top of Opgedragen deeltaken', () => {
    const project = richProject();
    const g = projectLineGeometry(project)!;
    const layout = layoutSheet(project.sheet.template, project.sheet.splitSizes, pageSizeMm(project.paper));
    const box = (id: string) => layout.blocks.find((b) => b.block.id === id)!;
    expect(g.scale).toBeCloseTo(297 / 210, 9); // A3
    expect(g.timeline).toEqual(contentRect(box('tijdlijn').block, box('tijdlijn').rect, g.scale));
    expect(g.bottom).toBeCloseTo(box('deeltaken').rect.y, 9);
    expect(g.bottom).toBeCloseTo(box('operatieschets').rect.y + box('operatieschets').rect.h, 9);
    expect(lineShare(lineMm(0.4, g), g)).toBeCloseTo(0.4, 9);
  });

  it('follows the Tijdlijn when the blocks are resized', () => {
    const project = richProject();
    const page = pageSizeMm(project.paper);
    const before = lineGeometry(project.sheet.template, {}, page)!;
    const after = lineGeometry(project.sheet.template, { rows: [0.1, 0.15, 0.45, 0.13, 0.17] }, page)!;
    expect(after.timeline.h).toBeGreaterThan(before.timeline.h);
    expect(after.timeline.w).toBeCloseTo(before.timeline.w, 9);
  });

  it('has none without a Tijdlijn block', () => {
    const { template } = richProject().sheet;
    const text = blocksOf(template).find((b) => b.kind === 'text')!;
    expect(lineGeometry({ ...template, root: text }, {}, { w: 297, h: 210 })).toBeUndefined();
  });
});

describe('the phase columns', () => {
  it('start at the left edge or the line before, and end at their own line', () => {
    const g = { timeline: { x: 10, y: 20, w: 200, h: 15 }, bottom: 120, scale: 1 };
    const cols = layoutPhaseColumns(
      [
        { id: 'a', name: 'Fase 1', start: '2026-12-17T06:00:00+01:00', lineAt: 0.25 },
        { id: 'b', name: 'Fase 2', lineAt: 0.75 },
      ],
      g,
      measure,
    );
    expect(cols.map((c) => [c.x, c.lineX])).toEqual([
      [10, 60],
      [60, 160],
    ]);
    expect(cols[0]!.lines).toEqual([
      [
        { text: 'Fase 1', bold: true },
        { text: `\u2002${START}`, bold: false },
      ],
    ]);
    expect(cols[1]!.lines).toEqual([[{ text: 'Fase 2', bold: true }]]);
  });
});

describe('fitting a column text', () => {
  const lines = (n: number, size: number) => n * size * COLUMN_LINE_HEIGHT;

  it('keeps name and start on one line at 10 pt when there is room', () => {
    const fit = fitColumnText('Fase 1', START, 100, 10, measure);
    expect(fit).toMatchObject({ sizeMm: COLUMN_SIZES_MM[0], overflow: false });
    expect(fit.lines).toHaveLength(1);
  });

  it('puts the start on a second line before it gets smaller', () => {
    // At 10 pt a character is 1.75 mm: both on one line are 22 (38.5 mm); the start alone 26.25 mm.
    const fit = fitColumnText('Fase 1', START, 30, lines(2, 3.5), measure);
    expect(fit.sizeMm).toBe(3.5);
    expect(fit.lines.map((l) => l.map((r) => r.text).join(''))).toEqual(['Fase 1', START]);
  });

  it('wraps a long name once when there is no start', () => {
    const fit = fitColumnText('Aanval op doel Noord', '', 20, lines(2, 3.5), measure);
    expect(fit.overflow).toBe(false);
    expect(fit.lines).toHaveLength(2);
    expect(fit.lines.flat().every((r) => r.bold)).toBe(true);
  });

  it('gets smaller, never below 7 pt, then is cut off and marked', () => {
    const smaller = fitColumnText('Fase 1', START, 24, lines(2, 3), measure);
    expect(smaller).toMatchObject({ sizeMm: 3, overflow: false });
    const cut = fitColumnText('Fase 1', START, 5, 3, measure);
    expect(cut).toMatchObject({ sizeMm: MINIMUM_LABEL_MM, overflow: true });
    expect(cut.lines.map((l) => l.map((r) => r.text).join(''))).toEqual(['Fase 1', START]);
  });
});

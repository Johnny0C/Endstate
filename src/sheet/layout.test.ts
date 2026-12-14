// The layout engine: fractions to mm, minimum sizes (A6 both ways), divider clamping.
import { describe, expect, it } from 'vitest';
import { ISO_MM } from '../model/paper';
import type { SheetTemplate } from '../model/template';
import { PLANNING_SHEET_TEMPLATE } from '../templates';
import { contentRect, dragDivider, layoutSheet, LABEL_STRIP_MM, resolveSizes } from './layout';

const tpl = PLANNING_SHEET_TEMPLATE as SheetTemplate;
const A4L = { w: ISO_MM.A4.h, h: ISO_MM.A4.w }; // 297 × 210
const A6P = { w: ISO_MM.A6.w, h: ISO_MM.A6.h }; // 105 × 148
const A6L = { w: ISO_MM.A6.h, h: ISO_MM.A6.w }; // 148 × 105

const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;
const block = (l: ReturnType<typeof layoutSheet>, id: string) => {
  const b = l.blocks.find((x) => x.block.id === id);
  if (!b) throw new Error(id);
  return b.rect;
};
const split = (l: ReturnType<typeof layoutSheet>, id: string) => {
  const s = l.splits.find((x) => x.split.id === id);
  if (!s) throw new Error(id);
  return s;
};

describe('resolveSizes', () => {
  it('uses the fractions when every child is above its minimum', () => {
    expect(resolveSizes([0.25, 0.75], [10, 10], 100)).toEqual({ sizes: [25, 75], tooSmall: false });
  });
  it('raises a child to its minimum and shares the rest by the others’ fractions', () => {
    const { sizes } = resolveSizes([0.1, 0.45, 0.45], [30, 0, 0], 100);
    expect(sizes).toEqual([30, 35, 35]);
  });
  it('repeats until stable when raising one child pushes another below its minimum', () => {
    const { sizes, tooSmall } = resolveSizes([0.05, 0.05, 0.9], [20, 0, 20], 50);
    expect(tooSmall).toBe(false);
    expect(sizes[0]).toBe(20);
    expect(sizes[2]).toBeGreaterThanOrEqual(20);
    expect(
      close(
        sizes.reduce((a, b) => a + b, 0),
        50,
      ),
    ).toBe(true);
  });
  it('shrinks the minimums proportionally when they do not fit, and says so', () => {
    expect(resolveSizes([0.5, 0.5], [30, 10], 20)).toEqual({ sizes: [15, 5], tooSmall: true });
  });
});

describe('layoutSheet with the default template', () => {
  it('places blocks inside the margins by the template fractions (A4 landscape)', () => {
    const l = layoutSheet(tpl, {}, A4L);
    expect(l.inner).toEqual({ x: 8, y: 8, w: 281, h: 194 });
    const op = block(l, 'opdracht');
    expect(op.x).toBe(8);
    expect(op.y).toBe(8);
    expect(close(op.w, 0.47 * 281)).toBe(true);
    expect(close(op.h, 0.16 * 194)).toBe(true);
    const tasks = block(l, 'deeltaken');
    expect(close(tasks.w, 281)).toBe(true);
    // The five boxes share the bottom row, each a fifth of the width, down to the bottom margin.
    const boxes = [
      'verplichtingenBeperkingen',
      'aannamesFeiten',
      'randvoorwaardenKritiekePunten',
      'kansenRisicos',
      'inlichtingen',
    ].map((id) => block(l, id));
    expect(
      boxes.every((b) => close(b.w, 281 / 5) && close(b.y, tasks.y + tasks.h) && close(b.y + b.h, 202)),
    ).toBe(true);
    expect(l.blocks).toHaveLength(10);
    // 4 dividers between the 5 rows, 1 in the header, 4 between the boxes.
    expect(l.dividers.map((d) => `${d.splitId}:${d.index}`).sort()).toEqual([
      'considerations:0',
      'considerations:1',
      'considerations:2',
      'considerations:3',
      'header:0',
      'rows:0',
      'rows:1',
      'rows:2',
      'rows:3',
    ]);
  });

  it('uses the project’s divider sizes, and ignores invalid ones', () => {
    const own = layoutSheet(tpl, { header: [0.3, 0.7] }, A4L);
    expect(close(block(own, 'opdracht').w, 0.3 * 281)).toBe(true);
    const bad = layoutSheet(tpl, { header: [0.3, 0.3] }, A4L);
    expect(close(block(bad, 'opdracht').w, 0.47 * 281)).toBe(true);
  });

  for (const [name, page] of [
    ['A6 portrait', A6P],
    ['A6 landscape', A6L],
  ] as const) {
    it(`keeps every block at or above its minimum on ${name}`, () => {
      const l = layoutSheet(tpl, {}, page);
      for (const { block: b, rect } of l.blocks) {
        expect(rect.w, `${b.id} width`).toBeGreaterThanOrEqual(b.minMm.w - 1e-9);
        expect(rect.h, `${b.id} height`).toBeGreaterThanOrEqual(b.minMm.h - 1e-9);
      }
      expect(l.splits.every((s) => !s.tooSmall)).toBe(true);
      // The rows still fill the inner height exactly.
      const total = split(l, 'rows').sizesMm.reduce((a, b) => a + b, 0);
      expect(close(total, l.inner.h)).toBe(true);
    });
  }

  it('on A6 landscape the Tijdlijn row (9% of 89 mm = 8.0 mm) stays at or above its 8 mm minimum', () => {
    const l = layoutSheet(tpl, {}, A6L);
    expect(block(l, 'tijdlijn').h).toBeGreaterThanOrEqual(8 - 1e-9);
  });

  it('a blank template has no blocks and no dividers', () => {
    const l = layoutSheet({ marginsMm: { top: 0, right: 0, bottom: 0, left: 0 } }, {}, A4L);
    expect(l).toMatchObject({ blocks: [], splits: [], dividers: [] });
  });
});

describe('dragDivider', () => {
  it('moves only the two neighbours and keeps the sum at 1', () => {
    const f = dragDivider([40, 20, 40], [10, 10, 10], 0, 5);
    expect(f.map((x) => x * 100)).toEqual([45, 15, 40]);
    expect(
      close(
        f.reduce((a, b) => a + b, 0),
        1,
      ),
    ).toBe(true);
  });
  it('stops where the right/lower neighbour would go below its minimum', () => {
    const f = dragDivider([40, 20, 40], [10, 10, 10], 0, 50);
    expect(f.map((x) => x * 100)).toEqual([50, 10, 40]);
  });
  it('stops where the left/upper neighbour would go below its minimum', () => {
    const f = dragDivider([40, 20, 40], [10, 10, 10], 1, -100);
    expect(f.map((x) => x * 100)).toEqual([40, 10, 50]);
  });
  it('does not move when the neighbours are already below their minimums (paper too small)', () => {
    expect(dragDivider([5, 5], [10, 10], 0, 3)).toEqual([0.5, 0.5]);
  });
  it('a drag on the real sheet is clamped by minMm (Tijdlijn min 8 mm)', () => {
    const l = layoutSheet(tpl, {}, A4L);
    const rows = split(l, 'rows');
    // Divider rows:1 sits between Tijdlijn and Operatieschets; dragging it far up shrinks Tijdlijn.
    const f = dragDivider(rows.sizesMm, rows.minsMm, 1, -500);
    const after = layoutSheet(tpl, { rows: f }, A4L);
    expect(close(block(after, 'tijdlijn').h, 8, 1e-6)).toBe(true);
    expect(close(block(after, 'opdracht').h, block(l, 'opdracht').h, 1e-6)).toBe(true);
  });
  it('refuses an index with no divider', () => {
    expect(() => dragDivider([50, 50], [0, 0], 1, 1)).toThrow(RangeError);
  });
});

describe('contentRect', () => {
  it('leaves room for a left-vertical label strip, and not for other labels', () => {
    const l = layoutSheet(tpl, {}, A4L);
    const area = l.blocks.find((b) => b.block.id === 'operatieschets')!;
    expect(contentRect(area.block, area.rect).x).toBe(area.rect.x + LABEL_STRIP_MM);
    const op = l.blocks.find((b) => b.block.id === 'opdracht')!;
    expect(contentRect(op.block, op.rect)).toEqual(op.rect);
  });
});

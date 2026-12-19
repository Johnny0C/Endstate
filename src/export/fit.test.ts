import { describe, expect, it } from 'vitest';
import type { TextMeasure } from '../canvas/render';
import { pageSizeMm } from '../model/paper';
import { richProject } from '../test/fixtures';
import { FIT_MARGIN_MM, fitToPaper, scaleText } from './fit';
import { layoutSketchPage, type PictureItem } from './pictureLayout';
import { startPrintTab } from './print';

const A4 = { w: 210, h: 297 };
const measure: TextMeasure = (text, font) => text.length * 0.5 * font.sizePt * (25.4 / 72);
const fontBox = () => ({ ascent: 0.9, descent: 0.25 });
const textsOf = (items: readonly PictureItem[]) =>
  items.filter((i): i is Extract<PictureItem, { kind: 'text' }> => i.kind === 'text');

describe('fit to the paper', () => {
  it('fills the paper inside its margins, centred, in the orientation that gives the larger scale', () => {
    // A wide sketch on portrait A4: the page turns to landscape.
    const f = fitToPaper({ w: 120, h: 80 }, A4);
    expect(f.page).toEqual({ w: 297, h: 210 });
    // The width limits it here: 281 / 120 is less than 194 / 80.
    expect(f.scale).toBeCloseTo((297 - 2 * FIT_MARGIN_MM) / 120);
    expect(f.box.w).toBeCloseTo(297 - 2 * FIT_MARGIN_MM);
    expect(f.box.x).toBeCloseTo(FIT_MARGIN_MM);
    expect(f.box.y + f.box.h / 2).toBeCloseTo(210 / 2);
    // A tall sketch keeps the portrait page.
    expect(fitToPaper({ w: 50, h: 100 }, A4).page).toEqual(A4);
  });

  it('reduces a sketch larger than the paper', () => {
    const f = fitToPaper({ w: 1500, h: 600 }, A4);
    expect(f.scale).toBeLessThan(1);
    expect(f.box.w).toBeCloseTo(297 - 2 * FIT_MARGIN_MM);
    expect(f.box.h).toBeLessThanOrEqual(210 - 2 * FIT_MARGIN_MM);
  });

  it('writes the scale in Dutch, with at most two decimals', () => {
    expect(scaleText(2.2)).toBe('Schaal 1:0,45');
    expect(scaleText(0.4)).toBe('Schaal 1:2,5');
    expect(scaleText(1)).toBe('Schaal 1:1');
    expect(scaleText(1 / 250.4)).toBe('Schaal 1:250');
  });
});

describe('a sketch on a page of its own', () => {
  const p = richProject();
  const sketch = p.sketches[0]!;

  it('is at 1:1 on a page of its own size, without a scale', () => {
    const l = layoutSketchPage(p, sketch, false, measure, fontBox);
    expect(l.page).toEqual({ w: sketch.widthMm, h: sketch.heightMm });
    expect(l.box).toEqual({ x: 0, y: 0, w: sketch.widthMm, h: sketch.heightMm });
    expect(textsOf(l.items)).toEqual([]);
  });

  it('fitted, it is on the project paper with its scale small in the bottom right margin', () => {
    const l = layoutSketchPage(p, sketch, true, measure, fontBox);
    const paper = pageSizeMm(p.paper);
    expect([l.page.w, l.page.h].sort()).toEqual([paper.w, paper.h].sort());
    const [scale] = textsOf(l.items);
    expect(scale).toMatchObject({ anchor: 'end', x: l.page.w - FIT_MARGIN_MM });
    expect(scale!.runs[0]!.text).toMatch(/^Schaal 1:\d/);
    expect(scale!.y).toBeGreaterThan(l.page.h - FIT_MARGIN_MM);
    expect(scale!.y).toBeLessThan(l.page.h);
  });

  it('fitted, its marking stands in the margins, without a white box', () => {
    const marked = { ...p, classification: { level: 'NATO SECRET' as const } };
    const l = layoutSketchPage(marked, sketch, true, measure, fontBox);
    expect(textsOf(l.items).filter((t) => t.runs[0]!.text === 'NATO SECRET')).toHaveLength(2);
    expect(l.items.some((i) => i.kind === 'rect')).toBe(false);
  });
});

describe('the print tab', () => {
  const bytes = new Uint8Array([37, 80, 68, 70]);

  it('is opened at once, then shows the PDF', () => {
    const tab = {
      closed: false,
      location: { href: '' },
      document: { title: '', body: { textContent: '' } },
      close() {},
    };
    const opened: string[] = [];
    const downloads: string[] = [];
    const print = startPrintTab(
      (url) => {
        opened.push(url);
        return tab as unknown as Window;
      },
      (_b, name) => downloads.push(name),
    );
    expect(opened).toEqual(['']);
    expect(tab.document.body.textContent).toBe('Making the PDF…');
    expect(print.show(bytes, 'a.pdf')).toBe('opened');
    expect(tab.location.href).toMatch(/^blob:/);
    expect(downloads).toEqual([]);
  });

  it('downloads the PDF when no tab opened, or the tab was closed meanwhile', () => {
    const downloads: string[] = [];
    expect(
      startPrintTab(
        () => null,
        (_b, name) => downloads.push(name),
      ).show(bytes, 'a.pdf'),
    ).toBe('downloaded');
    const closed = { closed: true, document: { body: {} }, close() {} } as unknown as Window;
    expect(
      startPrintTab(
        () => closed,
        (_b, name) => downloads.push(name),
      ).show(bytes, 'b.pdf'),
    ).toBe('downloaded');
    expect(downloads).toEqual(['a.pdf', 'b.pdf']);
  });
});

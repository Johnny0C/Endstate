import { describe, expect, it } from 'vitest';
import type { TextMeasure } from '../canvas/render';
import { PT_TO_MM } from '../canvas/render';
import { parseProject } from '../model/load';
import { setClassification } from '../sheet/ops';
import { createProjectStore } from '../project/store';
import { templateFromProject } from '../project/projectTemplate';
import { createProject } from '../project/factory';
import { idMaker, NOW, richProject } from '../test/fixtures';
import { classificationOf, markingItems, markingText, MARKING_MIN_PT, MARKING_PT } from './marking';
import { layoutSheetPicture, sheetMarkingPlace, type PictureItem } from './pictureLayout';

const measure: TextMeasure = (text, font) => text.length * 0.6 * font.sizePt * PT_TO_MM;
const fontBox = () => ({ ascent: 0.9, descent: 0.25 });
const textsOf = (items: readonly PictureItem[]) =>
  items.filter((i): i is Extract<PictureItem, { kind: 'text' }> => i.kind === 'text');
const A4 = { w: 210, h: 297 };

describe('the marking text', () => {
  it('is the level, then the free text in capitals; nothing without a level', () => {
    expect(markingText(undefined)).toBeUndefined();
    expect(markingText({ level: 'NATO SECRET' })).toBe('NATO SECRET');
    expect(markingText({ level: 'NATO RESTRICTED', caveat: ' rel to nld ' })).toBe(
      'NATO RESTRICTED REL TO NLD',
    );
  });

  it('stores nothing without a level, and leaves an empty free text out', () => {
    expect(classificationOf('', 'REL TO NLD')).toBeUndefined();
    expect(classificationOf('NATO SECRET', '  ')).toEqual({ level: 'NATO SECRET' });
    expect(classificationOf('NATO SECRET', ' rel to nld ')).toEqual({
      level: 'NATO SECRET',
      caveat: 'rel to nld',
    });
  });
});

describe('where the marking stands', () => {
  it('stands centred in the top and bottom margin, in bold, at 9 pt on A4', () => {
    const items = markingItems(
      'NATO SECRET',
      { page: A4, scale: 1, margins: { top: 8, bottom: 8 } },
      measure,
      fontBox,
    );
    const [top, bottom] = textsOf(items);
    expect(items.some((i) => i.kind === 'rect')).toBe(false);
    for (const t of [top!, bottom!]) {
      expect(t).toMatchObject({
        x: 105,
        anchor: 'middle',
        color: '#000000',
        runs: [{ text: 'NATO SECRET', bold: true }],
      });
      expect(t.sizeMm).toBeCloseTo(MARKING_PT * PT_TO_MM);
    }
    // Inside the margins: the baseline below the top line box start, above the content.
    expect(top!.y).toBeGreaterThan(0);
    expect(top!.y).toBeLessThan(8);
    expect(bottom!.y).toBeGreaterThan(297 - 8);
    expect(bottom!.y).toBeLessThan(297);
  });

  it('grows with the paper, but never past what its margin holds', () => {
    const size = (scale: number) =>
      textsOf(markingItems('X', { page: A4, scale, margins: { top: 8, bottom: 8 } }, measure, fontBox))[0]!
        .sizeMm;
    expect(size(1.41)).toBeCloseTo(MARKING_PT * PT_TO_MM * 1.41);
    expect(size(4)).toBeCloseTo((8 - 2) / 1.2);
  });

  it('stands on a white box on the content when there is no margin, or something lies under it', () => {
    const band = markingItems('NATO SECRET', { page: A4, scale: 1 }, measure, fontBox);
    const rects = band.filter((i) => i.kind === 'rect');
    expect(rects).toHaveLength(2);
    expect(rects[0]).toMatchObject({ y: 0, fill: '#ffffff' });
    const thin = markingItems(
      'NATO SECRET',
      { page: A4, scale: 1, margins: { top: 2, bottom: 2 } },
      measure,
      fontBox,
    );
    expect(thin.filter((i) => i.kind === 'rect')).toHaveLength(2);
    const covered = markingItems(
      'NATO SECRET',
      { page: A4, scale: 1, margins: { top: 8, bottom: 8 }, covered: true },
      measure,
      fontBox,
    );
    expect(covered.filter((i) => i.kind === 'rect')).toHaveLength(2);
  });

  it('gets smaller on a narrow page, down to 7 pt, then is cut off', () => {
    const long = `NATO RESTRICTED ${'X'.repeat(60)}`;
    const [t] = textsOf(markingItems(long, { page: { w: 60, h: 40 }, scale: 1 }, measure, fontBox));
    expect(t!.sizeMm).toBeCloseTo(MARKING_MIN_PT * PT_TO_MM);
    expect(t!.runs[0]!.text.endsWith('…')).toBe(true);
    expect(
      measure(t!.runs[0]!.text, { family: 'Roboto', sizePt: MARKING_MIN_PT, bold: true, italic: false }),
    ).toBeLessThanOrEqual(60);
  });
});

describe('the marking in the project', () => {
  it('is stored by one recipe and removed by it, and passes the checks', () => {
    const store = createProjectStore(richProject());
    store.commit(setClassification({ level: 'NATO RESTRICTED', caveat: 'REL TO NLD' }));
    expect(store.getState().classification).toEqual({ level: 'NATO RESTRICTED', caveat: 'REL TO NLD' });
    expect(parseProject(store.getState()).ok).toBe(true);
    store.commit(setClassification(undefined));
    expect(store.getState()).not.toHaveProperty('classification');
    store.undo();
    expect(store.getState().classification?.level).toBe('NATO RESTRICTED');
  });

  it('refuses an unknown level and an empty free text', () => {
    expect(parseProject({ ...richProject(), classification: { level: 'SECRET' } }).ok).toBe(false);
    expect(parseProject({ ...richProject(), classification: { level: 'NATO SECRET', caveat: '' } }).ok).toBe(
      false,
    );
  });

  it('is not kept in a template', () => {
    const p = { ...richProject(), classification: { level: 'NATO SECRET' as const } };
    expect(templateFromProject(p, 'T', idMaker(1), NOW)).not.toHaveProperty('classification');
  });

  it('is drawn last on the sheet, in its margins, and on a blank canvas on white boxes', () => {
    const sheet = {
      ...createProject({
        mode: 'planningSheet',
        paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
        now: NOW,
      }),
      classification: { level: 'NATO SECRET' as const },
    };
    const items = layoutSheetPicture(sheet, measure, fontBox).items;
    expect(textsOf(items.slice(-2)).map((t) => t.runs[0]!.text)).toEqual(['NATO SECRET', 'NATO SECRET']);
    expect(sheetMarkingPlace(sheet).margins).toEqual({ top: 8, bottom: 8 });
    const blank = {
      ...createProject({
        mode: 'blankCanvas',
        paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
        now: NOW,
      }),
      classification: { level: 'NATO SECRET' as const },
    };
    const blankItems = layoutSheetPicture(blank, measure, fontBox).items;
    expect(blankItems.slice(-4).map((i) => i.kind)).toEqual(['rect', 'text', 'rect', 'text']);
    const { classification: _c, ...unmarked } = sheet;
    const none = layoutSheetPicture(unmarked, measure, fontBox).items;
    expect(textsOf(none).some((t) => t.runs[0]!.text === 'NATO SECRET')).toBe(false);
  });
});

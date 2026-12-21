import { describe, expect, it } from 'vitest';
import type { TextMeasure } from '../canvas/render';
import { layoutSheetPicture } from '../export/pictureLayout';
import { pageSizeMm } from '../model/paper';
import type { Project } from '../model/schema';
import { createProject } from '../project/factory';
import { idMaker, NOW } from '../test/fixtures';
import { setBlockField, setBlockText } from './ops';
import { layoutBlockTexts, SHEET_LINE_HEIGHT, type BlockText } from './textFit';

/** Half an em per character, so wrapping is predictable. */
const measure: TextMeasure = (text, font) => text.length * 0.5 * font.sizePt * (25.4 / 72);
const fontBox = () => ({ ascent: 0.927, descent: 0.244 });

const sheet = (size: 'A4' | 'A3' | 'A0', orientation: 'portrait' | 'landscape') =>
  createProject({
    title: 'P',
    mode: 'planningSheet',
    paper: { kind: 'iso', size, orientation },
    now: NOW,
    newId: idMaker(),
  });
const textsOf = (p: Project) => layoutBlockTexts(p.sheet, pageSizeMm(p.paper), measure, fontBox);
const find = (p: Project, blockId: string, fieldId?: string): BlockText =>
  textsOf(p).find((x) => x.blockId === blockId && x.fieldId === fieldId)!;
const withText = (p: Project, text: string) => {
  const copy = structuredClone(p);
  setBlockText('opdracht', text)(copy);
  return copy;
};
const linesOf = (n: number) => Array.from({ length: n }, (_, i) => `regel ${i + 1}`).join('\n');

describe('text that does not fit its block', () => {
  for (const [size, orientation] of [
    ['A4', 'landscape'],
    ['A4', 'portrait'],
    ['A3', 'landscape'],
    ['A3', 'portrait'],
    ['A0', 'landscape'],
  ] as const) {
    it(`is found at the first line that is cut off (${size} ${orientation})`, () => {
      const p = sheet(size, orientation);
      const { box, sizeMm, top } = find(p, 'opdracht');
      // Letters are a little lower than their line box is high, so the last line may touch the edge.
      const letters = ((SHEET_LINE_HEIGHT + 0.927 + 0.244) / 2) * sizeMm;
      const room = Math.floor((box.y + box.h - top - letters) / (sizeMm * SHEET_LINE_HEIGHT)) + 1;
      expect(room).toBeGreaterThan(1);
      expect(find(withText(p, linesOf(room)), 'opdracht').overflow).toBe(false);
      expect(find(withText(p, linesOf(room + 1)), 'opdracht').overflow).toBe(true);
      // Empty lines at the end lose nothing.
      expect(find(withText(p, `${linesOf(room)}\n\n\n`), 'opdracht').overflow).toBe(false);
    });
  }

  it('is found when the lines come from wrapping, and is per field', () => {
    const p = sheet('A4', 'landscape');
    expect(textsOf(p).filter((x) => x.overflow)).toEqual([]);
    setBlockField('rolEffectEndstate', 'effect', 'lang verhaal '.repeat(60))(p);
    expect(textsOf(p).filter((x) => x.overflow)).toMatchObject([
      { blockId: 'rolEffectEndstate', fieldId: 'effect', labelKey: 'effect' },
    ]);
    // Every block and field with text is looked at: Opdracht, three fields, and the bottom row.
    expect(textsOf(p).length).toBeGreaterThan(10);
  });

  it('grows with the paper: what fits on A4 fits on A3 (decision 65)', () => {
    for (const n of [3, 5, 8, 20]) {
      const [a4, a3] = (['A4', 'A3'] as const).map((s) => find(withText(sheet(s, 'portrait'), linesOf(n)), 'opdracht'));
      expect(a3!.sizeMm / a4!.sizeMm).toBeCloseTo(Math.SQRT2, 1);
      if (!a4!.overflow) expect(a3!.overflow, String(n)).toBe(false);
    }
  });

  it('is what the exports cut off: they draw the same lines, clipped to the same box', () => {
    const p = withText(sheet('A4', 'landscape'), linesOf(40));
    const text = find(p, 'opdracht');
    const picture = layoutSheetPicture(p, measure, fontBox);
    const drawn = picture.items.flatMap((i) => (i.kind === 'text' && /^regel/.test(i.runs[0]!.text) ? [i] : []));
    expect(drawn.map((i) => i.runs[0]!.text)).toEqual(text.lines);
    const clip = picture.clips.find((c) => c.id === drawn[0]!.clip)!;
    expect(clip).toMatchObject(text.box);
    expect(text.overflow).toBe(true);
    expect(drawn.at(-1)!.y).toBeGreaterThan(clip.y + clip.h);
  });
});

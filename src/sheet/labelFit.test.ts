import { describe, expect, it } from 'vitest';
import { fitVerticalLabel, LABEL_LINE_HEIGHT, MINIMUM_LABEL_MM, NORMAL_LABEL_MM } from './labelFit';

// A fake measure: each character is 0.6 em wide, so width scales with the size. Easy to reason about.
const measure = (text: string, sizeMm: number) => text.length * 0.6 * sizeMm;
const STRIP = 6;

describe('fitVerticalLabel (decision 22)', () => {
  it('keeps the normal size and one line when the text fits', () => {
    const fit = fitVerticalLabel('Tijdlijn', 40, STRIP, measure);
    expect(fit).toEqual({ sizeMm: NORMAL_LABEL_MM, lines: ['Tijdlijn'], overflow: false });
  });

  it('wraps onto several lines at the normal size when the strip allows it', () => {
    // 3 mm size: each line 0.6*3 = 1.8 mm per char. 'Opgedragen deeltaken' split at 25 mm.
    const fit = fitVerticalLabel('Opgedragen deeltaken', 25, 12, measure);
    expect(fit.sizeMm).toBe(NORMAL_LABEL_MM);
    expect(fit.lines).toEqual(['Opgedragen', 'deeltaken']);
    expect(fit.overflow).toBe(false);
  });

  it('drops to the minimum size when the wrapped lines are too tall for the strip', () => {
    // Two lines at 3 mm need 2 * 3 * 1.15 = 6.9 mm, more than the 6 mm strip.
    const fit = fitVerticalLabel('Opgedragen deeltaken', 25, STRIP, measure);
    expect(fit.sizeMm).toBe(MINIMUM_LABEL_MM);
    expect(fit.lines).toEqual(['Opgedragen', 'deeltaken']);
    expect(fit.overflow).toBe(false);
    expect(fit.lines.length * fit.sizeMm * LABEL_LINE_HEIGHT).toBeLessThanOrEqual(STRIP);
  });

  it('flags the text as clipped when it does not fit even at the minimum size', () => {
    const fit = fitVerticalLabel('Een heel lange naam voor dit blok', 8, STRIP, measure);
    expect(fit.overflow).toBe(true);
    expect(fit.sizeMm).toBe(MINIMUM_LABEL_MM);
  });

  it('flags a single word that is longer than the block', () => {
    const fit = fitVerticalLabel('Onderzoeksrapportage', 10, STRIP, measure);
    expect(fit.overflow).toBe(true);
    expect(fit.lines).toEqual(['Onderzoeksrapportage']);
  });

  it('returns one empty line for an empty label', () => {
    expect(fitVerticalLabel('   ', 20, STRIP, measure).lines).toEqual(['']);
  });

  it('uses the sheet font on a canvas when one is available, else a rough estimate', () => {
    // Without a DOM (this test environment) the default measure estimates; it must still fit.
    const fit = fitVerticalLabel('Tijdlijn', 40, STRIP);
    expect(fit.overflow).toBe(false);
  });
});

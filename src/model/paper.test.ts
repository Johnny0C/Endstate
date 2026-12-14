import { describe, expect, it } from 'vitest';
import { t } from '../i18n/t';
import { checkCustomSide, ISO_SIZES, ISO_SIZES_DIALOG_ORDER, pageSizeMm, type IsoSize } from './paper';
import { PaperSchema } from './schema';

describe('ISO 216 page sizes', () => {
  const expected: Record<IsoSize, [number, number]> = {
    A0: [841, 1189],
    A1: [594, 841],
    A2: [420, 594],
    A3: [297, 420],
    A4: [210, 297],
    A5: [148, 210],
    A6: [105, 148],
  };
  it.each(ISO_SIZES)('%s portrait and landscape', (size) => {
    const [w, h] = expected[size];
    expect(pageSizeMm({ kind: 'iso', size, orientation: 'portrait' })).toEqual({ w, h });
    expect(pageSizeMm({ kind: 'iso', size, orientation: 'landscape' })).toEqual({ w: h, h: w });
  });
  it('custom sizes are used as given', () => {
    expect(pageSizeMm({ kind: 'custom', widthMm: 500, heightMm: 300 })).toEqual({ w: 500, h: 300 });
  });
  it('offers A4 and A3 first, then every other ISO size once (decision 10)', () => {
    expect(ISO_SIZES_DIALOG_ORDER.slice(0, 2)).toEqual(['A4', 'A3']);
    expect([...ISO_SIZES_DIALOG_ORDER].sort()).toEqual([...ISO_SIZES].sort());
  });
});

describe('custom size input', () => {
  it.each([
    ['10', 10],
    ['5080', 5080],
    ['297', 297],
    [' 297.5 ', 297.5],
    ['297,5', 297.5],
    [1000, 1000],
  ])('accepts %j', (input, value) => {
    expect(checkCustomSide(input)).toEqual({ ok: true, value });
  });
  it.each([
    ['9.99', 'paper.custom.range'],
    ['5080.1', 'paper.custom.range'],
    ['0', 'paper.custom.range'],
    ['', 'paper.custom.empty'],
    ['   ', 'paper.custom.empty'],
    ['abc', 'paper.custom.notNumber'],
    ['-20', 'paper.custom.notNumber'],
    ['1e3', 'paper.custom.notNumber'],
  ])('refuses %j with a clear message', (input, error) => {
    expect(checkCustomSide(input)).toEqual({ ok: false, error });
  });
  it('the range message names both limits and the reason', () => {
    expect(t('paper.custom.range')).toMatch(/10 and 5080 mm.*PDF/);
  });
  it('stored custom sizes outside 10..5080 mm are refused on load', () => {
    expect(PaperSchema.safeParse({ kind: 'custom', widthMm: 5081, heightMm: 300 }).success).toBe(false);
    expect(PaperSchema.safeParse({ kind: 'custom', widthMm: 300, heightMm: 9 }).success).toBe(false);
    expect(PaperSchema.safeParse({ kind: 'custom', widthMm: 10, heightMm: 5080 }).success).toBe(true);
    expect(PaperSchema.safeParse({ kind: 'iso', size: 'B4', orientation: 'portrait' }).success).toBe(false);
  });
});

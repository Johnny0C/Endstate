import { describe, expect, it } from 'vitest';
import { FIT_PADDING_PX, fitZoom, parseZoom, PX_PER_MM, zoomFactor } from './zoom';

describe('zoom', () => {
  it('100% is the real size at 96 dpi', () => {
    expect(PX_PER_MM * 25.4).toBeCloseTo(96);
  });
  it('fit uses the tighter side and leaves the padding free', () => {
    const page = { w: 420, h: 297 };
    const view = { w: 1000 + 2 * FIT_PADDING_PX, h: 2000 };
    expect(fitZoom(page, view) * 420 * PX_PER_MM).toBeCloseTo(1000);
  });
  it('fit stays within 1%–400% for extreme pages and views', () => {
    expect(fitZoom({ w: 5080, h: 5080 }, { w: 10, h: 10 })).toBe(0.01);
    expect(fitZoom({ w: 10, h: 10 }, { w: 5000, h: 5000 })).toBe(4);
  });
  it('presets pass through; anything unknown means fit', () => {
    expect(zoomFactor(1.5, { w: 1, h: 1 }, { w: 1, h: 1 })).toBe(1.5);
    expect(parseZoom('0.5')).toBe(0.5);
    expect(parseZoom('0.3')).toBe('fit');
    expect(parseZoom('fit')).toBe('fit');
  });
});

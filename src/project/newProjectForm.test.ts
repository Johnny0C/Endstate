import { describe, expect, it } from 'vitest';
import { initialForm, paperFromForm, withMode, withOrientation, withPaper } from './newProjectForm';
import { fractionRects } from './PaperPreview';
import { templateFor } from './factory';

describe('new-project form', () => {
  it('starts as a planning sheet on A4 landscape (the template suggests landscape)', () => {
    expect(initialForm()).toMatchObject({ mode: 'planningSheet', paper: 'A4', orientation: 'landscape' });
    expect(paperFromForm(initialForm())).toEqual({
      ok: true,
      paper: { kind: 'iso', size: 'A4', orientation: 'landscape' },
    });
  });

  it('switching to the planning sheet preselects its orientation until the user picks one', () => {
    const portrait = { ...initialForm(), orientation: 'portrait' as const };
    expect(withMode(withMode(portrait, 'blankCanvas'), 'planningSheet').orientation).toBe('landscape');
    const chosen = withOrientation(initialForm(), 'portrait');
    expect(withMode(withMode(chosen, 'blankCanvas'), 'planningSheet').orientation).toBe('portrait');
  });

  it('the blank canvas keeps the current orientation (its template suggests none)', () => {
    expect(withMode(initialForm(), 'blankCanvas').orientation).toBe('landscape');
  });

  it('switching to Custom starts from the size shown so far', () => {
    const f = withPaper(withPaper(initialForm(), 'A3'), 'custom');
    expect(f).toMatchObject({ widthMm: '420', heightMm: '297' });
    expect(paperFromForm(f)).toEqual({ ok: true, paper: { kind: 'custom', widthMm: 420, heightMm: 297 } });
  });

  it('reports each bad side with its own message', () => {
    const f = { ...withPaper(initialForm(), 'custom'), widthMm: '6000', heightMm: '' };
    expect(paperFromForm(f)).toEqual({
      ok: false,
      errors: { width: 'paper.custom.range', height: 'paper.custom.empty' },
    });
    expect(paperFromForm({ ...f, heightMm: '400' })).toEqual({
      ok: false,
      errors: { width: 'paper.custom.range' },
    });
  });

  it('accepts the limits exactly', () => {
    const f = { ...withPaper(initialForm(), 'custom'), widthMm: '10', heightMm: '5080' };
    expect(paperFromForm(f)).toEqual({ ok: true, paper: { kind: 'custom', widthMm: 10, heightMm: 5080 } });
  });
});

describe('thumbnail layout', () => {
  it('places the default blocks by their fractions', () => {
    const rects = fractionRects(templateFor('planningSheet').root, { x: 0, y: 0, w: 100, h: 100 });
    expect(rects).toHaveLength(10);
    expect(rects[0]).toEqual({ x: 0, y: 0, w: 47, h: 16 });
    expect(rects[9]!.x + rects[9]!.w).toBeCloseTo(100);
    expect(rects[9]!.y + rects[9]!.h).toBeCloseTo(100);
  });
  it('the blank canvas has no blocks', () => {
    expect(fractionRects(templateFor('blankCanvas').root, { x: 0, y: 0, w: 1, h: 1 })).toEqual([]);
  });
});

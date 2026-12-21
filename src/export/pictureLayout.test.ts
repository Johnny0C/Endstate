import { describe, expect, it } from 'vitest';
import type { TextMeasure } from '../canvas/render';
import { pageSizeMm } from '../model/paper';
import { createProject } from '../project/factory';
import { idMaker, NOW, richProject } from '../test/fixtures';
import { baseline, LINE_MM, wrapTextArea } from '../sheet/textFit';
import { ellipsize, layoutSheetPicture, PAPER, type PictureItem } from './pictureLayout';

/** 0.5 mm per character per 10 mm of font size: simple, so wrapping is predictable. */
const measure: TextMeasure = (text, font) => text.length * 0.05 * font.sizePt * (25.4 / 72);
const fontBox = () => ({ ascent: 0.9, descent: 0.25 });
const width = (s: string) => s.length;

const texts = (items: readonly PictureItem[]) =>
  items.flatMap((i) => (i.kind === 'text' ? [i.runs.map((r) => r.text).join('')] : []));

describe('text helpers', () => {
  it('places the baseline in a CSS line box', () => {
    // Line box 12.5, glyph box 11.5: half the leading (0.5) above the ascent (9).
    expect(baseline(10, 1.25, { ascent: 0.9, descent: 0.25 })).toBeCloseTo(9.5);
  });

  it('cuts text that does not fit with an ellipsis', () => {
    expect(ellipsize('Opdracht', 20, width)).toBe('Opdracht');
    expect(ellipsize('Opdracht', 5, width)).toBe('Opdr…');
    expect(ellipsize('Opdracht', 0, width)).toBe('');
  });

  it('wraps as a textarea: typed breaks, word breaks, and long words broken anywhere', () => {
    expect(wrapTextArea('aa bb cc\ndd', 5, width)).toEqual(['aa bb', 'cc', 'dd']);
    expect(wrapTextArea('abcdefgh ij', 3, width)).toEqual(['abc', 'def', 'gh', 'ij']);
    expect(wrapTextArea('', 3, width)).toEqual(['']);
  });
});

describe('layoutSheetPicture', () => {
  it('has the paper size and starts with the whole-page sketch, under the blocks', () => {
    const p = richProject();
    const pic = layoutSheetPicture(p, measure, fontBox);
    expect({ w: pic.w, h: pic.h }).toEqual(pageSizeMm(p.paper));
    expect(pic.items[0]).toMatchObject({
      kind: 'sketch',
      sketchId: p.sheet.pageSketch?.sketchId,
      x: 0,
      y: 0,
    });
    // Variant A: each block is covered with the semi-transparent paper.
    const overlays = pic.items.filter((i) => i.kind === 'rect' && i.opacity === PAPER.overlay.opacity);
    expect(overlays.length).toBeGreaterThan(5);
  });

  it('prints the labels, the block texts, the fields, the tasks and the phases', () => {
    const p = richProject();
    const all = texts(layoutSheetPicture(p, measure, fontBox).items).join(' | ');
    for (const s of [
      'Mission',
      'Beveilig brug X.',
      'Uiterlijk 1700.',
      'Rol',
      'Voorhoede',
      'Brug in eigen hand',
    ]) {
      expect(all).toContain(s);
    }
    expect(all).toContain('Verken route');
    expect(all).toContain('A-Cie');
    expect(all).toContain('Fase 1');
    expect(all).toContain('Tijdlijn');
  });

  it('draws the frames at 1:1 inside the sketch area, clipped to it, without an outline', () => {
    const p = richProject();
    const pic = layoutSheetPicture(p, measure, fontBox);
    const frame = p.sheet.frames[0]!;
    const sketch = pic.items.find((i) => i.kind === 'sketch' && i.sketchId === frame.sketchId);
    expect(sketch).toMatchObject({ w: frame.w, h: frame.h });
    const clip = pic.clips.find((c) => sketch?.kind === 'sketch' && c.id === sketch.clip);
    expect(clip).toBeDefined();
    expect(sketch?.kind === 'sketch' && sketch.x).toBeCloseTo((clip?.x ?? 0) + frame.x);
    // The only lines are the phase lines; a frame is its white paper and its sketch.
    expect(pic.items.filter((i) => i.kind === 'line')).toHaveLength(p.phases.length);
    expect(
      pic.items.filter((i) => i.kind === 'rect' && i.fill === PAPER.bg && i.clip === sketch?.clip),
    ).toHaveLength(1);
  });

  it('turns the left-strip labels to read upwards', () => {
    const p = richProject();
    const label = layoutSheetPicture(p, measure, fontBox).items.find(
      (i) => i.kind === 'text' && i.runs[0]?.text === 'Tijdlijn',
    );
    expect(label).toMatchObject({ rotate: -90, anchor: 'middle' });
  });

  it('leaves out the rows of tasks that do not fit, as on screen', () => {
    const p = richProject();
    const template = p.tasks[0]!;
    for (let i = 0; i < 60; i++) p.tasks.push({ ...template, id: `task-${i}`, name: `Taak ${i}` });
    const all = texts(layoutSheetPicture(p, measure, fontBox).items);
    expect(all).toContain('Taak 0');
    expect(all).not.toContain('Taak 59');
    // No mark that says how many are missing: that is the editor's.
    expect(all.some((s) => /left out|not on/i.test(s))).toBe(false);
  });

  it('draws the phase lines dotted, from the Tijdlijn down', () => {
    const p = richProject();
    const lines = layoutSheetPicture(p, measure, fontBox).items.filter(
      (i) => i.kind === 'line' && i.dash === 'dotted',
    );
    expect(lines).toHaveLength(p.phases.length);
    expect(lines.every((l) => l.kind === 'line' && l.color === PAPER.phase && l.widthMm === LINE_MM)).toBe(
      true,
    );
  });

  it('a blank canvas is the page sketch with its frames, without blocks or borders', () => {
    const id = idMaker();
    const p = createProject({
      mode: 'blankCanvas',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
      title: 'Leeg',
      now: NOW,
      newId: id,
    });
    const pic = layoutSheetPicture(p, measure, fontBox);
    expect(pic.items.filter((i) => i.kind === 'rect' && i.fill === PAPER.ink)).toHaveLength(0);
    expect(pic.items[0]).toMatchObject({ kind: 'sketch', w: 210, h: 297 });
  });
});

describe('empty clips', () => {
  it('leaves out what is clipped to a box of no size (a phase column too narrow for its text)', () => {
    const p = richProject();
    // Two lines almost on top of each other: the second phase's column has no room.
    p.phases[0]!.lineAt = 0.5;
    p.phases[1]!.lineAt = 0.501;
    const pic = layoutSheetPicture(p, measure, fontBox);
    expect(pic.clips.every((c) => c.w > 0 && c.h > 0)).toBe(true);
    const ids = new Set(pic.clips.map((c) => c.id));
    expect(pic.items.every((i) => i.clip === undefined || ids.has(i.clip))).toBe(true);
    expect(texts(pic.items)).not.toContain('Fase 2');
  });
});

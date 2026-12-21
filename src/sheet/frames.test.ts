// Frame geometry and the frame/page-sketch edits (plan stage 2.5).
import { describe, expect, it } from 'vitest';
import { projectIntegrityIssues as checkIntegrity } from '../model/integrity';
import { pageSizeMm } from '../model/paper';
import { ProjectSchema } from '../model/schema';
import { createProject } from '../project/factory';
import { createProjectStore } from '../project/store';
import { idMaker } from '../test/fixtures';
import {
  copyFrameRect,
  copySketchName,
  DEFAULT_FRAME_MM,
  isClipped,
  MIN_FRAME_MM,
  moveFrame,
  newFrameRect,
  nextSketchName,
  resizeFrame,
  sketchAreaRect,
  visibleFrameRect,
} from './frames';
import { addFrame, addPageSketch, deleteSketch, setFrameRect, setSplitSizes } from './ops';

const area = { w: 200, h: 100 };
const valid = (p: unknown) => ProjectSchema.safeParse(p).success;
const id = idMaker();
const F1 = id();
const S1 = id();
const P1 = id();
const P2 = id();

describe('new frame placement', () => {
  const D = DEFAULT_FRAME_MM;
  it('takes the first free place, from left to right and then down', () => {
    const wide = { w: 320, h: 160 };
    const frames: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < 5; i++) frames.push(newFrameRect(wide, frames));
    expect(frames.map((f) => [f.x, f.y])).toEqual([[0, 0], [105, 0], [210, 0], [0, 75], [105, 75]]); // prettier-ignore
    expect(frames.every((f) => f.w === D.w && f.h === D.h)).toBe(true);
    // A place that comes free is used again; a frame in the middle is kept clear.
    expect(newFrameRect(wide, frames.filter((_, i) => i !== 1))).toEqual({ x: 105, y: 0, ...D });
    expect(newFrameRect(wide, [{ x: 60, y: 10, ...D }])).toEqual({ x: 165, y: 0, ...D });
  });
  it('cascades from the top-left when no place is free', () => {
    const small = { w: 150, h: 100 };
    expect(newFrameRect(small, [{ x: 0, y: 0, ...D }, { x: 20, y: 20, ...D }])).toEqual({ x: 10, y: 10, ...D }); // prettier-ignore
  });
  it('stays inside the area when the cascade would push it out', () => {
    const r = newFrameRect(area, Array.from({ length: 20 }, () => ({ x: 0, y: 0, ...area })));
    expect(r.x + r.w).toBeLessThanOrEqual(area.w);
    expect(r.y + r.h).toBeLessThanOrEqual(area.h);
  });
  it('shrinks to a small area, but never below the minimum', () => {
    expect(newFrameRect({ w: 40, h: 30 }, [])).toEqual({ x: 0, y: 0, w: 40, h: 30 });
    const tiny = newFrameRect({ w: 4, h: 4 }, []);
    expect([tiny.w, tiny.h]).toEqual([MIN_FRAME_MM, MIN_FRAME_MM]);
    expect(isClipped(tiny, { w: 4, h: 4 })).toBe(true);
  });
});

describe('where a copy of a sketch goes', () => {
  const size = { w: 50, h: 40 };
  it('cascades from the original, past frames already there', () => {
    const from = { x: 10, y: 10, ...size };
    expect(copyFrameRect(area, size, from, [from])).toEqual({ x: 15, y: 15, ...size });
    expect(copyFrameRect(area, size, from, [from, { x: 15, y: 15, ...size }])).toEqual({
      x: 20,
      y: 20,
      ...size,
    });
  });
  it('stays inside the area, and keeps the size (1:1) when it is bigger, so it is clipped', () => {
    const corner = { x: 150, y: 60, ...size };
    expect(isClipped(copyFrameRect(area, size, corner, [corner]), area)).toBe(false);
    const page = copyFrameRect(area, { w: 420, h: 297 }, undefined, []);
    expect(page).toEqual({ x: 0, y: 0, w: 420, h: 297 });
    expect(isClipped(page, area)).toBe(true);
  });
  it('gives the copy a name of its own', () => {
    expect(copySketchName([{ name: 'A' }], 'A')).toBe('A copy');
    expect(copySketchName([{ name: 'A' }, { name: 'A copy' }], 'A')).toBe('A copy 2');
  });
});

describe('clipping', () => {
  it('flags any part outside the area, and ignores rounding', () => {
    expect(isClipped({ x: 0, y: 0, w: 200, h: 100 }, area)).toBe(false);
    expect(isClipped({ x: 0, y: 0, w: 200.004, h: 100 }, area)).toBe(false);
    expect(isClipped({ x: 150, y: 0, w: 60, h: 10 }, area)).toBe(true);
    expect(isClipped({ x: -1, y: 0, w: 10, h: 10 }, area)).toBe(true);
    expect(isClipped({ x: 0, y: 95, w: 10, h: 10 }, area)).toBe(true);
  });

  it('a divider drag that shrinks the area clips frames without moving them', () => {
    const p = createProject({
      mode: 'planningSheet',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
    });
    const before = sketchAreaRect(p)!;
    const store = createProjectStore(p);
    store.commit(addFrame({ frameId: F1, sketchId: S1 }, 'S', { x: 0, y: before.h - 30, w: 50, h: 30 }));
    expect(isClipped(store.getState().sheet.frames[0]!, before)).toBe(false);
    // Give the sketch-area row its minimum share: the area gets shorter.
    const rows = store.getState().sheet.template.root;
    if (rows?.type !== 'split') throw new Error('expected a split');
    const sizes = rows.sizes;
    const i = rows.children.findIndex((c) => c.type === 'block' && c.kind === 'sketchArea');
    const next = [...sizes];
    next[i] = sizes[i]! / 2;
    next[0] = sizes[0]! + sizes[i]! / 2;
    store.commit(setSplitSizes(rows.id, next));
    const after = sketchAreaRect(store.getState())!;
    const frame = store.getState().sheet.frames[0]!;
    expect(after.h).toBeLessThan(before.h);
    expect(frame).toMatchObject({ x: 0, y: before.h - 30, w: 50, h: 30 });
    expect(isClipped(frame, after)).toBe(true);
  });
});

describe('moving', () => {
  const f = { x: 10, y: 10, w: 50, h: 20 };
  it('moves by the drag and stops at the area edges', () => {
    expect(moveFrame(f, 5, -3, area)).toEqual({ ...f, x: 15, y: 7 });
    expect(moveFrame(f, -100, -100, area)).toEqual({ ...f, x: 0, y: 0 });
    expect(moveFrame(f, 1000, 1000, area)).toEqual({ ...f, x: 150, y: 80 });
  });
  it('lets a clipped frame stay put or move inwards, never further out', () => {
    const out = { x: 180, y: 90, w: 50, h: 20 };
    expect(moveFrame(out, 0, 0, area)).toEqual(out);
    expect(moveFrame(out, 5, 5, area)).toEqual(out);
    expect(moveFrame(out, -40, -15, area)).toEqual({ ...out, x: 140, y: 75 });
  });
  it('a frame larger than the area can only stay at or move to 0', () => {
    const big = { x: 0, y: 0, w: 300, h: 20 };
    expect(moveFrame(big, 10, 0, area).x).toBe(0);
  });
});

describe('resizing with handles', () => {
  const f = { x: 10, y: 10, w: 50, h: 20 };
  it('east and south grow and shrink, keeping the minimum and the area edge', () => {
    expect(resizeFrame(f, 'se', 10, 5, area)).toEqual({ x: 10, y: 10, w: 60, h: 25 });
    expect(resizeFrame(f, 'e', -100, 0, area).w).toBe(MIN_FRAME_MM);
    expect(resizeFrame(f, 'se', 1000, 1000, area)).toEqual({ x: 10, y: 10, w: 190, h: 90 });
  });
  it('west and north move the edge and keep the opposite edge in place', () => {
    expect(resizeFrame(f, 'nw', -5, -5, area)).toEqual({ x: 5, y: 5, w: 55, h: 25 });
    expect(resizeFrame(f, 'w', -100, 0, area)).toEqual({ x: 0, y: 10, w: 60, h: 20 });
    const shrunk = resizeFrame(f, 'n', 0, 100, area);
    expect(shrunk.h).toBe(MIN_FRAME_MM);
    expect(shrunk.y + shrunk.h).toBe(30);
  });
  it('edge handles change one direction only', () => {
    expect(resizeFrame(f, 'n', 7, -2, area)).toEqual({ x: 10, y: 8, w: 50, h: 22 });
    expect(resizeFrame(f, 'e', 3, 9, area)).toEqual({ x: 10, y: 10, w: 53, h: 20 });
  });
  it('a clipped edge can come back in but not go further out', () => {
    const out = { x: 170, y: 0, w: 50, h: 20 };
    expect(resizeFrame(out, 'e', 10, 0, area).w).toBe(50);
    expect(resizeFrame(out, 'e', -30, 0, area).w).toBe(20);
  });
});

describe('frame and page-sketch edits', () => {
  const a4 = { kind: 'iso', size: 'A4', orientation: 'portrait' } as const;

  it('adding a frame adds its sketch at the frame size with no layers, as one undo step', () => {
    const store = createProjectStore(createProject({ mode: 'planningSheet', paper: a4 }));
    expect(
      store.commit(addFrame({ frameId: F1, sketchId: S1 }, 'Sketch 1', { x: 5, y: 6, w: 80, h: 40 })),
    ).toBe(true);
    const s = store.getState();
    expect(s.sheet.frames).toEqual([{ id: F1, sketchId: S1, x: 5, y: 6, w: 80, h: 40 }]);
    expect(s.sketches[0]).toMatchObject({
      id: S1,
      name: 'Sketch 1',
      widthMm: 80,
      heightMm: 40,
      layerTree: [],
    });
    expect(valid(s) && checkIntegrity(s).length === 0).toBe(true);
    store.undo();
    expect(store.getState().sketches).toEqual([]);
    expect(store.getState().sheet.frames).toEqual([]);
  });

  it('resizing a frame resizes its sketch (1:1)', () => {
    const store = createProjectStore(createProject({ mode: 'planningSheet', paper: a4 }));
    store.commit(addFrame({ frameId: F1, sketchId: S1 }, 'S', { x: 0, y: 0, w: 80, h: 40 }));
    store.commit(
      setFrameRect(F1, resizeFrame(store.getState().sheet.frames[0]!, 'se', 20, 10, { w: 999, h: 999 })),
    );
    expect(store.getState().sketches[0]).toMatchObject({ widthMm: 100, heightMm: 50 });
    expect(checkIntegrity(store.getState())).toEqual([]);
  });

  it('a blank canvas’s sketch area is the whole page, and extra sketches go there as frames', () => {
    const store = createProjectStore(createProject({ mode: 'blankCanvas', paper: a4 }));
    const page = pageSizeMm(a4);
    expect(sketchAreaRect(store.getState())).toEqual({ x: 0, y: 0, w: page.w, h: page.h });
    expect(store.commit(addFrame({ frameId: F1, sketchId: S1 }, 'S', { x: 0, y: 0, w: 80, h: 40 }))).toBe(
      true,
    );
    expect(store.getState().sheet.frames).toHaveLength(1);
    // Each extra sketch has its own 10-layer limit (decision 21); the page sketch stays.
    expect(store.getState().sheet.pageSketch).toBeDefined();
    expect(checkIntegrity(store.getState())).toEqual([]);
    store.commit(setFrameRect(F1, { x: 10 }));
    expect(store.getState().sheet.frames[0]?.x).toBe(10);
    store.undo();
    expect(store.getState().sheet.frames[0]?.x).toBe(0);
  });

  it('a whole-page sketch is the paper size, added once, and removed by deleting it', () => {
    const store = createProjectStore(createProject({ mode: 'planningSheet', paper: a4 }));
    store.commit(addPageSketch(P1, 'Page'));
    expect(store.commit(addPageSketch(P2, 'Again'))).toBe(false);
    const s = store.getState();
    expect(s.sheet.pageSketch).toEqual({ sketchId: P1 });
    expect(s.sketches[0]).toMatchObject({ widthMm: pageSizeMm(a4).w, heightMm: pageSizeMm(a4).h });
    expect(checkIntegrity(s)).toEqual([]);
    store.commit(deleteSketch(P1));
    expect(store.getState().sheet.pageSketch).toBeUndefined();
    expect(store.getState().sketches).toEqual([]);
  });
});

describe('the part of a frame the sheet shows', () => {
  const area = { x: 16, y: 80, w: 180, h: 100 };
  it('is the whole frame, in mm on the page, when it fits', () => {
    expect(visibleFrameRect({ x: 10, y: 5, w: 100, h: 70 }, area)).toEqual({ x: 26, y: 85, w: 100, h: 70 });
  });
  it('is cut off at the edges of the area', () => {
    expect(visibleFrameRect({ x: -10, y: 60, w: 100, h: 70 }, area)).toEqual({ x: 16, y: 140, w: 90, h: 40 });
  });
  it('is nothing for a frame outside the area', () => {
    expect(visibleFrameRect({ x: 180, y: 0, w: 50, h: 50 }, area)).toBeUndefined();
  });
});

describe('sketch names', () => {
  it('takes the lowest free number', () => {
    expect(nextSketchName([])).toBe('Sketch 1');
    expect(nextSketchName([{ name: 'Sketch 1' }, { name: 'Sketch 3' }])).toBe('Sketch 2');
  });
});

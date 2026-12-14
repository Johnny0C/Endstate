// Sheet edits: each keeps the project valid and is one undo step.
import { describe, expect, it } from 'vitest';
import { ProjectSchema } from '../model/schema';
import { createProject } from '../project/factory';
import { createProjectStore } from '../project/store';
import { NOW, idMaker, richProject } from '../test/fixtures';
import {
  canDeleteSketch,
  deleteSketch,
  renameSketch,
  setBlockField,
  setBlockText,
  setFrameRect,
  setLabel,
  setSplitSizes,
} from './ops';

const valid = (p: unknown) => ProjectSchema.safeParse(p).success;

describe('sheet edits', () => {
  it('text, fields, labels and divider sizes change and undo as single steps', () => {
    const store = createProjectStore(richProject(), { now: () => NOW });
    store.commit(setBlockText('opdracht', 'Neem brug Y.'));
    store.commit(setBlockField('rolEffectEndstate', 'effect', 'Blokkeren'));
    store.commit(setLabel('tijdlijn', 'Timeline'));
    store.commit(setSplitSizes('header', [0.3, 0.7]));
    const s = store.getState();
    expect(s.sheet.blocks.opdracht).toEqual({ kind: 'text', text: 'Neem brug Y.' });
    expect(s.sheet.blocks.rolEffectEndstate).toMatchObject({ fields: { effect: 'Blokkeren' } });
    expect(s.sheet.labels.tijdlijn).toBe('Timeline');
    expect(s.sheet.splitSizes.header).toEqual([0.3, 0.7]);
    expect(valid(s)).toBe(true);
    for (let i = 0; i < 4; i++) store.undo();
    expect(store.getState().sheet).toEqual(richProject().sheet);
  });

  it('ignores unknown blocks, fields and labels instead of adding them', () => {
    const store = createProjectStore(richProject());
    expect(store.commit(setBlockText('nope', 'x'))).toBe(false);
    expect(store.commit(setBlockText('rolEffectEndstate', 'x'))).toBe(false);
    expect(store.commit(setBlockField('rolEffectEndstate', 'nope', 'x'))).toBe(false);
    expect(store.commit(setLabel('nope', 'x'))).toBe(false);
  });

  it('a divider drag of many previews is one undo step', () => {
    const store = createProjectStore(richProject());
    store.preview(setSplitSizes('rows', [0.25, 0.1, 0.35, 0.15, 0.15]));
    store.preview(setSplitSizes('rows', [0.3, 0.1, 0.3, 0.15, 0.15]));
    store.endGesture();
    expect(store.getState().sheet.splitSizes.rows).toEqual([0.3, 0.1, 0.3, 0.15, 0.15]);
    store.undo();
    expect(store.getState().sheet.splitSizes.rows).toEqual([0.2, 0.1, 0.4, 0.15, 0.15]);
    expect(store.canUndo()).toBe(false);
  });
});

describe('sketches', () => {
  it('renames a sketch', () => {
    const p = richProject();
    const store = createProjectStore(p);
    store.commit(renameSketch(p.sketches[0]!.id, 'Uitgangssituatie'));
    expect(store.getState().sketches[0]!.name).toBe('Uitgangssituatie');
  });

  it('deleting a framed sketch removes its frame and unlinks tasks and timeline entries', () => {
    const p = richProject();
    const id = p.sketches[0]!.id;
    const store = createProjectStore(p);
    store.commit(deleteSketch(id));
    const s = store.getState();
    expect(s.sketches.map((x) => x.id)).not.toContain(id);
    expect(s.sheet.frames).toEqual([]);
    expect(s.tasks[0]!.sketchId).toBeUndefined();
    expect(s.timeline.entries.some((e) => e.sketchId === id)).toBe(false);
    expect(valid(s)).toBe(true);
    store.undo();
    expect(store.getState()).toEqual({ ...p, modifiedAt: store.getState().modifiedAt });
  });

  it('deleting a planning sheet’s page sketch removes the page-sketch slot', () => {
    const p = richProject();
    const store = createProjectStore(p);
    store.commit(deleteSketch(p.sheet.pageSketch!.sketchId));
    expect(store.getState().sheet.pageSketch).toBeUndefined();
    expect(valid(store.getState())).toBe(true);
  });

  it('a blank canvas’s page sketch cannot be deleted', () => {
    const p = createProject({
      mode: 'blankCanvas',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
      now: NOW,
      newId: idMaker(),
    });
    const id = p.sheet.pageSketch!.sketchId;
    expect(canDeleteSketch(p, id)).toBe(false);
    const store = createProjectStore(p);
    expect(store.commit(deleteSketch(id))).toBe(false);
    expect(store.getState().sketches).toHaveLength(1);
  });
});

describe('frames', () => {
  it('moving and resizing a frame resizes its sketch’s page at 1:1', () => {
    const p = richProject();
    const frame = p.sheet.frames[0]!;
    const store = createProjectStore(p);
    store.commit(setFrameRect(frame.id, { x: 20, w: 150, h: 60 }));
    const s = store.getState();
    expect(s.sheet.frames[0]).toMatchObject({ x: 20, y: 5, w: 150, h: 60 });
    expect(s.sketches.find((x) => x.id === frame.sketchId)).toMatchObject({ widthMm: 150, heightMm: 60 });
    expect(valid(s)).toBe(true);
  });
});

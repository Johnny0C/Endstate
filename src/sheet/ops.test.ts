// Sheet edits: each keeps the project valid and is one undo step.
import { describe, expect, it } from 'vitest';
import { allLayers } from '../layers/tree';
import { uuidv7 } from '../model/ids';
import { ProjectSchema, type LayerNode, type Sketch } from '../model/schema';
import { createProject } from '../project/factory';
import { createProjectStore } from '../project/store';
import { NOW, idMaker, richProject } from '../test/fixtures';
import {
  canDeleteSketch,
  deleteSketch,
  duplicateSketch,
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

describe('duplicating a sketch', () => {
  const ids = { frameId: uuidv7(), sketchId: uuidv7() };
  const everyId = (s: Sketch) => {
    const nodes = (tree: LayerNode[]): string[] =>
      tree.flatMap((n) => [n.id, ...(n.kind === 'folder' ? nodes(n.children) : [])]);
    return [s.id, ...nodes(s.layerTree), ...s.objects.map((o) => o.id)];
  };
  /** The sketch without its ids: layers refer to objects by position, objects to layers by name. */
  const shape = (s: Sketch) => {
    const strip = (tree: LayerNode[]): unknown[] =>
      tree.map((n) =>
        n.kind === 'folder'
          ? { ...n, id: 0, children: strip(n.children) }
          : { ...n, id: 0, objectIds: n.objectIds.map((id) => s.objects.findIndex((o) => o.id === id)) },
      );
    const names = new Map(allLayers(s.layerTree).map((l) => [l.id, l.name]));
    return {
      ...s,
      id: 0,
      name: '',
      layerTree: strip(s.layerTree),
      objects: s.objects.map((o) => ({ ...o, id: 0, layerId: o.layerId && names.get(o.layerId) })),
    };
  };

  it('copies folders, layers and objects with new ids into a new frame, as one undo step', () => {
    const p = richProject();
    const original = p.sketches[0]!;
    const store = createProjectStore(p);
    expect(store.commit(duplicateSketch(original.id, ids, 'Copy', { x: 8, y: 9 }))).toBe(true);
    const s = store.getState();
    const copy = s.sketches[1]!;
    expect(valid(s)).toBe(true);
    expect(copy).toMatchObject({ id: ids.sketchId, name: 'Copy' });
    expect(original.objects.length).toBeGreaterThan(0);
    expect(shape(copy)).toEqual(shape(original));
    const old = new Set(everyId(original));
    expect(everyId(copy).filter((id) => old.has(id))).toEqual([]);
    expect(s.sheet.frames.at(-1)).toEqual({
      id: ids.frameId,
      sketchId: ids.sketchId,
      x: 8,
      y: 9,
      w: original.widthMm,
      h: original.heightMm,
    });
    // Tasks and timeline entries keep pointing at the original, which did not change.
    expect(s.sketches[0]).toBe(original);
    expect(s.tasks).toEqual(p.tasks);
    store.undo();
    expect(store.getState().sketches).toEqual(p.sketches);
    expect(store.getState().sheet.frames).toEqual(p.sheet.frames);
  });

  it('a copy of the whole-page sketch becomes a frame; an unknown sketch changes nothing', () => {
    const p = richProject();
    const store = createProjectStore(p);
    const pageId = p.sheet.pageSketch!.sketchId;
    store.commit(duplicateSketch(pageId, ids, 'Copy', { x: 0, y: 0 }));
    expect(store.getState().sheet.pageSketch).toEqual({ sketchId: pageId });
    expect(store.getState().sheet.frames.at(-1)).toMatchObject({ sketchId: ids.sketchId, w: 420, h: 297 });
    expect(valid(store.getState())).toBe(true);
    expect(store.commit(duplicateSketch(uuidv7(), ids, 'x', { x: 0, y: 0 }))).toBe(false);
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

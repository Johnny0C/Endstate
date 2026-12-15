// The layer tree (tree.ts) and its recipes (ops.ts): every change must leave a valid project.
import { describe, expect, it } from 'vitest';
import { drawOrder } from '../canvas/render';
import { selectableObjects } from '../canvas/selection';
import { ProjectSchema, type LayerNode, type Project } from '../model/schema';
import { createProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { addFolder, addLayer, deleteNode, duplicateLayer, moveNode, moveObjectsToLayer, patchNode } from './ops';
import { allLayers, contentsOf, dropPlace, freeName, locate, placeForNew, stepPlace, visibleRows } from './tree';
import { uuidv7 } from '../model/ids';

const TOP = { parentId: undefined, beforeId: undefined };

/** Fixture: folder "Eigen troepen" [layer "Eenheden" (1 object)], layer "Notities" (2), base (2). */
function setup() {
  const store = createProjectStore(richProject());
  const sketch = () => store.getState().sketches[0]!;
  const [folder, notes] = sketch().layerTree as [Extract<LayerNode, { kind: 'folder' }>, LayerNode];
  return { store, sketch, sid: sketch().id, folder, units: folder.children[0]!, notes };
}
const valid = (p: Project) => ProjectSchema.safeParse(p).success;
/** "Folder[Layer] Layer" */
const shape = (nodes: readonly LayerNode[]): string =>
  nodes.map((n) => (n.kind === 'folder' ? `${n.name}[${shape(n.children)}]` : n.name)).join(' ');

describe('adding', () => {
  it('puts a new layer above the current one, on top inside the current folder, or on top', () => {
    const { store, sketch, sid, folder, notes } = setup();
    const tree = sketch().layerTree;
    store.commit(addLayer(sid, uuidv7(), 'A', placeForNew(tree, notes.id)));
    store.commit(addLayer(sid, uuidv7(), 'B', placeForNew(tree, folder.id)));
    store.commit(addFolder(sid, uuidv7(), 'F', placeForNew(tree, undefined)));
    expect(shape(sketch().layerTree)).toBe('F[] Eigen troepen[B Eenheden] A Notities');
    expect(valid(store.getState())).toBe(true);
  });

  it('refuses an 11th layer, also as a duplicate; folders are unlimited', () => {
    const { store, sketch, sid, notes } = setup();
    for (let i = 0; i < 8; i++) expect(store.commit(addLayer(sid, uuidv7(), `L${i}`, TOP))).toBe(true);
    expect(store.commit(addLayer(sid, uuidv7(), 'too many', TOP))).toBe(false);
    expect(store.commit(duplicateLayer(sid, notes.id, uuidv7(), 'copy'))).toBe(false);
    for (let i = 0; i < 12; i++) expect(store.commit(addFolder(sid, uuidv7(), `F${i}`, TOP))).toBe(true);
    expect(allLayers(sketch().layerTree)).toHaveLength(10);
    expect(valid(store.getState())).toBe(true);
  });

  it('picks the first free name', () => {
    const { store, sketch, sid } = setup();
    const name = () => freeName(sketch().layerTree, 'layer', (n) => `Layer ${n}`);
    expect(name()).toBe('Layer 3');
    store.commit(addLayer(sid, uuidv7(), 'Layer 4', TOP));
    expect(name()).toBe('Layer 5');
  });
});

describe('settings', () => {
  it('sets a tag colour and takes it away; ignores settings a node does not have', () => {
    const { store, sid, notes, folder } = setup();
    const node = (id: string) => locate(store.getState().sketches[0]!.layerTree, id)!.node;
    store.commit(patchNode(sid, notes.id, { color: '#D00000', opacity: 0.25 }));
    expect(node(notes.id)).toMatchObject({ color: '#D00000', opacity: 0.25 });
    expect(valid(store.getState())).toBe(true);
    store.commit(patchNode(sid, notes.id, { color: null }));
    expect('color' in node(notes.id)).toBe(false);
    expect(store.commit(patchNode(sid, folder.id, { color: '#D00000', opacity: 0.5 }))).toBe(false);
  });

  it('a hidden or locked folder covers the layers in it', () => {
    const { store, sketch, sid, folder, units } = setup();
    const groups = () => drawOrder(sketch()).map((g) => g.key);
    expect(groups()).toContain(units.id);
    store.commit(patchNode(sid, folder.id, { visible: false }));
    expect(groups()).not.toContain(units.id);
    expect(visibleRows(sketch().layerTree)[1]).toMatchObject({ depth: 1, hiddenByFolder: true });
    store.commit(patchNode(sid, folder.id, { visible: true, locked: true }));
    expect(groups()).toContain(units.id);
    expect(selectableObjects(sketch()).some((o) => o.layerId === units.id)).toBe(false);
    store.commit(patchNode(sid, folder.id, { expanded: false }));
    expect(visibleRows(sketch().layerTree)).toHaveLength(2);
  });
});

describe('moving', () => {
  it('steps into and out of an expanded folder, one row at a time, and stops at the ends', () => {
    const { store, sketch, sid, notes, folder } = setup();
    const seen: string[] = [];
    const step = (dir: 'up' | 'down') => {
      const place = stepPlace(sketch().layerTree, notes.id, dir);
      if (place) store.commit(moveNode(sid, notes.id, place));
      seen.push(shape(sketch().layerTree));
      return place !== undefined;
    };
    step('up');
    step('up');
    step('up');
    expect(seen).toEqual([
      'Eigen troepen[Eenheden Notities]',
      'Eigen troepen[Notities Eenheden]',
      'Notities Eigen troepen[Eenheden]',
    ]);
    expect(step('up')).toBe(false);
    step('down');
    step('down');
    step('down');
    expect(seen.at(-1)).toBe('Eigen troepen[Eenheden] Notities');
    expect(step('down')).toBe(false);
    // Past a collapsed folder, not into it.
    store.commit(patchNode(sid, folder.id, { expanded: false }));
    step('up');
    expect(seen.at(-1)).toBe('Notities Eigen troepen[Eenheden]');
    expect(valid(store.getState())).toBe(true);
  });

  it('drops before, after and into; a folder never goes into itself', () => {
    const { store, sketch, sid, folder, units, notes } = setup();
    const tree = () => sketch().layerTree;
    const drop = (id: string, on: string, zone: 'before' | 'inside' | 'after') => {
      const place = dropPlace(tree(), id, on, zone);
      return place !== undefined && store.commit(moveNode(sid, id, place));
    };
    expect(drop(folder.id, units.id, 'before')).toBe(false);
    expect(drop(folder.id, folder.id, 'inside')).toBe(false);
    expect(store.commit(moveNode(sid, folder.id, { parentId: folder.id, beforeId: undefined }))).toBe(false);
    expect(drop(folder.id, notes.id, 'before')).toBe(false); // already there: no undo step
    expect(drop(units.id, notes.id, 'after')).toBe(true);
    expect(shape(tree())).toBe('Eigen troepen[] Notities Eenheden');
    expect(drop(notes.id, folder.id, 'after')).toBe(true); // an expanded folder: inside it
    expect(shape(tree())).toBe('Eigen troepen[Notities] Eenheden');
    store.commit(patchNode(sid, folder.id, { expanded: false }));
    expect(drop(units.id, folder.id, 'inside')).toBe(true); // opens the folder
    expect(tree()[0]).toMatchObject({ expanded: true });
    expect(shape(tree())).toBe('Eigen troepen[Eenheden Notities]');
    expect(valid(store.getState())).toBe(true);
  });
});

describe('duplicating and deleting', () => {
  it('copies a layer with its objects, with new ids, above the original', () => {
    const { store, sketch, sid, notes } = setup();
    const id = uuidv7();
    const before = sketch().objects.length;
    store.commit(duplicateLayer(sid, notes.id, id, 'Notities copy'));
    expect(shape(sketch().layerTree)).toBe('Eigen troepen[Eenheden] Notities copy Notities');
    expect(sketch().objects).toHaveLength(before + 2);
    const copy = locate(sketch().layerTree, id)!.node;
    expect(copy).toMatchObject({ opacity: 0.6 });
    expect(valid(store.getState())).toBe(true);
  });

  it('deletes a folder with its layers and objects; one undo brings everything back', () => {
    const { store, sketch, sid, folder, units } = setup();
    const before = sketch();
    expect(contentsOf(folder)).toEqual({ layers: 1, objects: 1 });
    store.commit(deleteNode(sid, folder.id));
    expect(shape(sketch().layerTree)).toBe('Notities');
    expect(sketch().objects.some((o) => o.layerId === units.id)).toBe(false);
    expect(sketch().objects).toHaveLength(before.objects.length - 1);
    expect(valid(store.getState())).toBe(true);
    store.undo();
    expect(sketch()).toEqual(before);
  });
});

describe('moving objects to a layer', () => {
  it('puts them on top, in their old order, and leaves those already there', () => {
    const { store, sketch, sid, units, notes } = setup();
    const onLayer = (id: string) => {
      const n = locate(sketch().layerTree, id)!.node;
      return n.kind === 'layer' ? n.objectIds : [];
    };
    const base = sketch().objects.filter((o) => o.layerId === undefined).map((o) => o.id);
    const there = onLayer(notes.id);
    const unit = onLayer(units.id)[0]!;
    // Given in reverse: the z-order (base first) decides, not the order of picking.
    store.commit(moveObjectsToLayer(sid, [unit, there[0]!, ...[...base].reverse()], notes.id));
    expect(onLayer(notes.id)).toEqual([...there, ...base, unit]);
    expect(onLayer(units.id)).toEqual([]);
    expect(valid(store.getState())).toBe(true);
  });

  it('moves to the top of the base level; a missing layer changes nothing', () => {
    const { store, sketch, sid, units } = setup();
    const unit = sketch().objects.find((o) => o.layerId === units.id)!.id;
    expect(store.commit(moveObjectsToLayer(sid, [unit], uuidv7()))).toBe(false);
    store.commit(moveObjectsToLayer(sid, [unit], undefined));
    expect(drawOrder(sketch())[0]!.objects.at(-1)!.id).toBe(unit);
    expect(valid(store.getState())).toBe(true);
  });
});

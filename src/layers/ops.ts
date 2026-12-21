// Changes to a sketch's layers and folders, as store recipes (plan 3, stage 3.5). Each recipe is one
// undo step. Recipes that cannot be done (over the layer limit, a folder into itself) change nothing,
// so `commit` returns false.
import { current, type Draft } from 'immer';
import { attachedTo, reattached } from '../canvas/attach';
import { removeIds } from '../canvas/objectOps';
import { uuidv7 } from '../model/ids';
import { countLayers, MAX_LAYERS_PER_SKETCH } from '../model/integrity';
import type { Folder, Layer, LayerNode, Project, Sketch } from '../model/schema';
import type { Recipe } from '../project/store';
import { allLayers, canPlace, locate, stackOrder, type Place } from './tree';

type Nodes = Draft<LayerNode>[];

const onSketch =
  (sketchId: string, change: (sketch: Draft<Sketch>) => void): Recipe =>
  (draft: Draft<Project>) => {
    const sketch = draft.sketches.find((s) => s.id === sketchId);
    if (sketch) change(sketch);
  };

export const layerLimitReached = (sketch: Sketch) => countLayers(sketch.layerTree) >= MAX_LAYERS_PER_SKETCH;

/** Puts a node at a place and opens the folder it goes into, so the result can be seen. */
function insert(tree: Nodes, node: Draft<LayerNode>, { parentId, beforeId }: Place) {
  let list = tree;
  if (parentId !== undefined) {
    const parent = locate(tree, parentId)?.node as Draft<LayerNode> | undefined;
    if (parent?.kind !== 'folder') return;
    if (!parent.expanded) parent.expanded = true;
    list = parent.children;
  }
  const i = beforeId === undefined ? -1 : list.findIndex((n) => n.id === beforeId);
  list.splice(i < 0 ? list.length : i, 0, node);
}

/** Adds an empty layer; changes nothing when the sketch already has 10 (decision 2). */
export function addLayer(sketchId: string, id: string, name: string, place: Place): Recipe {
  return onSketch(sketchId, (sketch) => {
    if (layerLimitReached(sketch)) return;
    const layer: Layer = { kind: 'layer', id, name, visible: true, locked: false, opacity: 1, objectIds: [] };
    insert(sketch.layerTree, layer, place);
  });
}

/** Adds an empty folder. Folders are unlimited and do not count (decision 2). */
export function addFolder(sketchId: string, id: string, name: string, place: Place): Recipe {
  return onSketch(sketchId, (sketch) => {
    const folder: Folder = { kind: 'folder', id, name, expanded: true, visible: true, locked: false, children: [] };
    insert(sketch.layerTree, folder, place);
  });
}

export interface NodePatch {
  name?: string;
  visible?: boolean;
  locked?: boolean;
  /** Folders only. */
  expanded?: boolean;
  /** Layers only. */
  opacity?: number;
  /** Layers only: the tag colour (decision 25); null takes it away. */
  color?: string | null;
}

/** Changes settings of a layer or folder; settings the node does not have are ignored. */
export function patchNode(sketchId: string, id: string, patch: NodePatch): Recipe {
  return onSketch(sketchId, (sketch) => {
    const node = locate(sketch.layerTree, id)?.node as Draft<LayerNode> | undefined;
    if (!node) return;
    if (patch.name !== undefined) node.name = patch.name;
    if (patch.visible !== undefined) node.visible = patch.visible;
    if (patch.locked !== undefined) node.locked = patch.locked;
    if (node.kind === 'folder') {
      if (patch.expanded !== undefined) node.expanded = patch.expanded;
      return;
    }
    if (patch.opacity !== undefined) node.opacity = patch.opacity;
    if (patch.color === null) delete node.color;
    else if (patch.color !== undefined) node.color = patch.color;
  });
}

/** Moves a layer or folder (with everything in it) to another place in the tree. */
export function moveNode(sketchId: string, id: string, place: Place): Recipe {
  return onSketch(sketchId, (sketch) => {
    const at = locate(sketch.layerTree, id);
    if (!at || !canPlace(sketch.layerTree, id, place)) return;
    const here = place.parentId === at.parent?.id;
    // Already there: before itself, or before the node that already follows it.
    if (here && (place.beforeId === id || place.beforeId === at.siblings[at.index + 1]?.id)) return;
    const node = current(at.node as Draft<LayerNode>);
    (at.siblings as Nodes).splice(at.index, 1);
    insert(sketch.layerTree, node as Draft<LayerNode>, place);
  });
}

/**
 * Copies a layer with its objects (new ids, same places) directly above the original. Changes
 * nothing when the sketch already has 10 layers.
 */
export function duplicateLayer(sketchId: string, id: string, newId: string, name: string): Recipe {
  return onSketch(sketchId, (sketch) => {
    const at = locate(sketch.layerTree, id);
    if (at?.node.kind !== 'layer' || layerLimitReached(sketch)) return;
    const layer = current(at.node as Draft<Layer>);
    const byId = new Map(current(sketch).objects.map((o) => [o.id, o]));
    const ids = new Map(layer.objectIds.map((objectId) => [objectId, uuidv7()]));
    const copies = reattached(
      layer.objectIds.flatMap((objectId) => {
        const o = byId.get(objectId);
        return o ? [{ ...o, id: ids.get(objectId) as string, layerId: newId }] : [];
      }),
      ids,
    );
    sketch.objects.push(...copies);
    (at.siblings as Nodes).splice(at.index, 0, {
      ...layer,
      id: newId,
      name,
      objectIds: copies.map((o) => o.id),
    });
  });
}

/** Deletes a layer or folder with everything in it, objects included (decision 27). */
export function deleteNode(sketchId: string, id: string): Recipe {
  return onSketch(sketchId, (sketch) => {
    const at = locate(sketch.layerTree, id);
    if (!at) return;
    const gone = new Set(allLayers([at.node]).flatMap((l) => l.objectIds));
    if (gone.size) {
      // An attached symbol is on the layer of its arrow; one that is not would be left without it.
      const attached = attachedTo(sketch.objects, gone);
      for (const objectId of attached) gone.add(objectId);
      sketch.objects = sketch.objects.filter((o) => !gone.has(o.id));
      if (attached.length) removeIds(sketch.layerTree, new Set(attached));
    }
    (at.siblings as Nodes).splice(at.index, 1);
  });
}

/**
 * Moves objects on top of a layer, or of the base level (undefined), keeping their order among each
 * other. Objects already there stay where they are. Symbols attached to a moved arrow go with it; a symbol
 * that leaves its arrow behind is detached, so that both are always on one layer.
 */
export function moveObjectsToLayer(
  sketchId: string,
  ids: readonly string[],
  layerId: string | undefined,
): Recipe {
  return onSketch(sketchId, (sketch) => {
    const wanted = new Set(ids);
    for (const id of attachedTo(sketch.objects, wanted)) wanted.add(id);
    const target = layerId === undefined ? undefined : locate(sketch.layerTree, layerId)?.node;
    if (layerId !== undefined && target?.kind !== 'layer') return;
    const byId = new Map(sketch.objects.map((o) => [o.id, o]));
    const moving = stackOrder(sketch).filter((id) => wanted.has(id) && byId.get(id)?.layerId !== layerId);
    if (moving.length === 0) return;
    const gone = new Set(moving);
    for (const layer of allLayers(sketch.layerTree) as Draft<Layer>[]) {
      if (layer.objectIds.some((id) => gone.has(id))) {
        layer.objectIds = layer.objectIds.filter((id) => !gone.has(id));
      }
    }
    for (const id of moving) {
      const o = byId.get(id);
      if (!o) continue;
      if (layerId === undefined) delete o.layerId;
      else o.layerId = layerId;
    }
    for (const id of moving) {
      const o = byId.get(id);
      if (o?.kind === 'symbol' && o.attach && byId.get(o.attach.to)?.layerId !== layerId) delete o.attach;
    }
    if (target?.kind === 'layer') {
      (target as Draft<Layer>).objectIds.push(...moving);
    } else {
      // The base level's z-order is the order in `objects`: the moved ones go last, on top.
      const top = moving.flatMap((id) => byId.get(id) ?? []);
      sketch.objects = [...sketch.objects.filter((o) => !gone.has(o.id)), ...top];
    }
  });
}

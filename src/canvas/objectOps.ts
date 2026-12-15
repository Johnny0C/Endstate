// Changes to a sketch's objects, as store recipes (plan 3, choice 4). Each recipe is one undo step.
import type { Draft } from 'immer';
import type { StringKey } from '../i18n/en';
import type { LayerNode, Project, Sketch, SketchObject } from '../model/schema';
import { uuidv7 } from '../model/ids';
import type { Recipe } from '../project/store';
import type { NewShape } from './tools';

/** Finds a layer and whether it and all its folders are visible and unlocked. */
function findLayer(
  nodes: readonly LayerNode[],
  id: string,
  visible = true,
  locked = false,
): { visible: boolean; locked: boolean } | undefined {
  for (const n of nodes) {
    const v = visible && n.visible;
    const l = locked || n.locked;
    if (n.kind === 'layer' && n.id === id) return { visible: v, locked: l };
    if (n.kind === 'folder') {
      const found = findLayer(n.children, id, v, l);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Where new objects go (plan choice 4, decision 18): the active layer, or the base level when no
 * layer is active (or the active one no longer exists). A hidden or locked layer (also through its
 * folders) refuses drawing with a message.
 */
export function drawTarget(
  sketch: Sketch,
  activeLayerId: string | undefined,
): { layerId: string | undefined } | { refused: StringKey } {
  if (activeLayerId === undefined) return { layerId: undefined };
  const layer = findLayer(sketch.layerTree, activeLayerId);
  if (!layer) return { layerId: undefined };
  if (!layer.visible) return { refused: 'draw.layerHidden' };
  if (layer.locked) return { refused: 'draw.layerLocked' };
  return { layerId: activeLayerId };
}

function layerDraft(nodes: Draft<LayerNode>[], id: string): Draft<LayerNode> | undefined {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.kind === 'folder') {
      const found = layerDraft(n.children, id);
      if (found) return found;
    }
  }
  return undefined;
}

/** The new object a shape becomes, with a fresh id, on the given layer (or the base level). */
export function toObject(shape: NewShape, layerId: string | undefined, id: string = uuidv7()): SketchObject {
  return {
    id,
    ...(layerId === undefined ? {} : { layerId }),
    hidden: false,
    locked: false,
    kind: 'drawing',
    ...shape,
  } as SketchObject;
}

/**
 * Adds an object on top of its layer (or of the base level). The object goes into
 * `Sketch.objects`, and a layered object also on top of its layer's `objectIds` (integrity rule).
 */
export function addObject(sketchId: string, object: SketchObject): Recipe {
  return (draft: Draft<Project>) => {
    const sketch = draft.sketches.find((s) => s.id === sketchId);
    if (!sketch) return;
    if (object.layerId !== undefined) {
      const layer = layerDraft(sketch.layerTree, object.layerId);
      if (layer?.kind !== 'layer') return;
      layer.objectIds.push(object.id);
    }
    sketch.objects.push(object);
  };
}

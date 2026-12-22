// Changes to a sketch's objects, as store recipes (plan 3, choice 4). Each recipe is one undo step.
import type { Draft } from 'immer';
import type { StringKey } from '../i18n/en';
import type { LayerNode, Project, Sidc, Sketch, SketchObject } from '../model/schema';
import { uuidv7 } from '../model/ids';
import type { Recipe } from '../project/store';
import type { SymbolConfig } from '../symbols/validate';
import { attachedTo, attachTo, placeOn } from './attach';
import { round2, roundPoint, type Point } from './geometry';
import type { NewShape } from './tools';

/** Finds a layer and whether it and all its folders are visible and unlocked. */
export function layerState(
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
      const found = layerState(n.children, id, v, l);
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
  const layer = layerState(sketch.layerTree, activeLayerId);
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

/** The symbol that is placed next: what it is, and its basic size L in mm. */
export interface NewSymbol {
  config: SymbolConfig;
  sizeMm: number;
}

/** The new object for a symbol with its point at `at`, on the given layer (or the base level). */
export function symbolObject(
  { config, sizeMm }: NewSymbol,
  at: Point,
  layerId: string | undefined,
  id: string = uuidv7(),
): Extract<SketchObject, { kind: 'symbol' }> {
  return {
    id,
    ...(layerId === undefined ? {} : { layerId }),
    hidden: false,
    locked: false,
    kind: 'symbol',
    sidc: { ...config.sidc },
    x: round2(at.x),
    y: round2(at.y),
    sizeMm,
    ...(config.rotation ? { rotation: config.rotation } : {}),
    modifiers: { ...config.modifiers },
  };
}

/**
 * Adds an object on top of its layer (or of the base level). The object goes into
 * `Sketch.objects`, and a layered object also on top of its layer's `objectIds` (integrity rule).
 */
export function addObject(sketchId: string, object: SketchObject): Recipe {
  return addObjects(sketchId, [object]);
}

/** Adds several objects, in the given order, each on top of its own layer (or the base level). */
export function addObjects(sketchId: string, objects: readonly SketchObject[]): Recipe {
  return (draft: Draft<Project>) => {
    const sketch = draft.sketches.find((s) => s.id === sketchId);
    if (!sketch) return;
    for (const object of objects) {
      if (object.layerId !== undefined) {
        const layer = layerDraft(sketch.layerTree, object.layerId);
        if (layer?.kind !== 'layer') continue;
        layer.objectIds.push(object.id);
      }
      sketch.objects.push(object);
    }
  };
}

/**
 * Replaces objects by id with new versions (moved, resized), keeping their place in the z-order.
 * Ids that are not in the sketch are ignored. Symbols attached to a line that changes go with it, and one
 * that is moved itself gets its new place along the arrow (attach.ts).
 */
export function replaceObjects(sketchId: string, objects: readonly SketchObject[]): Recipe {
  const byId = new Map(objects.map((o) => [o.id, o]));
  return (draft: Draft<Project>) => {
    const sketch = draft.sketches.find((s) => s.id === sketchId);
    if (!sketch) return;
    const lines = new Map<string, Extract<SketchObject, { kind: 'tacticalGraphic' }>>();
    const moved = new Set<string>();
    sketch.objects.forEach((o, i) => {
      const next = byId.get(o.id);
      if (!next) return;
      if (next.kind === 'tacticalGraphic') lines.set(next.id, next);
      if (next.kind === 'symbol' && o.kind === 'symbol' && next.attach && (next.x !== o.x || next.y !== o.y))
        moved.add(next.id);
      sketch.objects[i] = next as Draft<SketchObject>;
    });
    if (lines.size === 0 && moved.size === 0) return;
    sketch.objects.forEach((o, i) => {
      if (o.kind !== 'symbol' || !o.attach) return;
      const { to } = o.attach;
      const line = lines.get(to);
      if (line) {
        const { x, y } = placeOn(line, o.attach);
        if (x !== o.x || y !== o.y) sketch.objects[i] = { ...o, x, y };
      } else if (moved.has(o.id)) {
        const arrow = sketch.objects.find((a) => a.id === to);
        if (arrow?.kind === 'tacticalGraphic') sketch.objects[i] = { ...o, attach: attachTo(arrow, o) };
      }
    });
  };
}

/** Takes ids out of the lists of the layers. */
export function removeIds(nodes: Draft<LayerNode>[], ids: ReadonlySet<string>) {
  for (const n of nodes) {
    if (n.kind === 'folder') removeIds(n.children, ids);
    else if (n.objectIds.some((id) => ids.has(id))) n.objectIds = n.objectIds.filter((id) => !ids.has(id));
  }
}

/**
 * Deletes objects: from `Sketch.objects` and from their layer's `objectIds`. The symbols attached to them are
 * deleted too; the editor asks first.
 */
export function deleteObjects(sketchId: string, ids: readonly string[]): Recipe {
  return (draft: Draft<Project>) => {
    const gone = new Set(ids);
    const sketch = draft.sketches.find((s) => s.id === sketchId);
    if (!sketch || !sketch.objects.some((o) => gone.has(o.id))) return;
    for (const id of attachedTo(sketch.objects, gone)) gone.add(id);
    sketch.objects = sketch.objects.filter((o) => !gone.has(o.id));
    removeIds(sketch.layerTree, gone);
  };
}

/** The line or area that is placed next: what it is. Its points are set by placing it. */
export interface NewGraphic {
  sidc: Sidc;
  modifiers: Readonly<Record<string, string>>;
  /** Text height in mm; missing = 3. */
  labelMm?: number | undefined;
  /** An assembly area written as "TAA" (decision 53). */
  tactical?: boolean | undefined;
  /** Drawn as a curve through its points (decision 48). */
  smooth?: boolean | undefined;
  /** The text in the middle of an area at its top (owner, 2026-12-22). */
  textTop?: boolean | undefined;
}

/** The new object for a line or area with these points, on the given layer (or the base level). */
export function graphicObject(
  { sidc, modifiers, labelMm, tactical, smooth, textTop }: NewGraphic,
  points: readonly Point[],
  layerId: string | undefined,
  id: string = uuidv7(),
): Extract<SketchObject, { kind: 'tacticalGraphic' }> {
  return {
    id,
    ...(layerId === undefined ? {} : { layerId }),
    hidden: false,
    locked: false,
    kind: 'tacticalGraphic',
    sidc: { ...sidc },
    points: points.map(roundPoint),
    ...(labelMm === undefined ? {} : { labelMm }),
    ...(tactical ? { tactical } : {}),
    ...(smooth ? { smooth } : {}),
    ...(textTop ? { textTop } : {}),
    modifiers: { ...modifiers },
  };
}

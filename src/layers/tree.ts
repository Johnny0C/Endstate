// The layer tree of a sketch (data model §4) as pure functions: reading it, and working out where a
// node goes when it is added, moved by keyboard or dropped. Changes to it are the recipes in ops.ts.
import type { Folder, Layer, LayerNode, Sketch } from '../model/schema';

/** A place in the tree: inside a folder (or the top level), before a sibling (or at the end). */
export interface Place {
  parentId: string | undefined;
  beforeId: string | undefined;
}

export interface Row {
  node: LayerNode;
  depth: number;
  /** A folder around it is hidden or locked, so its own setting makes no difference. */
  hiddenByFolder: boolean;
  lockedByFolder: boolean;
}

/** The rows the panel shows, top first: everything that is not inside a collapsed folder. */
export function visibleRows(
  nodes: readonly LayerNode[],
  depth = 0,
  hiddenByFolder = false,
  lockedByFolder = false,
): Row[] {
  return nodes.flatMap((node) => {
    const row = { node, depth, hiddenByFolder, lockedByFolder };
    if (node.kind === 'layer' || !node.expanded) return [row];
    const inside = visibleRows(
      node.children,
      depth + 1,
      hiddenByFolder || !node.visible,
      lockedByFolder || node.locked,
    );
    return [row, ...inside];
  });
}

/** Every node in the tree, top first. */
export function allNodes(nodes: readonly LayerNode[]): LayerNode[] {
  return nodes.flatMap((n) => (n.kind === 'folder' ? [n, ...allNodes(n.children)] : [n]));
}

export const allLayers = (nodes: readonly LayerNode[]): Layer[] =>
  allNodes(nodes).filter((n): n is Layer => n.kind === 'layer');

/** A node with the list it is in and the folder around it (undefined = top level). */
export function locate(
  nodes: readonly LayerNode[],
  id: string,
  parent?: Folder,
): { node: LayerNode; siblings: readonly LayerNode[]; index: number; parent: Folder | undefined } | undefined {
  for (const [index, node] of nodes.entries()) {
    if (node.id === id) return { node, siblings: nodes, index, parent };
    if (node.kind === 'folder') {
      const found = locate(node.children, id, node);
      if (found) return found;
    }
  }
  return undefined;
}

/** How many layers and objects a node holds (a layer counts itself). */
export function contentsOf(node: LayerNode): { layers: number; objects: number } {
  const layers = allLayers([node]);
  return { layers: layers.length, objects: layers.reduce((n, l) => n + l.objectIds.length, 0) };
}

/** Where a new node goes: on top inside the current folder, just above the current layer, else on top. */
export function placeForNew(nodes: readonly LayerNode[], currentId: string | undefined): Place {
  const at = currentId === undefined ? undefined : locate(nodes, currentId);
  if (at?.node.kind === 'folder') return { parentId: at.node.id, beforeId: at.node.children[0]?.id };
  if (at) return { parentId: at.parent?.id, beforeId: at.node.id };
  return { parentId: undefined, beforeId: nodes[0]?.id };
}

/**
 * One step up or down through the rows as shown: past a layer or a collapsed folder, into an expanded
 * folder, and out of a folder at its first or last row. Undefined at the end of the tree.
 */
export function stepPlace(nodes: readonly LayerNode[], id: string, dir: 'up' | 'down'): Place | undefined {
  const at = locate(nodes, id);
  if (!at) return undefined;
  const { siblings, index, parent } = at;
  const next = siblings[dir === 'up' ? index - 1 : index + 1];
  if (next?.kind === 'folder' && next.expanded) {
    return { parentId: next.id, beforeId: dir === 'up' ? undefined : next.children[0]?.id };
  }
  if (next) return { parentId: parent?.id, beforeId: dir === 'up' ? next.id : siblings[index + 2]?.id };
  if (!parent) return undefined;
  const outer = locate(nodes, parent.id);
  if (!outer) return undefined;
  return {
    parentId: outer.parent?.id,
    beforeId: dir === 'up' ? parent.id : outer.siblings[outer.index + 1]?.id,
  };
}

export type DropZone = 'before' | 'inside' | 'after';

/**
 * Where a dragged node lands when dropped on a row. "After" an expanded folder is its first place
 * inside, as it looks on screen. Undefined when the drop is impossible (a folder into itself).
 */
export function dropPlace(
  nodes: readonly LayerNode[],
  dragId: string,
  targetId: string,
  zone: DropZone,
): Place | undefined {
  const at = locate(nodes, targetId);
  if (!at || dragId === targetId) return undefined;
  const { node, siblings, index, parent } = at;
  const inside = node.kind === 'folder' && (zone === 'inside' || (zone === 'after' && node.expanded));
  const place: Place = inside
    ? { parentId: node.id, beforeId: node.children[0]?.id }
    : { parentId: parent?.id, beforeId: zone === 'before' ? node.id : siblings[index + 1]?.id };
  return canPlace(nodes, dragId, place) ? place : undefined;
}

/** A folder cannot go inside itself or a folder in it. */
export function canPlace(nodes: readonly LayerNode[], id: string, place: Place): boolean {
  const at = locate(nodes, id);
  if (!at) return false;
  return place.parentId === undefined || !allNodes([at.node]).some((n) => n.id === place.parentId);
}

/** The first free "Layer 3"-style name; `make` turns a number into a name. */
export function freeName(nodes: readonly LayerNode[], kind: LayerNode['kind'], make: (n: number) => string) {
  const all = allNodes(nodes).filter((n) => n.kind === kind);
  const taken = new Set(all.map((n) => n.name));
  let n = all.length + 1;
  while (taken.has(make(n))) n++;
  return make(n);
}

/** Object ids in z-order, bottom first, hidden ones included: the base level, then the layers. */
export function stackOrder(sketch: Sketch): string[] {
  const base = sketch.objects.filter((o) => o.layerId === undefined).map((o) => o.id);
  return [...base, ...allLayers(sketch.layerTree).reverse().flatMap((l) => l.objectIds)];
}

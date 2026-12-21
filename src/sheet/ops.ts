// Edits to the sheet and its sketches, as Immer recipes for the project store. Each one is one
// user action (one undo step) when committed; setSplitSizes is also used as a drag preview.
// They keep the project valid (integrity.ts): e.g. a deleted sketch takes its frame with it.
import { current, type Draft } from 'immer';
import { reattached } from '../canvas/attach';
import { uuidv7 } from '../model/ids';
import { pageSizeMm } from '../model/paper';
import type { Classification, LayerNode, Project, Sketch } from '../model/schema';
import { blocksOf } from '../model/template';
import { newSketch } from '../project/factory';
import type { Recipe } from '../project/store';
import type { Rect } from './layout';
import { isHeadingKey } from './taskLayout';

export function setTitle(title: string): Recipe {
  return (d) => {
    d.title = title;
  };
}

/** The classification marking (decision 67); undefined removes it. */
export function setClassification(c: Classification | undefined): Recipe {
  return (d) => {
    if (c) d.classification = { ...c };
    else delete d.classification;
  };
}

export function setBlockText(blockId: string, text: string): Recipe {
  return (d) => {
    const c = d.sheet.blocks[blockId];
    if (c?.kind === 'text') c.text = text;
  };
}

export function setBlockField(blockId: string, fieldId: string, text: string): Recipe {
  return (d) => {
    const c = d.sheet.blocks[blockId];
    if (c?.kind === 'fields' && fieldId in c.fields) c.fields[fieldId] = text;
  };
}

/**
 * Renames a sheet label for this project only (decision 5). Projects from before stage 6.2 get the
 * headings of the task table this way.
 */
export function setLabel(labelKey: string, text: string): Recipe {
  return (d) => {
    if (labelKey in d.sheet.labels || isHeadingKey(labelKey)) d.sheet.labels[labelKey] = text;
  };
}

export function setSplitSizes(splitId: string, sizes: number[]): Recipe {
  return (d) => {
    d.sheet.splitSizes[splitId] = sizes;
  };
}

export function renameSketch(sketchId: string, name: string): Recipe {
  return (d) => {
    const s = d.sketches.find((x) => x.id === sketchId);
    if (s) s.name = name;
  };
}

/** A blank canvas's page sketch is the whole project and cannot be deleted (integrity rule). */
export function canDeleteSketch(project: Project, sketchId: string): boolean {
  return !(project.mode === 'blankCanvas' && project.sheet.pageSketch?.sketchId === sketchId);
}

/**
 * Deletes a sketch with its objects, the frame or page-sketch slot that shows it, and the links
 * to it from tasks and timeline entries (those keep existing, unlinked).
 */
export function deleteSketch(sketchId: string): Recipe {
  return (d) => {
    if (!canDeleteSketch(d as Project, sketchId)) return;
    d.sketches = d.sketches.filter((s) => s.id !== sketchId);
    d.sheet.frames = d.sheet.frames.filter((f) => f.sketchId !== sketchId);
    if (d.sheet.pageSketch?.sketchId === sketchId) delete d.sheet.pageSketch;
    for (const task of d.tasks) if (task.sketchId === sketchId) delete task.sketchId;
    for (const e of d.timeline.entries) if (e.sketchId === sketchId) delete e.sketchId;
  };
}

/**
 * Moves or resizes a frame. A frame shows its sketch at 1:1, so its sketch's page gets the same
 * size (decision 18). Sizes must be positive; the caller checks the range for the user.
 */
export function setFrameRect(
  frameId: string,
  rect: Partial<{ x: number; y: number; w: number; h: number }>,
): Recipe {
  return (d: Draft<Project>) => {
    const f = d.sheet.frames.find((x) => x.id === frameId);
    if (!f) return;
    Object.assign(f, rect);
    const s = d.sketches.find((x) => x.id === f.sketchId);
    if (s) {
      s.widthMm = f.w;
      s.heightMm = f.h;
    }
  };
}

/**
 * Adds a sketch with its frame in the sketch area. The sketch's page is the frame's size (1:1,
 * decision 18) and it starts with no layers (decision 2). Ids come from the caller.
 */
export function addFrame(ids: { frameId: string; sketchId: string }, name: string, rect: Rect): Recipe {
  return (d) => {
    // Frames need a sketch area: a planning sheet's block, or a blank canvas's whole page.
    if (d.mode !== 'blankCanvas' && !blocksOf(d.sheet.template).some((b) => b.kind === 'sketchArea')) return;
    d.sketches.push(newSketch(name, rect.w, rect.h, ids.sketchId));
    d.sheet.frames.push({ id: ids.frameId, sketchId: ids.sketchId, ...rect });
  };
}

/**
 * A full copy of a sketch (master prompt §9.4): its layers, folders and objects all get new ids, so
 * the two are independent. Phase links and notes are the sketch's own, so they are copied too; tasks
 * and timeline entries keep pointing at the original.
 */
export function copyOfSketch(sketch: Sketch, id: string, name: string): Sketch {
  const objectIds = new Map(sketch.objects.map((o) => [o.id, uuidv7()]));
  const layerIds = new Map<string, string>();
  const copyNode = (node: LayerNode): LayerNode => {
    const newId = uuidv7();
    if (node.kind === 'folder') return { ...node, id: newId, children: node.children.map(copyNode) };
    layerIds.set(node.id, newId);
    return { ...node, id: newId, objectIds: node.objectIds.flatMap((o) => objectIds.get(o) ?? []) };
  };
  const layerTree = sketch.layerTree.map(copyNode);
  const copies = sketch.objects.map((o) => {
    const layerId = o.layerId === undefined ? undefined : layerIds.get(o.layerId);
    return { ...o, id: objectIds.get(o.id) as string, ...(layerId === undefined ? {} : { layerId }) };
  });
  const objects = reattached(copies, objectIds);
  return { ...sketch, id, name, layerTree, objects, phaseIds: [...sketch.phaseIds] };
}

/**
 * Duplicates a sketch as a new frame on top of the others, listed right after the original. A copy of
 * the whole-page sketch is a frame too: a sheet has one whole-page sketch. The frame takes its size
 * from the sketch (1:1, decision 18).
 */
export function duplicateSketch(
  sketchId: string,
  ids: { frameId: string; sketchId: string },
  name: string,
  at: { x: number; y: number },
): Recipe {
  return (d) => {
    const i = d.sketches.findIndex((s) => s.id === sketchId);
    const original = d.sketches[i];
    if (!original) return;
    const copy = copyOfSketch(current(original), ids.sketchId, name);
    d.sketches.splice(i + 1, 0, copy as Draft<Sketch>);
    d.sheet.frames.push({
      id: ids.frameId,
      sketchId: ids.sketchId,
      x: at.x,
      y: at.y,
      w: copy.widthMm,
      h: copy.heightMm,
    });
  };
}

/**
 * Gives a planning sheet its whole-page sketch (variant A): a new sketch the size of the paper,
 * under the blocks. Does nothing if the sheet already has one. Removing it is deleteSketch().
 */
export function addPageSketch(sketchId: string, name: string): Recipe {
  return (d) => {
    if (d.sheet.pageSketch) return;
    const page = pageSizeMm(d.paper);
    d.sketches.push(newSketch(name, page.w, page.h, sketchId));
    d.sheet.pageSketch = { sketchId };
  };
}

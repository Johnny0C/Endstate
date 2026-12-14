// Edits to the sheet and its sketches, as Immer recipes for the project store. Each one is one
// user action (one undo step) when committed; setSplitSizes is also used as a drag preview.
// They keep the project valid (integrity.ts): e.g. a deleted sketch takes its frame with it.
import type { Draft } from 'immer';
import type { Project } from '../model/schema';
import type { Recipe } from '../project/store';

export function setTitle(title: string): Recipe {
  return (d) => {
    d.title = title;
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

/** Renames a sheet label for this project only (decision 5). */
export function setLabel(labelKey: string, text: string): Recipe {
  return (d) => {
    if (labelKey in d.sheet.labels) d.sheet.labels[labelKey] = text;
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

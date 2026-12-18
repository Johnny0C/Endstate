// Changes to phases and tasks, as Immer recipes for the project store: one undo step each when
// committed. They keep the project valid (integrity.ts): a deleted phase takes the links to it along.
// Phases and tasks have only a start (decision 60). An end stored before that is kept, unless a new
// start comes after it: then it goes, because an end before the start is never stored.
import { t } from '../i18n/t';
import type { Phase, Project, Task } from '../model/schema';
import type { Recipe } from '../project/store';
import { clampLine, linePositions, newLineAt } from './lines';

/** An undefined value removes that field. Ends and the phase colour are no longer set (decision 60). */
export type PhasePatch = { [K in keyof Omit<Phase, 'id' | 'end' | 'color' | 'lineAt'>]?: Phase[K] | undefined };

export type TaskPatch = { [K in keyof Omit<Task, 'id' | 'end'>]?: Task[K] | undefined };

/** Drops an old end that a new start would come after. */
function dropEndBefore(item: { start?: string | undefined; end?: string | undefined }) {
  if (item.start !== undefined && item.end !== undefined && Date.parse(item.end) < Date.parse(item.start))
    delete item.end;
}

type Named = readonly { name: string }[];

/** The name for a new one, with the lowest number that is not taken yet. */
function nextName(items: Named, key: 'phases.newName' | 'tasks.newName'): string {
  const taken = new Set(items.map((x) => x.name));
  for (let n = 1; ; n++) {
    const name = t(key, { n });
    if (!taken.has(name)) return name;
  }
}
export const nextPhaseName = (phases: Named) => nextName(phases, 'phases.newName');
export const nextTaskName = (tasks: Named) => nextName(tasks, 'tasks.newName');

/** Puts an item before another one, or at the end. Already there: no change, so no undo step. */
function moveItem(items: { id: string }[], id: string, beforeId: string | undefined) {
  const from = items.findIndex((x) => x.id === id);
  const target = beforeId === undefined ? items.length : items.findIndex((x) => x.id === beforeId);
  if (from < 0 || target < 0 || target === from || target === from + 1) return;
  const [item] = items.splice(from, 1);
  if (item) items.splice(target > from ? target - 1 : target, 0, item);
}

/** "{name} copy", or "{name} copy 2" and up when that is taken. */
export function copyPhaseName(phases: Named, name: string): string {
  const taken = new Set(phases.map((p) => p.name));
  for (let n = 1; ; n++) {
    const copy = n === 1 ? t('phases.copyName', { name }) : t('phases.copyNameN', { name, n });
    if (!taken.has(copy)) return copy;
  }
}

/**
 * Stores where every line stands, as positions in list order (decision 60). Recipes that add, move or
 * remove a phase call it, so lines whose place was only worked out stay where they are shown.
 */
function storeLines(phases: Phase[], positions: readonly number[]) {
  phases.forEach((p, i) => {
    const at = positions[i];
    if (at !== undefined) p.lineAt = at;
  });
}

/** A new phase goes last; its line halfway between the last line and the right edge. */
export function addPhase(id: string, name: string): Recipe {
  return (d) => {
    const positions = linePositions(d.phases);
    d.phases.push({ id, name });
    storeLines(d.phases, [...positions, newLineAt(positions)]);
  };
}

/**
 * Moves the line of a phase to `at` (0 to 1). It stays `gap` away from the lines beside it and from
 * the left edge: lines never pass each other.
 */
export function setPhaseLine(id: string, at: number, gap: number): Recipe {
  return (d) => {
    const i = d.phases.findIndex((p) => p.id === id);
    if (i < 0) return;
    const positions = linePositions(d.phases);
    positions[i] = clampLine(positions, i, at, gap);
    storeLines(d.phases, positions);
  };
}

export function patchPhase(id: string, patch: PhasePatch): Recipe {
  return (d) => {
    const phase = d.phases.find((p) => p.id === id);
    if (!phase) return;
    const { name = phase.name, ...rest } = patch;
    Object.assign(phase, rest, { name });
    if (!phase.description) delete phase.description;
    if (phase.start === undefined) delete phase.start;
    if (phase.startTime === undefined) delete phase.startTime;
    dropEndBefore(phase);
  };
}

/** Lines stay where they are; the phase takes its name to the column of its new place (choice 2). */
export function movePhase(id: string, beforeId: string | undefined): Recipe {
  return (d) => {
    const positions = linePositions(d.phases);
    moveItem(d.phases, id, beforeId);
    storeLines(d.phases, positions);
  };
}

/** Copies the phase only, right after it: its sketches and tasks stay with the original (choice 7). */
export function duplicatePhase(id: string, copyId: string, name: string): Recipe {
  return (d) => {
    const i = d.phases.findIndex((p) => p.id === id);
    const phase = d.phases[i];
    if (!phase) return;
    const positions = linePositions(d.phases);
    const own = positions[i] ?? 0;
    // The copy's line goes halfway between the original's and the next one (or the right edge).
    positions.splice(i + 1, 0, own + ((positions[i + 1] ?? 1) - own) / 2);
    d.phases.splice(i + 1, 0, { ...phase, id: copyId, name });
    storeLines(d.phases, positions);
  };
}

/**
 * Deletes a phase, its line and the links to it. The sketches and tasks stay. Milestones and events stored before
 * decision 60 lose their link too.
 */
export function deletePhase(id: string): Recipe {
  return (d) => {
    const i = d.phases.findIndex((p) => p.id === id);
    if (i < 0) return;
    // Its line goes; the others stay where they are.
    const positions = linePositions(d.phases);
    positions.splice(i, 1);
    d.phases.splice(i, 1);
    storeLines(d.phases, positions);
    for (const s of d.sketches) {
      const at = s.phaseIds.indexOf(id);
      if (at >= 0) s.phaseIds.splice(at, 1);
    }
    for (const task of d.tasks) if (task.phaseId === id) delete task.phaseId;
    for (const e of d.timeline.entries) if (e.phaseId === id) delete e.phaseId;
  };
}

/** Links a sketch to a phase, or removes that link. A sketch can belong to several phases. */
export function linkSketch(sketchId: string, phaseId: string, linked: boolean): Recipe {
  return (d) => {
    const sketch = d.sketches.find((s) => s.id === sketchId);
    if (!sketch || !d.phases.some((p) => p.id === phaseId)) return;
    const at = sketch.phaseIds.indexOf(phaseId);
    if (linked && at < 0) sketch.phaseIds.push(phaseId);
    if (!linked && at >= 0) sketch.phaseIds.splice(at, 1);
  };
}

// ---- Tasks (stage 6.2) ----

export function addTask(id: string, name: string): Recipe {
  return (d) => {
    d.tasks.push({ id, name });
  };
}

/** Changes a task. Refused as a whole: a link to what does not exist. */
export function patchTask(id: string, patch: TaskPatch): Recipe {
  return (d) => {
    const task = d.tasks.find((x) => x.id === id);
    if (!task) return;
    const { sketchId, phaseId } = patch;
    if (sketchId !== undefined && !d.sketches.some((s) => s.id === sketchId)) return;
    if (phaseId !== undefined && !d.phases.some((p) => p.id === phaseId)) return;
    const { name = task.name, ...rest } = patch;
    Object.assign(task, rest, { name });
    if (!task.description) delete task.description;
    if (!task.responsible) delete task.responsible;
    if (task.start === undefined) delete task.start;
    if (task.startTime === undefined) delete task.startTime;
    dropEndBefore(task);
    if (task.sketchId === undefined) delete task.sketchId;
    if (task.phaseId === undefined) delete task.phaseId;
  };
}

export function moveTask(id: string, beforeId: string | undefined): Recipe {
  return (d) => moveItem(d.tasks, id, beforeId);
}

/** Nothing links to a task, so nothing else changes. */
export function deleteTask(id: string): Recipe {
  return (d) => {
    const i = d.tasks.findIndex((x) => x.id === id);
    if (i >= 0) d.tasks.splice(i, 1);
  };
}

/** What is linked to a phase, for the question before deleting it. */
export function phaseLinks(project: Project, id: string) {
  return {
    sketches: project.sketches.filter((s) => s.phaseIds.includes(id)).length,
    tasks: project.tasks.filter((x) => x.phaseId === id).length,
  };
}

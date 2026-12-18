// Changes to phases, as Immer recipes for the project store: one undo step each when committed. They
// keep the project valid (integrity.ts): a deleted phase takes the links to it along, and an end
// before its start is never stored. Ids come from the caller.
import { t } from '../i18n/t';
import type { Phase, Project, Task, TimelineEntry } from '../model/schema';
import type { Recipe } from '../project/store';
import { endsBeforeStart } from './period';

/** An undefined value removes that field. */
export type PhasePatch = { [K in keyof Omit<Phase, 'id'>]?: Phase[K] | undefined };

export type TaskPatch = { [K in keyof Omit<Task, 'id'>]?: Task[K] | undefined };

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

export function addPhase(id: string, name: string): Recipe {
  return (d) => {
    d.phases.push({ id, name });
  };
}

export function patchPhase(id: string, patch: PhasePatch): Recipe {
  return (d) => {
    const phase = d.phases.find((p) => p.id === id);
    if (!phase || endsBeforeStart({ start: phase.start, end: phase.end, ...patch })) return;
    const { name = phase.name, ...rest } = patch;
    Object.assign(phase, rest, { name });
    if (!phase.description) delete phase.description;
    if (phase.start === undefined) delete phase.start;
    if (phase.end === undefined) delete phase.end;
    if (phase.color === undefined) delete phase.color;
  };
}

export function movePhase(id: string, beforeId: string | undefined): Recipe {
  return (d) => moveItem(d.phases, id, beforeId);
}

/** Copies the phase only, right after it: its sketches and tasks stay with the original (choice 7). */
export function duplicatePhase(id: string, copyId: string, name: string): Recipe {
  return (d) => {
    const i = d.phases.findIndex((p) => p.id === id);
    const phase = d.phases[i];
    if (phase) d.phases.splice(i + 1, 0, { ...phase, id: copyId, name });
  };
}

/** Deletes a phase and the links to it. The sketches, tasks, milestones and events stay. */
export function deletePhase(id: string): Recipe {
  return (d) => {
    const i = d.phases.findIndex((p) => p.id === id);
    if (i < 0) return;
    d.phases.splice(i, 1);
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

/** Changes a task. Refused as a whole: an end before the start, or a link to what does not exist. */
export function patchTask(id: string, patch: TaskPatch): Recipe {
  return (d) => {
    const task = d.tasks.find((x) => x.id === id);
    if (!task || endsBeforeStart({ start: task.start, end: task.end, ...patch })) return;
    const { sketchId, phaseId } = patch;
    if (sketchId !== undefined && !d.sketches.some((s) => s.id === sketchId)) return;
    if (phaseId !== undefined && !d.phases.some((p) => p.id === phaseId)) return;
    const { name = task.name, ...rest } = patch;
    Object.assign(task, rest, { name });
    if (!task.description) delete task.description;
    if (!task.responsible) delete task.responsible;
    if (task.start === undefined) delete task.start;
    if (task.end === undefined) delete task.end;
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

// ---- Milestones and events (stage 6.3) ----

export type EntryKind = TimelineEntry['kind'];
export type EntryPatch = { [K in keyof Omit<TimelineEntry, 'id'>]?: TimelineEntry[K] | undefined };

/** "Milestone 3" or "Event 3": the lowest number not taken by an entry of that kind. */
export function nextEntryLabel(entries: readonly { label: string }[], kind: EntryKind): string {
  const taken = new Set(entries.map((x) => x.label));
  for (let n = 1; ; n++) {
    const label = t(kind === 'milestone' ? 'timeline.newMilestone' : 'timeline.newEvent', { n });
    if (!taken.has(label)) return label;
  }
}

export function addEntry(id: string, kind: EntryKind, label: string, time: string): Recipe {
  return (d) => {
    d.timeline.entries.push({ id, kind, time, label });
  };
}

/**
 * Changes a milestone or event. Refused as a whole: no time, an end before the time, a link to what
 * does not exist. A milestone has no end (data model §8), so turning an event into one drops its end.
 */
export function patchEntry(id: string, patch: EntryPatch): Recipe {
  return (d) => {
    const entry = d.timeline.entries.find((x) => x.id === id);
    if (!entry || ('time' in patch && patch.time === undefined)) return;
    const kind = patch.kind ?? entry.kind;
    const end = kind === 'milestone' ? undefined : 'end' in patch ? patch.end : entry.end;
    if (kind === 'milestone' && patch.end !== undefined) return;
    if (endsBeforeStart({ start: patch.time ?? entry.time, end })) return;
    const { sketchId, phaseId } = patch;
    if (sketchId !== undefined && !d.sketches.some((s) => s.id === sketchId)) return;
    if (phaseId !== undefined && !d.phases.some((p) => p.id === phaseId)) return;
    const { label = entry.label, time = entry.time, ...rest } = patch;
    Object.assign(entry, rest, { label, time, kind, end });
    if (entry.end === undefined) delete entry.end;
    if (entry.sketchId === undefined) delete entry.sketchId;
    if (entry.phaseId === undefined) delete entry.phaseId;
  };
}

/** Nothing links to a milestone or event. */
export function deleteEntry(id: string): Recipe {
  return (d) => {
    const i = d.timeline.entries.findIndex((x) => x.id === id);
    if (i >= 0) d.timeline.entries.splice(i, 1);
  };
}

/** What is linked to a phase, for the question before deleting it. */
export function phaseLinks(project: Project, id: string) {
  return {
    sketches: project.sketches.filter((s) => s.phaseIds.includes(id)).length,
    tasks: project.tasks.filter((x) => x.phaseId === id).length,
    entries: project.timeline.entries.filter((x) => x.phaseId === id).length,
  };
}

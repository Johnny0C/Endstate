// Changes to phases, as Immer recipes for the project store: one undo step each when committed. They
// keep the project valid (integrity.ts): a deleted phase takes the links to it along, and an end
// before its start is never stored. Ids come from the caller.
import { t } from '../i18n/t';
import type { Phase, Project } from '../model/schema';
import type { Recipe } from '../project/store';
import { endsBeforeStart } from './period';

/** An undefined value removes that field. */
export type PhasePatch = { [K in keyof Omit<Phase, 'id'>]?: Phase[K] | undefined };

/** "Phase n" with the lowest n that no phase is called yet. */
export function nextPhaseName(phases: readonly Pick<Phase, 'name'>[]): string {
  const taken = new Set(phases.map((p) => p.name));
  for (let n = 1; ; n++) {
    const name = t('phases.newName', { n });
    if (!taken.has(name)) return name;
  }
}

/** "{name} copy", or "{name} copy 2" and up when that is taken. */
export function copyPhaseName(phases: readonly Pick<Phase, 'name'>[], name: string): string {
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

/** Puts a phase before another one, or at the end. */
export function movePhase(id: string, beforeId: string | undefined): Recipe {
  return (d) => {
    const from = d.phases.findIndex((p) => p.id === id);
    const target = beforeId === undefined ? d.phases.length : d.phases.findIndex((p) => p.id === beforeId);
    // Already there: no undo step.
    if (from < 0 || target < 0 || target === from || target === from + 1) return;
    const [phase] = d.phases.splice(from, 1);
    if (phase) d.phases.splice(target > from ? target - 1 : target, 0, phase);
  };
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

/** What is linked to a phase, for the question before deleting it. */
export function phaseLinks(project: Project, id: string) {
  return {
    sketches: project.sketches.filter((s) => s.phaseIds.includes(id)).length,
    tasks: project.tasks.filter((x) => x.phaseId === id).length,
    entries: project.timeline.entries.filter((x) => x.phaseId === id).length,
  };
}

// The project store (plan choice 2, data model §11): one immutable project, changed only through
// Immer recipes. Each user action is one undo step. A drag is a "gesture": its previews are shown
// live, and the whole drag becomes one step when it ends. View state never goes through here.
import { applyPatches, enablePatches, produce, produceWithPatches, type Draft, type Patch } from 'immer';
import { useSyncExternalStore } from 'react';
import type { Project } from '../model/schema';
import { isoInAmsterdam } from '../model/time';

enablePatches();

export type Recipe = (draft: Draft<Project>) => void;
/**
 * "change" = a committed, undo or redo change, which should be saved. "preview" = during a gesture.
 * "restore" = a cancelled gesture put the project back as it was before it: no undo step, but a save
 * that fell during the gesture stored a preview, which must be written over (stage 9.1).
 */
export type ChangeKind = 'change' | 'preview' | 'restore';
/**
 * `patches` (with "change" only): what the change did, from the state before it. Applied in order
 * to the project as it was, they give the project as it is, apart from modifiedAt (the recovery
 * journal, stage 7.4).
 */
export type Listener = (kind: ChangeKind, patches?: readonly Patch[]) => void;

interface Step {
  patches: Patch[];
  inverse: Patch[];
}

export interface ProjectStore {
  getState(): Project;
  subscribe(listener: Listener): () => void;
  /** One user action = one undo step. Returns false when the recipe changed nothing. */
  commit(recipe: Recipe): boolean;
  /** A live change during a gesture (e.g. a drag); not an undo step on its own. */
  preview(recipe: Recipe): void;
  /** Ends the gesture: all its previews become one undo step. */
  endGesture(): boolean;
  /** Ends the gesture and puts everything back as it was before it. */
  cancelGesture(): void;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
}

export interface StoreOptions {
  historyLimit?: number;
  /** Clock for modifiedAt; injectable for tests. */
  now?: () => Date;
}

export function createProjectStore(initial: Project, options: StoreOptions = {}): ProjectStore {
  const limit = options.historyLimit ?? 500;
  const now = options.now ?? (() => new Date());
  let state = initial;
  const undoStack: Step[] = [];
  let redoStack: Step[] = [];
  let gesture: Step | null = null;
  /** How many patches at the end of the gesture came from its last preview. */
  let lastPreview = 0;
  const listeners = new Set<Listener>();

  const emit = (kind: ChangeKind, patches?: readonly Patch[]) => listeners.forEach((l) => l(kind, patches));

  // modifiedAt is bookkeeping, not user content: it is set outside the history, so undo never
  // moves it back in time.
  const touch = () => {
    state = produce(state, (d) => {
      d.modifiedAt = isoInAmsterdam(now());
    });
  };

  const push = (step: Step) => {
    undoStack.push(step);
    if (undoStack.length > limit) undoStack.shift();
    redoStack = [];
  };

  const apply = (recipe: Recipe): Step | null => {
    const [next, patches, inverse] = produceWithPatches(state, recipe);
    if (patches.length === 0) return null;
    state = next;
    return { patches, inverse };
  };

  const endGesture = (): boolean => {
    const g = gesture;
    gesture = null;
    if (!g || g.patches.length === 0) return false;
    push(g);
    touch();
    emit('change', g.patches);
    return true;
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    commit(recipe) {
      endGesture();
      const step = apply(recipe);
      if (!step) return false;
      push(step);
      touch();
      emit('change', step.patches);
      return true;
    },
    preview(recipe) {
      const step = apply(recipe);
      if (!step) return;
      const tail = gesture?.patches.slice(-lastPreview);
      if (gesture && tail && sameTargets(tail, step.patches)) {
        // A drag sets the same values over and over: keep the newest, and the inverse that goes back
        // to the start. Otherwise a long drag of many objects would pile up patches in the history.
        gesture.patches.splice(-lastPreview, lastPreview, ...step.patches);
        emit('preview');
        return;
      }
      lastPreview = step.patches.length;
      gesture ??= { patches: [], inverse: [] };
      gesture.patches.push(...step.patches);
      // Inverse patches undo in reverse order: the latest change is undone first.
      gesture.inverse.unshift(...step.inverse);
      emit('preview');
    },
    endGesture,
    cancelGesture() {
      const g = gesture;
      gesture = null;
      if (!g || g.inverse.length === 0) return;
      state = applyPatches(state, g.inverse);
      emit('restore');
    },
    undo() {
      endGesture();
      const step = undoStack.pop();
      if (!step) return false;
      state = applyPatches(state, step.inverse);
      redoStack.push(step);
      touch();
      emit('change', step.inverse);
      return true;
    },
    redo() {
      endGesture();
      const step = redoStack.pop();
      if (!step) return false;
      state = applyPatches(state, step.patches);
      undoStack.push(step);
      touch();
      emit('change', step.patches);
      return true;
    },
    canUndo: () => undoStack.length > 0 || (gesture?.patches.length ?? 0) > 0,
    canRedo: () => redoStack.length > 0,
  };
}

/** Both lists only replace values, at the same places in the same order. */
function sameTargets(a: readonly Patch[], b: readonly Patch[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => {
      const q = b[i] as Patch;
      return (
        p.op === 'replace' &&
        q.op === 'replace' &&
        p.path.length === q.path.length &&
        p.path.every((key, k) => key === q.path[k])
      );
    })
  );
}

/** Subscribes a component to the project. Re-renders on every change, including previews. */
export function useProject(store: ProjectStore): Project {
  return useSyncExternalStore(store.subscribe, store.getState);
}

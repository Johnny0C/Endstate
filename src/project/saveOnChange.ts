// Phase 2 saving (plan choice 5): after each committed change, with a short debounce, the whole
// project is written to IndexedDB. Previews during a gesture are not saved. Saves never overlap.
// The recovery journal (journalOnChange.ts, stage 7.4) covers the moment before a save.
import type { Project } from '../model/schema';
import type { ProjectStore } from './store';

/** `at`: when the project was last stored (ISO time), shown next to "Saved" (stage 7.3). */
export type SaveStatus =
  | { state: 'saved'; at: string }
  | { state: 'pending' }
  | { state: 'error'; error: string };

export interface SaveOnChange {
  /** Saves now if a change is waiting (Save now, Ctrl+S, leaving), and resolves when everything is written. */
  flush(): Promise<void>;
  /** A change is waiting, or the last save failed. */
  pending(): boolean;
  dispose(): void;
}

const running = new Set<Promise<void>>();
/** The savers of the projects open now (one, in practice). */
const live = new Set<SaveOnChange>();

/**
 * Saves every open project now and resolves to true when everything is stored. The update banner
 * reloads only then (stage 7.4): a reload must never lose a change.
 */
export async function flushAllSaves(): Promise<boolean> {
  await Promise.all([...live].map((s) => s.flush()));
  await savesSettled();
  return [...live].every((s) => !s.pending());
}

/**
 * Resolves when all saves that have started are written. Leaving a project saves its last change; the
 * start screen waits for that, or it would list the project as it was before.
 */
export async function savesSettled(): Promise<void> {
  await Promise.all(running);
}

export function saveOnChange(
  store: ProjectStore,
  save: (project: Project) => Promise<void>,
  onStatus: (status: SaveStatus) => void = () => {},
  delayMs = 300,
  now: () => Date = () => new Date(),
): SaveOnChange {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  let last: Promise<void> = Promise.resolve();
  /** Previews are on screen that no committed change or restore has followed yet. */
  let inGesture = false;
  /** A save took the state during a gesture, so what is stored may be a preview. */
  let savedPreview = false;

  const run = (): Promise<void> => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (!dirty) return last;
    dirty = false;
    const saving = last.then(async () => {
      if (inGesture) savedPreview = true;
      try {
        await save(store.getState());
        onStatus(dirty ? { state: 'pending' } : { state: 'saved', at: now().toISOString() });
      } catch (e) {
        dirty = true; // keep it waiting: the next change or flush tries again
        onStatus({ state: 'error', error: e instanceof Error ? e.message : String(e) });
      }
    });
    last = saving;
    running.add(saving);
    void saving.then(() => running.delete(saving));
    return saving;
  };

  const unsubscribe = store.subscribe((kind) => {
    if (kind === 'preview') {
      inGesture = true;
      return;
    }
    inGesture = false;
    // A cancelled gesture needs a save only when a save stored one of its previews.
    if (kind === 'restore' && !savedPreview) return;
    savedPreview = false;
    dirty = true;
    onStatus({ state: 'pending' });
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => void run(), delayMs);
  });

  const saver: SaveOnChange = {
    flush: run,
    pending: () => dirty,
    dispose() {
      live.delete(saver);
      unsubscribe();
      void run();
    },
  };
  live.add(saver);
  return saver;
}

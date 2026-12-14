// Phase 2 saving (plan choice 5): after each committed change, with a short debounce, the whole
// project is written to IndexedDB. Previews during a gesture are not saved. Saves never overlap.
// Autosave with a recovery journal replaces this in Phase 7.
import type { Project } from '../model/schema';
import type { ProjectStore } from './store';

export type SaveStatus = { state: 'saved' } | { state: 'pending' } | { state: 'error'; error: string };

export interface SaveOnChange {
  /** Saves now if a change is waiting, and resolves when everything is written. */
  flush(): Promise<void>;
  dispose(): void;
}

export function saveOnChange(
  store: ProjectStore,
  save: (project: Project) => Promise<void>,
  onStatus: (status: SaveStatus) => void = () => {},
  delayMs = 300,
): SaveOnChange {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  let running: Promise<void> = Promise.resolve();

  const run = (): Promise<void> => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (!dirty) return running;
    dirty = false;
    running = running.then(async () => {
      try {
        await save(store.getState());
        onStatus(dirty ? { state: 'pending' } : { state: 'saved' });
      } catch (e) {
        dirty = true; // keep it waiting: the next change or flush tries again
        onStatus({ state: 'error', error: e instanceof Error ? e.message : String(e) });
      }
    });
    return running;
  };

  const unsubscribe = store.subscribe((kind) => {
    if (kind !== 'change') return;
    dirty = true;
    onStatus({ state: 'pending' });
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => void run(), delayMs);
  });

  return {
    flush: run,
    dispose() {
      unsubscribe();
      void run();
    },
  };
}

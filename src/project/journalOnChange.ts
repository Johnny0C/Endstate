// Writes every committed change of the open project to the recovery journal at once (stage 7.4),
// while saveOnChange writes the whole project a moment later. Previews during a gesture are not
// written; the gesture's end is one entry. A failed write is only lost recovery, never lost work:
// the save still follows.
import type { Patch } from 'immer';
import type { StoredJournalEntry } from '../storage/db';
import type { Covered } from '../storage/journal';
import type { ProjectStore } from './store';

export interface JournalOnChange {
  /** The entries written so far, for the save that is about to take the state as it is now. */
  covered(): Covered;
  dispose(): void;
}

export function journalOnChange(
  store: ProjectStore,
  append: (entry: Omit<StoredJournalEntry, 'n'>) => Promise<void>,
  session: string,
): JournalOnChange {
  let seq = 0;
  const unsubscribe = store.subscribe((kind, patches?: readonly Patch[]) => {
    if (kind !== 'change' || !patches) return;
    seq += 1;
    const state = store.getState();
    void append({ projectId: state.id, session, seq, at: state.modifiedAt, patches: [...patches] }).catch(() => {});
  });
  return {
    covered: () => ({ session, seq }),
    dispose: unsubscribe,
  };
}

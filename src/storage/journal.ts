// The recovery journal (stage 7.4, plan 7 choice 6, data model §10.1). Every committed change of an
// open project is appended at once, as its Immer patches. A save of the project removes the entries
// it covers, in the same transaction (projects.ts). Entries left when a project is opened are
// changes that never reached a save: the browser or the computer stopped first. They can be
// replayed onto the saved project, or thrown away.
import { applyPatches, enablePatches, type Patch } from 'immer';
import { parseProject } from '../model/load';
import type { Project } from '../model/schema';
import type { SketchDb, StoredJournalEntry } from './db';

enablePatches();

/** Which journal entries a save covers: those of this session up to and including `seq`. */
export interface Covered {
  session: string;
  seq: number;
}

export async function appendJournal(db: SketchDb, entry: Omit<StoredJournalEntry, 'n'>): Promise<void> {
  await db.journal.add(entry);
}

/** The project's entries, oldest first. */
export async function journalOf(db: SketchDb, projectId: string): Promise<StoredJournalEntry[]> {
  const rows = await db.journal.where('projectId').equals(projectId).toArray();
  return rows.sort((a, b) => (a.n ?? 0) - (b.n ?? 0));
}

/** Removes entries a save has written; runs inside the save's transaction. */
export async function clearCovered(db: SketchDb, projectId: string, covered: Covered | 'all'): Promise<void> {
  const rows = db.journal.where('projectId').equals(projectId);
  if (covered === 'all') await rows.delete();
  else await rows.filter((e) => e.session === covered.session && e.seq <= covered.seq).delete();
}

export async function clearJournal(db: SketchDb, projectId: string): Promise<void> {
  await db.transaction('rw', db.journal, () => clearCovered(db, projectId, 'all'));
}

export type ReplayResult = { ok: true; project: Project } | { ok: false; issues: string[] };

/**
 * Applies the entries to the saved project, in order, and checks the result as when a project is
 * loaded. modifiedAt becomes that of the last entry. Nothing is stored here.
 */
export function replayJournal(saved: Project, entries: readonly StoredJournalEntry[]): ReplayResult {
  let next: Project = saved;
  try {
    for (const e of entries) next = applyPatches(next, e.patches as Patch[]);
  } catch (e) {
    return { ok: false, issues: [e instanceof Error ? e.message : String(e)] };
  }
  const last = entries.at(-1);
  const loaded = parseProject(last ? { ...next, modifiedAt: last.at } : next);
  return loaded.ok ? { ok: true, project: loaded.project } : { ok: false, issues: loaded.issues };
}

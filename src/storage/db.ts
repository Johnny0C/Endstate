// Browser storage (data model §10.1): IndexedDB through Dexie. Phase 2 has the projects and
// sketches tables; meta came with the new database name (decision 39), and favorites with Dexie
// version 2 (decision 30), and graphicFavorites with version 3 (stage 5.4b). Version 4 (stage 7.4)
// adds the recovery journal and the templates table (filled in stage 7.5). This Dexie version
// number is not the project schemaVersion.
import Dexie, { type Table } from 'dexie';

/** A project without its sketches' objects. Stored as written; validated only when read back. */
export type StoredProject = Record<string, unknown> & { id: string };
/** One sketch's objects, so later autosave can write only the sketch that changed. */
export interface StoredSketch {
  id: string;
  projectId: string;
  objects: unknown;
}

/**
 * One committed change of an open project (journal.ts, stage 7.4): the Immer patches from the state
 * before it, in the order they were made. `session` and `seq` say which save covers it.
 */
export interface StoredJournalEntry {
  n?: number;
  projectId: string;
  session: string;
  seq: number;
  /** The project's modifiedAt after this change. */
  at: string;
  patches: unknown[];
}

/** A saved symbol, line or area (favorites.ts). Stored as written; validated only when read back. */
export type StoredFavorite = Record<string, unknown> & { id: string };

export const DB_NAME = 'endstate-db';
/** The database's name before the product was called Endstate. Copied once, never changed. */
export const OLD_DB_NAME = 'nato-sketch-tool';
/** The `meta` record that says the old database was dealt with. */
const COPIED = 'copiedFromOldDatabase';

export class SketchDb extends Dexie {
  projects!: Table<StoredProject, string>;
  sketches!: Table<StoredSketch, string>;
  meta!: Table<{ key: string; value: unknown }, string>;
  favorites!: Table<StoredFavorite, string>;
  graphicFavorites!: Table<StoredFavorite, string>;
  journal!: Table<StoredJournalEntry, number>;
  templates!: Table<Record<string, unknown> & { id: string }, string>;

  /** `oldName`: a database whose projects are copied in before this one is first used. */
  constructor(name: string = DB_NAME, oldName?: string) {
    super(name);
    this.version(1).stores({
      projects: 'id',
      sketches: 'id, projectId',
      meta: 'key',
    });
    this.version(2).stores({ favorites: 'id' }); // The other tables stay as they are.
    this.version(3).stores({ graphicFavorites: 'id' });
    this.version(4).stores({ journal: '++n, projectId', templates: 'id' });
    // Dexie holds every query back until this has finished. If it fails, opening fails and the
    // start screen says so: an empty list would look as if the projects were gone.
    if (oldName !== undefined) this.on('ready', (db) => copyOldDatabase(db as SketchDb, oldName));
  }
}

/**
 * Copies the projects of the old database, once. The mark is written together with the copy, so a
 * copy that was interrupted starts again, and a project deleted afterwards does not come back.
 */
async function copyOldDatabase(db: SketchDb, oldName: string): Promise<void> {
  if (await db.meta.get(COPIED)) return;
  let projects: StoredProject[] = [];
  let sketches: StoredSketch[] = [];
  if (await Dexie.exists(oldName)) {
    const old = new Dexie(oldName);
    try {
      await old.open();
      const has = (table: string) => old.tables.some((t) => t.name === table);
      if (has('projects')) projects = await old.table<StoredProject>('projects').toArray();
      if (has('sketches')) sketches = await old.table<StoredSketch>('sketches').toArray();
    } finally {
      old.close();
    }
  }
  await db.transaction('rw', db.projects, db.sketches, db.meta, async () => {
    if (await db.meta.get(COPIED)) return; // another tab was first
    await db.projects.bulkPut(projects);
    await db.sketches.bulkPut(sketches);
    await db.meta.put({ key: COPIED, value: { projects: projects.length } });
  });
}

let shared: SketchDb | undefined;

/** The app's database, opened on first use. */
export function getDb(): SketchDb {
  shared ??= new SketchDb(DB_NAME, OLD_DB_NAME);
  return shared;
}

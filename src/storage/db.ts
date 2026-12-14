// Browser storage (data model §10.1): IndexedDB through Dexie. Phase 2 has the projects and
// sketches tables. The templates, journal and meta tables come with autosave and recovery in
// Phase 7, as a new Dexie version. This Dexie version number is not the project schemaVersion.
import Dexie, { type Table } from 'dexie';

/** A project without its sketches' objects. Stored as written; validated only when read back. */
export type StoredProject = Record<string, unknown> & { id: string };
/** One sketch's objects, so later autosave can write only the sketch that changed. */
export interface StoredSketch {
  id: string;
  projectId: string;
  objects: unknown;
}

export const DB_NAME = 'nato-sketch-tool';

export class SketchDb extends Dexie {
  projects!: Table<StoredProject, string>;
  sketches!: Table<StoredSketch, string>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      projects: 'id',
      sketches: 'id, projectId',
    });
  }
}

let shared: SketchDb | undefined;

/** The app's database, opened on first use. */
export function getDb(): SketchDb {
  shared ??= new SketchDb();
  return shared;
}

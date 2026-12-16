// The move from the old database name to Endstate's (decision 39).
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { uuidv7 } from '../model/ids';
import { richProject } from '../test/fixtures';
import { SketchDb } from './db';
import { deleteProject, listProjects, loadProject, saveProject } from './projects';

let oldName: string;
let newName: string;
beforeEach(() => {
  oldName = `old-${uuidv7()}`;
  newName = `new-${uuidv7()}`;
});
afterEach(async () => {
  await Dexie.delete(oldName);
  await Dexie.delete(newName);
});

/** The old database as earlier versions made it: two tables, no `meta`. */
async function seedOld() {
  const project = richProject();
  const source = new SketchDb(`seed-${uuidv7()}`);
  await saveProject(source, project);
  const old = new Dexie(oldName);
  old.version(1).stores({ projects: 'id', sketches: 'id, projectId' });
  await old.table('projects').bulkAdd(await source.projects.toArray());
  await old.table('sketches').bulkAdd(await source.sketches.toArray());
  old.close();
  await source.delete();
  return project;
}

describe('copying the old database', () => {
  it('brings every project over unchanged and leaves the old database as it was', async () => {
    const project = await seedOld();
    const db = new SketchDb(newName, oldName);
    expect(await loadProject(db, project.id)).toEqual({ ok: true, project });
    db.close();
    const old = new SketchDb(oldName);
    expect(await old.projects.count()).toBe(1);
    expect(await old.sketches.count()).toBe(project.sketches.length);
    old.close();
  });

  it('copies once: a deleted project does not come back', async () => {
    const project = await seedOld();
    const first = new SketchDb(newName, oldName);
    await deleteProject(first, project.id);
    first.close();
    const second = new SketchDb(newName, oldName);
    expect(await listProjects(second)).toEqual([]);
    second.close();
  });

  it('two tabs at once give one copy', async () => {
    await seedOld();
    const tabs = [new SketchDb(newName, oldName), new SketchDb(newName, oldName)];
    const lists = await Promise.all(tabs.map((db) => listProjects(db)));
    expect(lists.map((l) => l.length)).toEqual([1, 1]);
    for (const db of tabs) db.close();
  });

  it('without an old database it starts empty and does not create one', async () => {
    const db = new SketchDb(newName, oldName);
    expect(await listProjects(db)).toEqual([]);
    expect(await Dexie.exists(oldName)).toBe(false);
    db.close();
  });
});

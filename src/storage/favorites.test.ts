// Favourites in browser storage (plan 4, stage 4.6).
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NewSymbol } from '../canvas/objectOps';
import { uuidv7 } from '../model/ids';
import { plainSidc } from '../symbols/sidc';
import { richProject } from '../test/fixtures';
import { SketchDb } from './db';
import { addFavorite, deleteFavorite, listFavorites, moveFavorite, renameFavorite } from './favorites';
import { loadProject, toRecords } from './projects';

let db: SketchDb;
beforeEach(() => {
  db = new SketchDb(`test-${uuidv7()}`);
});
afterEach(() => db.delete());

const symbol = (entity: string, modifiers = {}): NewSymbol => ({
  config: { sidc: plainSidc('10', entity), modifiers },
  sizeMm: 12,
});
const names = async () => (await listFavorites(db)).map((f) => f.name);

describe('favourites', () => {
  it('keeps the whole symbol: code, texts, rotation and size', async () => {
    const saved: NewSymbol = {
      config: { sidc: plainSidc('25', '130400'), modifiers: {}, rotation: 45 },
      sizeMm: 8,
    };
    await addFavorite(db, 'Main effort', saved);
    await addFavorite(db, 'Own company', symbol('121100', { T: 'A/11' }));
    expect((await listFavorites(db)).map((f) => f.symbol)).toEqual([saved, symbol('121100', { T: 'A/11' })]);
  });

  it('adds at the end, moves, renames and deletes', async () => {
    const a = await addFavorite(db, 'a', symbol('121100'));
    const b = await addFavorite(db, 'b', symbol('121100'));
    const c = await addFavorite(db, 'c', symbol('121100'));
    await moveFavorite(db, c, 'up');
    expect(await names()).toEqual(['a', 'c', 'b']);
    await moveFavorite(db, a, 'up'); // at the edge: nothing happens
    await moveFavorite(db, b, 'down');
    expect(await names()).toEqual(['a', 'c', 'b']);
    await moveFavorite(db, a, 'down');
    await renameFavorite(db, b, 'B');
    await deleteFavorite(db, c);
    await addFavorite(db, 'd', symbol('121100'));
    expect(await names()).toEqual(['a', 'B', 'd']);
  });

  it('lists a damaged record as such, without changing or losing it', async () => {
    await addFavorite(db, 'good', symbol('121100'));
    const damaged = { id: 'x', name: 'bad', order: 5, sidc: { version: '99' } };
    await db.favorites.add(damaged);
    expect((await listFavorites(db))[1]).toEqual({ id: 'x', name: 'bad' });
    expect(await db.favorites.get('x')).toEqual(damaged);
  });

  it('does not store what it could not read back', async () => {
    await expect(addFavorite(db, '  ', symbol('121100'))).rejects.toThrow();
    await expect(addFavorite(db, 'x', { ...symbol('121100'), sizeMm: 0 })).rejects.toThrow();
    expect(await names()).toEqual([]);
  });
});

it('a database of version 1 gets the new table and keeps its projects', async () => {
  const project = richProject();
  const { record, sketches } = toRecords(project);
  const name = `v1-${uuidv7()}`;
  const old = new Dexie(name);
  old.version(1).stores({ projects: 'id', sketches: 'id, projectId', meta: 'key' });
  await old.table('projects').add(record);
  await old.table('sketches').bulkAdd(sketches);
  old.close();
  const now = new SketchDb(name);
  expect(await loadProject(now, project.id)).toEqual({ ok: true, project });
  await addFavorite(now, 'a', symbol('121100'));
  expect(await now.favorites.count()).toBe(1);
  await now.delete();
});

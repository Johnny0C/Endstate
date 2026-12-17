// Favourites in browser storage (plan 4, stage 4.6).
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NewSymbol } from '../canvas/objectOps';
import { uuidv7 } from '../model/ids';
import { plainSidc } from '../symbols/sidc';
import { richProject } from '../test/fixtures';
import { SketchDb } from './db';
import { graphicStore, symbolStore } from './favorites';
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
const names = async () => (await symbolStore.list(db)).map((f) => f.name);

describe('favourites', () => {
  it('keeps the whole symbol: code, texts, rotation and size', async () => {
    const saved: NewSymbol = {
      config: { sidc: plainSidc('25', '130400'), modifiers: {}, rotation: 45 },
      sizeMm: 8,
    };
    await symbolStore.add(db, 'Main effort', saved);
    await symbolStore.add(db, 'Own company', symbol('121100', { T: 'A/11' }));
    expect((await symbolStore.list(db)).map((f) => f.item)).toEqual([saved, symbol('121100', { T: 'A/11' })]);
  });

  it('adds at the end, moves, renames and deletes', async () => {
    const a = await symbolStore.add(db, 'a', symbol('121100'));
    const b = await symbolStore.add(db, 'b', symbol('121100'));
    const c = await symbolStore.add(db, 'c', symbol('121100'));
    await symbolStore.move(db, c, 'up');
    expect(await names()).toEqual(['a', 'c', 'b']);
    await symbolStore.move(db, a, 'up'); // at the edge: nothing happens
    await symbolStore.move(db, b, 'down');
    expect(await names()).toEqual(['a', 'c', 'b']);
    await symbolStore.move(db, a, 'down');
    await symbolStore.rename(db, b, 'B');
    await symbolStore.remove(db, c);
    await symbolStore.add(db, 'd', symbol('121100'));
    expect(await names()).toEqual(['a', 'B', 'd']);
  });

  it('lists a damaged record as such, without changing or losing it', async () => {
    await symbolStore.add(db, 'good', symbol('121100'));
    const damaged = { id: 'x', name: 'bad', order: 5, sidc: { version: '99' } };
    await db.favorites.add(damaged);
    expect((await symbolStore.list(db))[1]).toEqual({ id: 'x', name: 'bad' });
    expect(await db.favorites.get('x')).toEqual(damaged);
  });

  it('does not store what it could not read back', async () => {
    await expect(symbolStore.add(db, '  ', symbol('121100'))).rejects.toThrow();
    await expect(symbolStore.add(db, 'x', { ...symbol('121100'), sizeMm: 0 })).rejects.toThrow();
    expect(await names()).toEqual([]);
  });
});

it('lines and areas have a list of their own, without points or layer', async () => {
  const axis = { sidc: plainSidc('25', '151403'), modifiers: { T: 'Blue' }, smooth: true, labelMm: 4 };
  const placed = { ...axis, id: 'x', layerId: 'y', points: [{ x: 1, y: 2 }] };
  await graphicStore.add(db, 'Main axis', placed);
  await symbolStore.add(db, 'a', symbol('121100'));
  expect((await graphicStore.list(db)).map((f) => [f.name, f.item])).toEqual([['Main axis', axis]]);
  expect(await names()).toEqual(['a']);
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
  await symbolStore.add(now, 'a', symbol('121100'));
  expect(await now.favorites.count()).toBe(1);
  expect(await now.graphicFavorites.count()).toBe(0);
  await now.delete();
});

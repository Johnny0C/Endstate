// The recovery journal (stage 7.4): replaying unsaved changes, clearing them with a save, and an
// older database opening with the new tables.
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { uuidv7 } from '../model/ids';
import { journalOnChange } from '../project/journalOnChange';
import { flushAllSaves, saveOnChange } from '../project/saveOnChange';
import { createProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { SketchDb } from './db';
import { appendJournal, clearJournal, journalOf, replayJournal } from './journal';
import { deleteProject, loadProject, rawProject, saveProject } from './projects';

let db: SketchDb;
beforeEach(() => {
  db = new SketchDb(`test-${uuidv7()}`);
});
afterEach(async () => {
  await db.delete();
});

/** A stored project with a store, a journal and a saver as the workspace has them. */
async function open(delayMs = 60_000) {
  const p = richProject();
  await saveProject(db, p);
  const store = createProjectStore(p);
  const journal = journalOnChange(store, (e) => appendJournal(db, e), 'session-1');
  const saver = saveOnChange(store, (x) => saveProject(db, x, journal.covered()), () => {}, delayMs);
  return { p, store, journal, saver };
}
const settle = () => new Promise((ok) => setTimeout(ok, 20));

describe('recovery journal', () => {
  it('holds every change until a save, and replaying it gives the project as it was on screen', async () => {
    const { p, store, saver, journal } = await open();
    store.commit((d) => void (d.title = 'Na crash'));
    store.commit((d) => void (d.sheet.frames[0]!.x = 42));
    store.preview((d) => void (d.sheet.frames[0]!.y = 7));
    store.preview((d) => void (d.sheet.frames[0]!.y = 9));
    store.endGesture();
    store.undo();
    store.redo();
    store.commit((d) => void d.sheet.frames.pop());
    await settle();
    // The browser stops here: nothing was saved, so the stored project is the old one.
    const stored = await loadProject(db, p.id);
    expect(stored.ok && stored.project.title).toBe(p.title);
    const entries = await journalOf(db, p.id);
    expect(entries.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    const replayed = replayJournal(stored.ok ? stored.project : p, entries);
    expect(replayed).toEqual({ ok: true, project: store.getState() });
    saver.dispose();
    journal.dispose();
  });

  it('a save removes what it covers, in the same transaction, and keeps later changes', async () => {
    const { p, store, saver, journal } = await open();
    store.commit((d) => void (d.title = 'Opgeslagen'));
    await saver.flush();
    expect(await journalOf(db, p.id)).toEqual([]);
    store.commit((d) => void (d.title = 'Niet opgeslagen'));
    await settle();
    const left = await journalOf(db, p.id);
    expect(left.map((e) => e.seq)).toEqual([2]);
    const stored = await loadProject(db, p.id);
    const replayed = replayJournal(stored.ok ? stored.project : p, left);
    expect(replayed.ok && replayed.project.title).toBe('Niet opgeslagen');
    await saver.flush();
    expect(await journalOf(db, p.id)).toEqual([]);
    saver.dispose();
    journal.dispose();
  });

  it('leaving the project saves and empties the journal', async () => {
    const { p, store, saver, journal } = await open();
    store.commit((d) => void (d.title = 'Weg'));
    saver.dispose();
    journal.dispose();
    await saver.flush();
    expect(await journalOf(db, p.id)).toEqual([]);
  });

  it('refuses a replay that does not fit the saved project, or breaks the rules, and stores nothing', async () => {
    const p = richProject();
    const misfit = [{ projectId: p.id, session: 's', seq: 1, at: p.modifiedAt, patches: [{ op: 'replace', path: ['sketches', 99, 'name'], value: 'x' }] }];
    expect(replayJournal(p, misfit).ok).toBe(false);
    const invalid = [{ projectId: p.id, session: 's', seq: 1, at: p.modifiedAt, patches: [{ op: 'replace', path: ['title'], value: 5 }] }];
    expect(replayJournal(p, invalid).ok).toBe(false);
  });

  it('is cleared on request and with the project', async () => {
    const { p, store, saver, journal } = await open();
    store.commit((d) => void (d.title = 'A'));
    await settle();
    await clearJournal(db, p.id);
    expect(await journalOf(db, p.id)).toEqual([]);
    store.commit((d) => void (d.title = 'B'));
    await settle();
    journal.dispose();
    await deleteProject(db, p.id);
    expect(await journalOf(db, p.id)).toEqual([]);
    saver.dispose();
  });
});

describe('reload after an update', () => {
  it('flushAllSaves stores every waiting change, and says when one could not be stored', async () => {
    const { p, store, saver, journal } = await open();
    store.commit((d) => void (d.title = 'Voor de update'));
    expect(await flushAllSaves()).toBe(true);
    const stored = await loadProject(db, p.id);
    expect(stored.ok && stored.project.title).toBe('Voor de update');
    saver.dispose();
    journal.dispose();

    const failing = saveOnChange(store, () => Promise.reject(new Error('QuotaExceededError')), () => {}, 60_000);
    store.commit((d) => void (d.title = 'Vol'));
    expect(await flushAllSaves()).toBe(false);
    failing.dispose();
  });
});

describe('a damaged project', () => {
  it('can be read as stored, objects included, without any check', async () => {
    const p = richProject();
    await saveProject(db, p);
    await db.projects.update(p.id, { paper: 'A4' });
    const raw = await rawProject(db, p.id);
    expect(raw?.paper).toBe('A4');
    expect((raw?.sketches as { objects: unknown }[]).map((s) => s.objects)).toEqual(p.sketches.map((s) => s.objects));
    expect(await rawProject(db, 'missing')).toBeUndefined();
  });
});

describe('older databases', () => {
  it('a database made by Dexie version 3 opens with its data, and gets the journal', async () => {
    const name = `v3-${uuidv7()}`;
    const p = richProject();
    const seed = new SketchDb(`seed-${uuidv7()}`);
    await saveProject(seed, p);
    const old = new Dexie(name);
    old.version(1).stores({ projects: 'id', sketches: 'id, projectId', meta: 'key' });
    old.version(2).stores({ favorites: 'id' });
    old.version(3).stores({ graphicFavorites: 'id' });
    await old.table('projects').bulkAdd(await seed.projects.toArray());
    await old.table('sketches').bulkAdd(await seed.sketches.toArray());
    await old.table('favorites').add({ id: 'f1', name: 'Infanterie' });
    old.close();
    await seed.delete();

    const db3 = new SketchDb(name);
    try {
      expect(await loadProject(db3, p.id)).toEqual({ ok: true, project: p });
      expect(await db3.favorites.get('f1')).toEqual({ id: 'f1', name: 'Infanterie' });
      await appendJournal(db3, { projectId: p.id, session: 's', seq: 1, at: p.modifiedAt, patches: [] });
      expect((await journalOf(db3, p.id)).length).toBe(1);
      expect(db3.verno).toBe(4);
    } finally {
      await db3.delete();
    }
  });
});

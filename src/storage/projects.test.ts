// Save/load round-trips in IndexedDB (fake-indexeddb), and refusal of invalid stored data.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuidv7 } from '../model/ids';
import { createProject } from '../project/factory';
import { savesSettled, saveOnChange, type SaveStatus } from '../project/saveOnChange';
import { createProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { SketchDb } from './db';
import { deleteProject, listProjects, loadProject, saveProject } from './projects';

let db: SketchDb;
beforeEach(() => {
  db = new SketchDb(`test-${uuidv7()}`);
});
afterEach(async () => {
  await db.delete();
});

describe('save and load', () => {
  it('round-trips the rich project unchanged', async () => {
    const p = richProject();
    await saveProject(db, p);
    expect(await loadProject(db, p.id)).toEqual({ ok: true, project: p });
  });

  it('stores objects per sketch, not in the project record (data model §10.1)', async () => {
    const p = richProject();
    await saveProject(db, p);
    const record = await db.projects.get(p.id);
    expect((record?.sketches as object[]).every((s) => !('objects' in s))).toBe(true);
    const sketches = await db.sketches.where('projectId').equals(p.id).toArray();
    expect(sketches.map((s) => s.id).sort()).toEqual(p.sketches.map((s) => s.id).sort());
    expect(sketches.find((s) => s.id === p.sketches[0]!.id)?.objects).toEqual(p.sketches[0]!.objects);
  });

  it('round-trips both new-project kinds', async () => {
    for (const mode of ['planningSheet', 'blankCanvas'] as const) {
      const p = createProject({ mode, paper: { kind: 'custom', widthMm: 800, heightMm: 500 } });
      await saveProject(db, p);
      expect(await loadProject(db, p.id)).toEqual({ ok: true, project: p });
    }
  });

  it('removes the records of sketches the project no longer has', async () => {
    const p = richProject();
    await saveProject(db, p);
    const removed = p.sketches.shift()!;
    p.sheet.frames = [];
    delete p.tasks[0]!.sketchId;
    p.timeline.entries = p.timeline.entries.filter((e) => e.sketchId !== removed.id);
    await saveProject(db, p);
    expect(await db.sketches.get(removed.id)).toBeUndefined();
    expect(await loadProject(db, p.id)).toEqual({ ok: true, project: p });
  });

  it('reports a project that does not exist', async () => {
    expect(await loadProject(db, uuidv7())).toMatchObject({ ok: false, reason: 'notFound' });
  });
});

describe('invalid stored data is refused and reported, never fixed silently', () => {
  it('refuses a damaged record and leaves it exactly as stored', async () => {
    const p = richProject();
    await saveProject(db, p);
    await db.projects.update(p.id, { title: 42 });
    const before = await db.projects.get(p.id);
    const r = await loadProject(db, p.id);
    expect(r).toEqual({ ok: false, reason: 'invalid', issues: [expect.stringMatching(/^title: /)] });
    expect(await db.projects.get(p.id)).toEqual(before);
  });

  it('refuses damaged objects in a sketch record', async () => {
    const p = richProject();
    await saveProject(db, p);
    const sketchId = p.sketches[0]!.id;
    await db.sketches.update(sketchId, { objects: [{ kind: 'symbol' }] });
    const r = await loadProject(db, p.id);
    expect(r.ok).toBe(false);
    expect(r.ok ? [] : r.issues).toEqual(
      expect.arrayContaining([expect.stringMatching(/^sketches\[0\]\.objects\[0\]/)]),
    );
  });

  it('refuses a project whose sketch record is missing, instead of loading an empty sketch', async () => {
    const p = richProject();
    await saveProject(db, p);
    await db.sketches.delete(p.sketches[1]!.id);
    expect(await loadProject(db, p.id)).toEqual({
      ok: false,
      reason: 'invalid',
      issues: [expect.stringContaining('stored objects of sketch')],
    });
  });

  it('refuses a newer schema version with the agreed message', async () => {
    const p = richProject();
    await saveProject(db, p);
    await db.projects.update(p.id, { schemaVersion: 2 });
    expect(await loadProject(db, p.id)).toMatchObject({ ok: false, reason: 'newerVersion' });
  });

  it('lists a damaged record as damaged, so it can be seen and deleted', async () => {
    await db.projects.put({ id: 'broken-1', title: 'Kapot' });
    const list = await listProjects(db);
    expect(list).toEqual([{ id: 'broken-1', title: 'Kapot', damaged: true }]);
    await deleteProject(db, 'broken-1');
    expect(await listProjects(db)).toEqual([]);
  });
});

describe('list and delete', () => {
  it('lists title, paper and last change, most recent first', async () => {
    const older = createProject({
      mode: 'planningSheet',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
      title: 'Oud',
      now: new Date('2026-12-01T10:00:00Z'),
    });
    const newer = createProject({
      mode: 'blankCanvas',
      paper: { kind: 'iso', size: 'A3', orientation: 'landscape' },
      title: 'Nieuw',
      now: new Date('2026-12-14T10:00:00Z'),
    });
    await saveProject(db, older);
    await saveProject(db, newer);
    expect(await listProjects(db)).toEqual([
      { id: newer.id, title: 'Nieuw', paper: newer.paper, createdAt: newer.createdAt, modifiedAt: newer.modifiedAt, damaged: false },
      { id: older.id, title: 'Oud', paper: older.paper, createdAt: older.createdAt, modifiedAt: older.modifiedAt, damaged: false },
    ]);
  });

  it('delete removes the project and all its sketch records, and nothing else', async () => {
    const a = richProject();
    const b = createProject({
      mode: 'blankCanvas',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
    });
    await saveProject(db, a);
    await saveProject(db, b);
    await deleteProject(db, a.id);
    expect(await db.projects.get(a.id)).toBeUndefined();
    expect(await db.sketches.where('projectId').equals(a.id).count()).toBe(0);
    expect(await loadProject(db, b.id)).toEqual({ ok: true, project: b });
  });
});

describe('saving after each change (Phase 2)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // Fake timers stall fake-indexeddb, so the debounce is tested with an in-memory save, and the
  // write to IndexedDB in the next test with real timers.
  it('debounces committed changes, skips previews, and saves the latest state', async () => {
    vi.useFakeTimers();
    const store = createProjectStore(richProject());
    const saves: string[] = [];
    const statuses: SaveStatus['state'][] = [];
    const saver = saveOnChange(
      store,
      async (project) => void saves.push(`${project.title}@${project.sheet.frames[0]!.x}`),
      (s) => statuses.push(s.state),
      300,
    );
    store.preview((d) => void (d.sheet.frames[0]!.x = 50));
    expect(statuses).toEqual([]);
    store.endGesture();
    store.commit((d) => void (d.title = 'A'));
    store.commit((d) => void (d.title = 'B'));
    await vi.advanceTimersByTimeAsync(299);
    expect(saves).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(saves).toEqual(['B@50']);
    expect(statuses.at(-1)).toBe('saved');
    saver.dispose();
  });

  it('writes the changed project to IndexedDB, and dispose saves what is still waiting', async () => {
    const p = richProject();
    await saveProject(db, p);
    const store = createProjectStore(p);
    const saver = saveOnChange(
      store,
      (project) => saveProject(db, project),
      () => {},
      10_000,
    );
    store.commit((d) => void (d.title = 'Gewijzigd'));
    saver.dispose();
    await saver.flush();
    const loaded = await loadProject(db, p.id);
    expect(loaded.ok && loaded.project.title).toBe('Gewijzigd');
  });

  it('lets the start screen wait for the last change of a project that is being left', async () => {
    const store = createProjectStore(richProject());
    let saved = false;
    const slow = async () => {
      await new Promise((ok) => setTimeout(ok, 20));
      saved = true;
    };
    const saver = saveOnChange(store, slow, () => {}, 10_000);
    store.commit((d) => void (d.title = 'Laatste'));
    saver.dispose();
    await savesSettled();
    expect(saved).toBe(true);
  });

  it('reports a failed save and retries on flush', async () => {
    const store = createProjectStore(richProject());
    let fail = true;
    const statuses: SaveStatus[] = [];
    const saver = saveOnChange(
      store,
      async () => {
        if (fail) throw new Error('QuotaExceededError');
      },
      (s) => statuses.push(s),
      0,
    );
    store.commit((d) => void (d.title = 'A'));
    await saver.flush();
    expect(statuses.at(-1)).toEqual({ state: 'error', error: 'QuotaExceededError' });
    fail = false;
    await saver.flush();
    expect(statuses.at(-1)).toEqual({ state: 'saved' });
    saver.dispose();
  });
});

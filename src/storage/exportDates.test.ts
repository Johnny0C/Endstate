// Export dates and the backup note (stage 7.3, plan 7 choice 10).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { uuidv7 } from '../model/ids';
import { richProject } from '../test/fixtures';
import { SketchDb } from './db';
import { exportDates, needsBackup, recordExport } from './exportDates';
import { deleteProject, saveProject } from './projects';

let db: SketchDb;
beforeEach(() => {
  db = new SketchDb(`test-${uuidv7()}`);
});
afterEach(async () => {
  await db.delete();
});

describe('export dates', () => {
  it('are kept per project in this browser, and the latest one counts', async () => {
    await recordExport(db, 'a', '2026-12-10T10:00:00+01:00');
    await recordExport(db, 'a', '2026-12-12T10:00:00+01:00');
    await recordExport(db, 'b', '2026-12-11T10:00:00+01:00');
    await db.meta.put({ key: 'copiedFromOldDatabase', value: { projects: 0 } });
    const dates = await exportDates(db);
    expect([...dates].sort()).toEqual([
      ['a', '2026-12-12T10:00:00+01:00'],
      ['b', '2026-12-11T10:00:00+01:00'],
    ]);
  });

  it('are forgotten when the project is deleted', async () => {
    const p = richProject();
    await saveProject(db, p);
    await recordExport(db, p.id, '2026-12-12T10:00:00+01:00');
    await deleteProject(db, p.id);
    expect((await exportDates(db)).size).toBe(0);
  });
});

describe('backup note', () => {
  const now = new Date('2026-12-19T12:00:00+01:00');
  const created = '2026-12-01T12:00:00+01:00';

  it('is shown for a project never exported, from 7 days after it was created', () => {
    expect(needsBackup({ createdAt: '2026-12-12T12:00:00+01:00', modifiedAt: created }, undefined, now)).toBe(true);
    expect(needsBackup({ createdAt: '2026-12-12T12:00:01+01:00', modifiedAt: created }, undefined, now)).toBe(false);
  });

  it('is shown when changes are in no file and the last export is 7 days old or more', () => {
    const p = { createdAt: created, modifiedAt: '2026-12-18T09:00:00+01:00' };
    expect(needsBackup(p, '2026-12-11T12:00:00+01:00', now)).toBe(true);
    expect(needsBackup(p, '2026-12-13T12:00:00+01:00', now)).toBe(false);
  });

  it('is not shown for a project that has not changed since its last export, however old', () => {
    const p = { createdAt: created, modifiedAt: '2026-12-02T09:00:00+01:00' };
    expect(needsBackup(p, '2026-12-02T09:00:00+01:00', now)).toBe(false);
    expect(needsBackup(p, '2026-12-03T09:00:00+01:00', now)).toBe(false);
  });

  it('falls back to the last change when the creation time is missing', () => {
    expect(needsBackup({ modifiedAt: '2026-12-01T12:00:00+01:00' }, undefined, now)).toBe(true);
    expect(needsBackup({}, undefined, now)).toBe(false);
  });
});

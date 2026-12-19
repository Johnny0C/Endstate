// Templates in IndexedDB (fake-indexeddb, stage 7.5): save, list by name, damaged records, rename,
// delete; only a template that passes the checks is stored.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { uuidv7 } from '../model/ids';
import { templateFromProject } from '../project/projectTemplate';
import { richProject } from '../test/fixtures';
import { SketchDb } from './db';
import { deleteTemplate, listTemplates, loadTemplate, renameTemplate, saveTemplate } from './templates';

let db: SketchDb;
beforeEach(() => {
  db = new SketchDb(`test-${uuidv7()}`);
});
afterEach(async () => {
  await db.delete();
});

const make = (name: string) => templateFromProject(richProject(), name, () => uuidv7());

describe('templates in the browser', () => {
  it('saves and reads back the same template', async () => {
    const tpl = make('Brigade');
    await saveTemplate(db, tpl);
    expect(await loadTemplate(db, tpl.id)).toEqual(tpl);
    expect(await loadTemplate(db, 'nope')).toBeUndefined();
  });

  it('lists by name, and a damaged record as damaged (no template), never removed', async () => {
    await saveTemplate(db, make('zulu'));
    await saveTemplate(db, make('Alfa'));
    await db.templates.put({ id: 'broken', name: 'Mike', schemaVersion: 1 });
    const list = await listTemplates(db);
    expect(list.map((x) => x.name)).toEqual(['Alfa', 'Mike', 'zulu']);
    expect(list.map((x) => x.template !== undefined)).toEqual([true, false, true]);
    expect(await loadTemplate(db, 'broken')).toBeUndefined();
    expect(await db.templates.count()).toBe(3);
  });

  it('refuses to store a template with content in its layers', async () => {
    const tpl = make('Vol');
    const layer = tpl.sketches.flatMap((s) => s.layerTree).find((n) => n.kind === 'layer')!;
    if (layer.kind === 'layer') layer.objectIds = ['obj-1'];
    await expect(saveTemplate(db, tpl)).rejects.toThrow();
    expect(await db.templates.count()).toBe(0);
  });

  it('renames (trimmed) and deletes', async () => {
    const tpl = make('Oud');
    await saveTemplate(db, tpl);
    expect(await renameTemplate(db, tpl.id, '  Nieuw ')).toBe(true);
    expect((await loadTemplate(db, tpl.id))?.name).toBe('Nieuw');
    expect(await renameTemplate(db, 'nope', 'X')).toBe(false);
    await deleteTemplate(db, tpl.id);
    expect(await listTemplates(db)).toEqual([]);
  });
});

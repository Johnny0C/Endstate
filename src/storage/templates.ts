// Project templates in this browser (data model §9, stage 7.5): the `templates` table of Dexie
// version 4, one record per template, stored whole (a template has no objects, so it is small).
// Like projects, every record is checked when read back: one that fails is listed as damaged, never
// repaired or removed without the user.
import { parseTemplate } from '../model/load';
import { ProjectTemplateSchema, type ProjectTemplate } from '../model/schema';
import type { SketchDb } from './db';

export interface TemplateSummary {
  id: string;
  /** The stored name, also of a damaged record when it has one. */
  name: string;
  /** Missing when the record does not pass the checks: it can only be deleted. */
  template?: ProjectTemplate;
}

/** Stores a template (new or changed). Only a template that passes every check is written. */
export async function saveTemplate(db: SketchDb, template: ProjectTemplate): Promise<void> {
  await db.templates.put(ProjectTemplateSchema.parse(template));
}

/** The stored templates, by name. */
export async function listTemplates(db: SketchDb): Promise<TemplateSummary[]> {
  const records = await db.templates.toArray();
  return records
    .map((r): TemplateSummary => {
      const loaded = parseTemplate(r);
      if (loaded.ok) return { id: r.id, name: loaded.template.name, template: loaded.template };
      return { id: r.id, name: typeof r.name === 'string' ? r.name : '' };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}

/** One stored template, checked; undefined when it is not stored or does not pass the checks. */
export async function loadTemplate(db: SketchDb, id: string): Promise<ProjectTemplate | undefined> {
  const record = await db.templates.get(id);
  if (!record) return undefined;
  const loaded = parseTemplate(record);
  return loaded.ok ? loaded.template : undefined;
}

/** Renames a stored template. False when it is not stored or does not pass the checks. */
export async function renameTemplate(db: SketchDb, id: string, name: string): Promise<boolean> {
  return db.transaction('rw', db.templates, async () => {
    const template = await loadTemplate(db, id);
    if (!template) return false;
    await saveTemplate(db, { ...template, name: name.trim() });
    return true;
  });
}

export async function deleteTemplate(db: SketchDb, id: string): Promise<void> {
  await db.templates.delete(id);
}

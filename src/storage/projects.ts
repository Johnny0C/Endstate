// Save, load, list and delete projects in IndexedDB. Everything read back goes through
// parseProject (version check, migrations, Zod). Invalid data is reported, never repaired.
import { z } from 'zod';
import { t } from '../i18n/t';
import { parseProject, type LoadFailure, type LoadResult } from '../model/load';
import { PaperSchema, type Project } from '../model/schema';
import type { Paper } from '../model/paper';
import { isoInAmsterdam } from '../model/time';
import type { SketchDb, StoredProject, StoredSketch } from './db';
import { forgetExport } from './exportDates';
import { clearCovered, type Covered } from './journal';
import { copyOfProject } from './projectFile';

/** Splits a project into its records: the project without objects, and one record per sketch. */
export function toRecords(project: Project): { record: StoredProject; sketches: StoredSketch[] } {
  const record: StoredProject = {
    ...project,
    sketches: project.sketches.map(({ objects: _objects, ...rest }) => rest),
  };
  const sketches = project.sketches.map((s) => ({ id: s.id, projectId: project.id, objects: s.objects }));
  return { record, sketches };
}

/**
 * Writes the whole project in one transaction, and removes records of sketches it no longer has.
 * `covered`: the recovery journal entries this state includes (stage 7.4), removed in the same
 * transaction, so the journal never holds a change that is also saved, nor loses one that is not.
 */
export async function saveProject(db: SketchDb, project: Project, covered?: Covered | 'all'): Promise<void> {
  const { record, sketches } = toRecords(project);
  await db.transaction('rw', db.projects, db.sketches, db.journal, async () => {
    await db.projects.put(record);
    await db.sketches.bulkPut(sketches);
    const keep = new Set(sketches.map((s) => s.id));
    const stale = (await db.sketches.where('projectId').equals(project.id).primaryKeys()).filter(
      (k) => !keep.has(k),
    );
    if (stale.length) await db.sketches.bulkDelete(stale);
    if (covered) await clearCovered(db, project.id, covered);
  });
}

export type StoredLoadResult = LoadResult | { ok: false; reason: 'notFound'; issues: string[] };

/** Reads a project back and validates it. Missing sketch records are a problem, not an empty sketch. */
export async function loadProject(db: SketchDb, id: string): Promise<StoredLoadResult> {
  const [record, sketchRecords] = await db.transaction('r', db.projects, db.sketches, () =>
    Promise.all([db.projects.get(id), db.sketches.where('projectId').equals(id).toArray()]),
  );
  if (!record) return { ok: false, reason: 'notFound', issues: [] };

  const objectsBySketch = new Map(sketchRecords.map((s) => [s.id, s.objects]));
  const missing: string[] = [];
  const sketches = Array.isArray(record.sketches)
    ? record.sketches.map((s: unknown, i: number) => {
        if (!s || typeof s !== 'object') return s;
        const sketchId = (s as { id?: unknown }).id;
        if (typeof sketchId !== 'string' || !objectsBySketch.has(sketchId)) {
          missing.push(`sketches[${i}]: ${t('storage.sketchObjectsMissing', { id: String(sketchId) })}`);
          return s;
        }
        return { ...s, objects: objectsBySketch.get(sketchId) };
      })
    : record.sketches;
  if (missing.length) return { ok: false, reason: 'invalid', issues: missing } satisfies LoadFailure;
  return parseProject({ ...record, sketches });
}

/** Deletes the project, its sketches, its export date (7.3) and its journal (7.4), in one transaction. */
export async function deleteProject(db: SketchDb, id: string): Promise<void> {
  await db.transaction('rw', [db.projects, db.sketches, db.meta, db.journal], async () => {
    await db.projects.delete(id);
    await db.sketches.where('projectId').equals(id).delete();
    await forgetExport(db, id);
    await clearCovered(db, id, 'all');
  });
}

/**
 * The stored project as it is, objects included, without any check: for exporting a project that
 * does not pass the checks, so its data is not lost (data model §10.1). Undefined when not stored.
 */
export async function rawProject(db: SketchDb, id: string): Promise<StoredProject | undefined> {
  const [record, sketchRecords] = await db.transaction('r', db.projects, db.sketches, () =>
    Promise.all([db.projects.get(id), db.sketches.where('projectId').equals(id).toArray()]),
  );
  if (!record) return undefined;
  const objects = new Map(sketchRecords.map((s) => [s.id, s.objects]));
  const sketches = Array.isArray(record.sketches)
    ? record.sketches.map((s: unknown) => {
        const sketchId = s && typeof s === 'object' ? (s as { id?: unknown }).id : undefined;
        return typeof sketchId === 'string' && objects.has(sketchId) ? { ...(s as object), objects: objects.get(sketchId) } : s;
      })
    : record.sketches;
  return { ...record, sketches };
}

export type ChangeResult = { ok: true; project: Project } | { ok: false; issues: string[] };

const failed = (r: Exclude<StoredLoadResult, { ok: true }>): ChangeResult => ({
  ok: false,
  issues: r.reason === 'notFound' ? [t('project.notFound')] : r.issues,
});

/**
 * Stores a duplicate of a stored project (plan 7, choice 5) and returns it. Only a project that
 * passes every check is copied, so a duplicate never starts out damaged.
 */
export async function duplicateProject(
  db: SketchDb,
  id: string,
  newId: () => string,
  now: Date = new Date(),
): Promise<ChangeResult> {
  const loaded = await loadProject(db, id);
  if (!loaded.ok) return failed(loaded);
  const copy = copyOfProject(loaded.project, newId, now);
  await saveProject(db, copy);
  return { ok: true, project: copy };
}

/** Renames a stored project from the start screen. It counts as a change (modifiedAt), as in the workspace. */
export async function renameProject(
  db: SketchDb,
  id: string,
  title: string,
  now: Date = new Date(),
): Promise<ChangeResult> {
  const loaded = await loadProject(db, id);
  if (!loaded.ok) return failed(loaded);
  const project = { ...loaded.project, title, modifiedAt: isoInAmsterdam(now) };
  await saveProject(db, project);
  return { ok: true, project };
}

export interface ProjectSummary {
  id: string;
  title: string;
  paper?: Paper;
  createdAt?: string;
  modifiedAt?: string;
  /** The record does not even have a readable title, paper and date. It cannot be opened. */
  damaged: boolean;
}

const SummarySchema = z.object({
  title: z.string(),
  paper: PaperSchema,
  // Only shown: without it the project is still listed normally.
  createdAt: z.iso.datetime({ offset: true }).optional().catch(undefined),
  modifiedAt: z.iso.datetime({ offset: true }),
});

/**
 * Lists the stored projects, most recently changed first. Only the summary fields are checked
 * here; the full validation runs when a project is opened. Damaged records are listed as such,
 * so the user can see and delete them.
 */
export async function listProjects(db: SketchDb): Promise<ProjectSummary[]> {
  const records = await db.projects.toArray();
  const out = records.map((r): ProjectSummary => {
    const s = SummarySchema.safeParse(r);
    if (!s.success) return { id: r.id, title: typeof r.title === 'string' ? r.title : '', damaged: true };
    return {
      id: r.id,
      title: s.data.title,
      paper: s.data.paper,
      ...(s.data.createdAt === undefined ? {} : { createdAt: s.data.createdAt }),
      modifiedAt: s.data.modifiedAt,
      damaged: false,
    };
  });
  const time = (p: ProjectSummary) => (p.modifiedAt ? Date.parse(p.modifiedAt) : 0);
  return out.sort((a, b) => time(b) - time(a));
}

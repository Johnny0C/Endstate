// When each project was last exported as a file (stage 7.3, plan 7 choice 10). Kept in the `meta`
// table of this browser, not in the project: it is no undo step and does not travel in the file.
import type { SketchDb } from './db';

const PREFIX = 'lastExport:';
const keyOf = (projectId: string) => `${PREFIX}${projectId}`;

/** Days without an export after which the start screen suggests one. */
export const BACKUP_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Stores that the project was exported at `at` (ISO time). */
export async function recordExport(db: SketchDb, projectId: string, at: string): Promise<void> {
  await db.meta.put({ key: keyOf(projectId), value: at });
}

/** The last export time of every project that has one, by project id. */
export async function exportDates(db: SketchDb): Promise<Map<string, string>> {
  const rows = await db.meta.where('key').startsWith(PREFIX).toArray();
  return new Map(
    rows.filter((r) => typeof r.value === 'string').map((r) => [r.key.slice(PREFIX.length), r.value as string]),
  );
}

/** Forgets the export time; used when the project itself is deleted. */
export async function forgetExport(db: SketchDb, projectId: string): Promise<void> {
  await db.meta.delete(keyOf(projectId));
}

/**
 * Whether to suggest exporting a backup: the project has changes that are in no exported file, and
 * it has been at least 7 days since the last export (or, never exported, since it was created).
 * A project that has not changed since its last export needs no new file, however old that is.
 */
export function needsBackup(
  p: { createdAt?: string | undefined; modifiedAt?: string | undefined },
  lastExport: string | undefined,
  now: Date,
): boolean {
  const changed = p.modifiedAt === undefined ? Number.NaN : Date.parse(p.modifiedAt);
  const exported = lastExport === undefined ? Number.NaN : Date.parse(lastExport);
  if (!Number.isNaN(exported) && !(changed > exported)) return false;
  const since = Number.isNaN(exported) ? Date.parse(p.createdAt ?? p.modifiedAt ?? '') : exported;
  if (Number.isNaN(since)) return false;
  return now.getTime() - since >= BACKUP_DAYS * DAY_MS;
}

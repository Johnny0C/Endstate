// Loading stored or imported project data (data model §10.3): check the version, run migrations,
// validate with Zod. Invalid data is refused and reported, never repaired.
import { t } from '../i18n/t';
import { CURRENT_SCHEMA_VERSION, ProjectSchema, type Project } from './schema';
import { formatIssues } from './template';

/** A migration turns version n into n + 1. Pure. Each one gets a test with a stored fixture. */
export type Migration = (data: Record<string, unknown>) => Record<string, unknown>;

/** Keyed by the version they migrate FROM. None yet: the format stays at 1 until the first release. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

export type LoadFailure = { ok: false; reason: 'newerVersion' | 'invalid'; issues: string[] };
export type LoadResult = { ok: true; project: Project } | LoadFailure;

export function parseProject(
  raw: unknown,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  current: number = CURRENT_SCHEMA_VERSION,
): LoadResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'invalid', issues: [t('validation.notAnObject')] };
  }
  let data = raw as Record<string, unknown>;
  const version = data.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, reason: 'invalid', issues: [t('validation.schemaVersion')] };
  }
  if (version > current) return { ok: false, reason: 'newerVersion', issues: [t('load.newerVersion')] };
  for (let v = version; v < current; v++) {
    const step = migrations[v];
    if (!step) return { ok: false, reason: 'invalid', issues: [t('validation.noMigration', { from: v })] };
    data = { ...step(data), schemaVersion: v + 1 };
  }
  const parsed = ProjectSchema.safeParse(data);
  if (!parsed.success)
    return { ok: false, reason: 'invalid', issues: formatIssues(parsed.error.issues, data) };
  return { ok: true, project: parsed.data };
}

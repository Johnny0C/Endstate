// Loading stored or imported project data (data model §10.3): check the version, run migrations,
// validate with Zod. Invalid data is refused and reported, never repaired.
import { t } from '../i18n/t';
import {
  CURRENT_SCHEMA_VERSION,
  ProjectSchema,
  TEMPLATE_SCHEMA_VERSION,
  ProjectTemplateSchema,
  type Project,
  type ProjectTemplate,
} from './schema';
import { formatIssues } from './template';

/** A migration turns version n into n + 1. Pure. Each one gets a test with a stored fixture. */
type Migration = (data: Record<string, unknown>) => Record<string, unknown>;

/** Keyed by the version they migrate FROM. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {
  // 1 → 2 (stage 8.4): the optional classification marking was added. A version-1 project has none,
  // so nothing changes; the new number only makes an older app refuse files that may carry one.
  1: (data) => data,
  // 2 → 3 (stage 9.6): the optional `attach` of a symbol was added. Nothing changes here either.
  2: (data) => data,
  // 3 → 4 (1.0.1): the optional `textTop` of a line or area was added. Nothing changes here either.
  3: (data) => data,
};

/** Template migrations, keyed the same way. Templates have their own, because their shape differs. */
const TEMPLATE_MIGRATIONS: Readonly<Record<number, Migration>> = {};

export type LoadFailure = { ok: false; reason: 'newerVersion' | 'invalid'; issues: string[] };
/** `from`: the stored format version, only when it was older and has been migrated (1.0.1). */
export type LoadResult = { ok: true; project: Project; from?: number } | LoadFailure;
type TemplateLoadResult = { ok: true; template: ProjectTemplate } | LoadFailure;

/** The version check and the migrations, shared by projects and templates. */
export function migrate(
  raw: unknown,
  migrations: Readonly<Record<number, Migration>>,
  current: number,
): { ok: true; data: Record<string, unknown>; from: number } | LoadFailure {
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
  return { ok: true, data, from: version };
}

export function parseProject(
  raw: unknown,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  current: number = CURRENT_SCHEMA_VERSION,
): LoadResult {
  const migrated = migrate(raw, migrations, current);
  if (!migrated.ok) return migrated;
  const parsed = ProjectSchema.safeParse(migrated.data);
  if (!parsed.success)
    return { ok: false, reason: 'invalid', issues: formatIssues(parsed.error.issues, migrated.data) };
  return {
    ok: true,
    project: parsed.data,
    ...(migrated.from < current ? { from: migrated.from } : {}),
  };
}

/** As parseProject, for a project template (data model §9, stage 7.5). */
export function parseTemplate(
  raw: unknown,
  migrations: Readonly<Record<number, Migration>> = TEMPLATE_MIGRATIONS,
  current: number = TEMPLATE_SCHEMA_VERSION,
): TemplateLoadResult {
  const migrated = migrate(raw, migrations, current);
  if (!migrated.ok) return migrated;
  const parsed = ProjectTemplateSchema.safeParse(migrated.data);
  if (!parsed.success)
    return { ok: false, reason: 'invalid', issues: formatIssues(parsed.error.issues, migrated.data) };
  return { ok: true, template: parsed.data };
}

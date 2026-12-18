// The project file, `.endstate` (data model §10.2, stage 7.1): a zip with manifest.json and
// project.json. Pure: the bytes in and out; downloading and picking files are in the screens.
// Reading checks everything before anything is stored, and refuses rather than repairs.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { t } from '../i18n/t';
import { parseProject } from '../model/load';
import { CURRENT_SCHEMA_VERSION, type Project } from '../model/schema';
import { formatDateTime, isoInAmsterdam } from '../model/time';

export const FILE_EXTENSION = '.endstate';
export const FILE_FORMAT = 'endstate';
const MANIFEST = 'manifest.json';
const PROJECT = 'project.json';
/** Far more than any real project; stops a damaged or hostile file from filling the memory. */
export const MAX_UNPACKED_BYTES = 256 * 1024 * 1024;

export interface Manifest {
  format: typeof FILE_FORMAT;
  kind: 'project' | 'template';
  schemaVersion: number;
  appVersion: string;
  createdAt: string;
  /** Present only in an encrypted file (decision 62, stage 7.2): it names the method. */
  encryption?: unknown;
}

export type ReadFailure = {
  ok: false;
  reason: 'notEndstate' | 'newerVersion' | 'invalid' | 'notProject' | 'encrypted';
  issues: string[];
};
export type ReadResult = { ok: true; project: Project; manifest: Manifest } | ReadFailure;

/** The file's bytes for a project. `appVersion` is the app that wrote it. */
export function writeProjectFile(
  project: Project,
  appVersion: string,
  now: Date = new Date(),
): Uint8Array<ArrayBuffer> {
  const manifest: Manifest = {
    format: FILE_FORMAT,
    kind: 'project',
    schemaVersion: project.schemaVersion,
    appVersion,
    createdAt: isoInAmsterdam(now),
  };
  // fflate always makes a fresh ArrayBuffer; its type just does not say so.
  return zipSync(
    {
      [MANIFEST]: strToU8(JSON.stringify(manifest, null, 2)),
      [PROJECT]: strToU8(JSON.stringify(project)),
    },
    { level: 6, mtime: now },
  ) as Uint8Array<ArrayBuffer>;
}

const fail = (reason: ReadFailure['reason'], issues: string[] = []): ReadFailure => ({ ok: false, reason, issues });

/**
 * Reads a file. Refused: not a zip or no Endstate manifest; a newer format than this app knows; a
 * template or an encrypted file (not readable here); a project that does not pass every check.
 */
export function readProjectFile(bytes: Uint8Array): ReadResult {
  let files: Record<string, Uint8Array>;
  let tooBig = false;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (f.name !== MANIFEST && f.name !== PROJECT) return false;
        if (f.originalSize > MAX_UNPACKED_BYTES) tooBig = true;
        return !tooBig;
      },
    });
  } catch {
    return fail('notEndstate');
  }
  if (tooBig) return fail('invalid', [t('file.tooBig')]);
  const manifestBytes = files[MANIFEST];
  if (!manifestBytes) return fail('notEndstate');
  let manifest: unknown;
  try {
    manifest = JSON.parse(strFromU8(manifestBytes));
  } catch {
    return fail('notEndstate');
  }
  if (!isManifest(manifest)) return fail('notEndstate');
  if (manifest.schemaVersion > CURRENT_SCHEMA_VERSION) return fail('newerVersion', [t('load.newerVersion')]);
  if (manifest.encryption !== undefined) return fail('encrypted');
  if (manifest.kind !== 'project') return fail('notProject');
  const projectBytes = files[PROJECT];
  if (!projectBytes) return fail('invalid', [t('file.noProject')]);
  let raw: unknown;
  try {
    raw = JSON.parse(strFromU8(projectBytes));
  } catch {
    return fail('invalid', [t('file.badJson')]);
  }
  const loaded = parseProject(raw);
  if (!loaded.ok) return loaded;
  return { ok: true, project: loaded.project, manifest };
}

function isManifest(m: unknown): m is Manifest {
  if (!m || typeof m !== 'object') return false;
  const x = m as Record<string, unknown>;
  return (
    x.format === FILE_FORMAT &&
    (x.kind === 'project' || x.kind === 'template') &&
    typeof x.schemaVersion === 'number' &&
    Number.isInteger(x.schemaVersion) &&
    x.schemaVersion >= 1
  );
}

/**
 * A copy to store next to the others (an import, and later a duplicate): a new project id and new
 * sketch ids, because sketches are stored under their own id. Every value that named an old sketch
 * id is changed, wherever it is (frames, the page sketch, tasks, timeline entries), so a field added
 * later cannot be missed. Ids of layers, objects, phases and tasks only need to be unique inside one
 * project, and stay.
 */
export function withNewIds(project: Project, newId: () => string, now: Date = new Date()): Project {
  const ids = new Map<string, string>(project.sketches.map((s) => [s.id, newId()]));
  const swap = (v: unknown): unknown => {
    if (typeof v === 'string') return ids.get(v) ?? v;
    if (Array.isArray(v)) return v.map(swap);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
    }
    return v;
  };
  const copy = swap(project) as Project;
  return { ...copy, id: newId(), modifiedAt: isoInAmsterdam(now) };
}

/** "Brug Noord 18-12-2026.endstate": the title (characters that file names do not allow left out) and the Dutch date. */
export function fileNameFor(title: string, now: Date = new Date()): string {
  const safe = title
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 100);
  const date = formatDateTime(now.toISOString()).split(' ')[0] ?? '';
  return `${safe || t('file.defaultName')} ${date}${FILE_EXTENSION}`;
}

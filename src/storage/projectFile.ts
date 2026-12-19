// The project file, `.endstate` (data model §10.2, stage 7.1): a zip with manifest.json and
// project.json. Pure: the bytes in and out; downloading and picking files are in the screens.
// Reading checks everything before anything is stored, and refuses rather than repairs.
// With a password (decision 62, stage 7.2) the project is compressed, encrypted and stored as
// project.json.enc; the manifest stays readable, names the method and is bound to the content.
import { deflateSync, inflateSync, strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { t } from '../i18n/t';
import { parseProject, parseTemplate } from '../model/load';
import {
  CURRENT_SCHEMA_VERSION,
  TEMPLATE_SCHEMA_VERSION,
  type Project,
  type ProjectTemplate,
} from '../model/schema';
import { formatDateTime, isoInAmsterdam } from '../model/time';
import { decrypt, encrypt, isKnownEncryption, newEncryption, type Encryption } from './crypto';

export const FILE_EXTENSION = '.endstate';
export const FILE_FORMAT = 'endstate';
const MANIFEST = 'manifest.json';
const PROJECT = 'project.json';
const ENCRYPTED = 'project.json.enc';
/** A template file (stage 7.5) holds this instead of project.json. Never encrypted (decision 62). */
const TEMPLATE = 'template.json';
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
  reason:
    | 'notEndstate'
    | 'newerVersion'
    | 'invalid'
    | 'notProject'
    /** A project file where a template was asked for. */
    | 'notTemplate'
    /** Needs a password: read it with `readEncryptedProjectFile`. */
    | 'encrypted'
    | 'unknownMethod'
    | 'wrongPassword';
  issues: string[];
};
export type ReadResult = { ok: true; project: Project; manifest: Manifest } | ReadFailure;

export type TemplateReadResult = { ok: true; template: ProjectTemplate; manifest: Manifest } | ReadFailure;

function manifestFor(
  content: { schemaVersion: number },
  appVersion: string,
  now: Date,
  encryption?: Encryption,
  kind: Manifest['kind'] = 'project',
): Manifest {
  return {
    format: FILE_FORMAT,
    kind,
    schemaVersion: content.schemaVersion,
    appVersion,
    createdAt: isoInAmsterdam(now),
    ...(encryption ? { encryption } : {}),
  };
}

const manifestBytes = (m: Manifest) => strToU8(JSON.stringify(m, null, 2)) as Uint8Array<ArrayBuffer>;

/** The file's bytes for a project. `appVersion` is the app that wrote it. */
export function writeProjectFile(
  project: Project,
  appVersion: string,
  now: Date = new Date(),
): Uint8Array<ArrayBuffer> {
  // fflate always makes a fresh ArrayBuffer; its type just does not say so.
  return zipSync(
    {
      [MANIFEST]: manifestBytes(manifestFor(project, appVersion, now)),
      [PROJECT]: strToU8(JSON.stringify(project)),
    },
    { level: 6, mtime: now },
  ) as Uint8Array<ArrayBuffer>;
}

/** The same, protected with a password. `encryption` (new salt and IV) is only given by tests. */
export async function writeEncryptedProjectFile(
  project: Project,
  appVersion: string,
  password: string,
  now: Date = new Date(),
  encryption: Encryption = newEncryption(),
): Promise<Uint8Array<ArrayBuffer>> {
  const manifest = manifestBytes(manifestFor(project, appVersion, now, encryption));
  // Compressed before encrypting: encrypted bytes do not compress.
  const plain = deflateSync(strToU8(JSON.stringify(project)), { level: 6 }) as Uint8Array<ArrayBuffer>;
  const cipher = await encrypt(plain, password, encryption, manifest);
  return zipSync({ [MANIFEST]: manifest, [ENCRYPTED]: [cipher, { level: 0 }] }, { mtime: now }) as Uint8Array<
    ArrayBuffer
  >;
}

const fail = (reason: ReadFailure['reason'], issues: string[] = []): ReadFailure => ({ ok: false, reason, issues });

interface Opened {
  manifest: Manifest;
  manifestBytes: Uint8Array<ArrayBuffer>;
  files: Record<string, Uint8Array>;
}

/** The checks that need no password: the zip, the manifest, the version, the method and the kind. */
function openFile(bytes: Uint8Array, kind: Manifest['kind'] = 'project'): Opened | ReadFailure {
  let files: Record<string, Uint8Array>;
  let tooBig = false;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (f.name !== MANIFEST && f.name !== PROJECT && f.name !== ENCRYPTED && f.name !== TEMPLATE) return false;
        if (f.originalSize > MAX_UNPACKED_BYTES) tooBig = true;
        return !tooBig;
      },
    });
  } catch {
    return fail('notEndstate');
  }
  if (tooBig) return fail('invalid', [t('file.tooBig')]);
  const mBytes = files[MANIFEST];
  if (!mBytes) return fail('notEndstate');
  let manifest: unknown;
  try {
    manifest = JSON.parse(strFromU8(mBytes));
  } catch {
    return fail('notEndstate');
  }
  if (!isManifest(manifest)) return fail('notEndstate');
  // Projects and templates have their own format versions (templates carry no marking, stage 8.4).
  const current = manifest.kind === 'template' ? TEMPLATE_SCHEMA_VERSION : CURRENT_SCHEMA_VERSION;
  if (manifest.schemaVersion > current) return fail('newerVersion', [t('load.newerVersion')]);
  if (manifest.encryption !== undefined && !isKnownEncryption(manifest.encryption)) return fail('unknownMethod');
  if (manifest.kind !== kind) return fail(kind === 'project' ? 'notProject' : 'notTemplate');
  return { manifest, manifestBytes: mBytes as Uint8Array<ArrayBuffer>, files };
}

function parseContent(text: string, manifest: Manifest): ReadResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail('invalid', [t('file.badJson')]);
  }
  const loaded = parseProject(raw);
  if (!loaded.ok) return loaded;
  return { ok: true, project: loaded.project, manifest };
}

/**
 * Reads a file. Refused: not a zip or no Endstate manifest; a newer format than this app knows; a
 * template (not a project); an unknown encryption method; a project that does not pass every check.
 * A file with a password gives `encrypted`: ask for it, then use `readEncryptedProjectFile`.
 */
export function readProjectFile(bytes: Uint8Array): ReadResult {
  const opened = openFile(bytes);
  if ('ok' in opened) return opened;
  if (opened.manifest.encryption !== undefined) return fail('encrypted');
  const projectBytes = opened.files[PROJECT];
  if (!projectBytes) return fail('invalid', [t('file.noProject')]);
  return parseContent(strFromU8(projectBytes), opened.manifest);
}

/** Reads a file with a password. A wrong password and a changed file both give `wrongPassword`. */
export async function readEncryptedProjectFile(bytes: Uint8Array, password: string): Promise<ReadResult> {
  const opened = openFile(bytes);
  if ('ok' in opened) return opened;
  const { manifest } = opened;
  if (!isKnownEncryption(manifest.encryption)) return readProjectFile(bytes);
  const cipher = opened.files[ENCRYPTED];
  if (!cipher) return fail('invalid', [t('file.noProject')]);
  const plain = await decrypt(cipher as Uint8Array<ArrayBuffer>, password, manifest.encryption, opened.manifestBytes);
  if (!plain) return fail('wrongPassword');
  let text: string;
  try {
    // Authenticated, so only someone with the password made these bytes; the limit still holds.
    const inflated = inflateSync(plain);
    if (inflated.length > MAX_UNPACKED_BYTES) return fail('invalid', [t('file.tooBig')]);
    text = strFromU8(inflated);
  } catch {
    return fail('invalid', [t('file.badJson')]);
  }
  return parseContent(text, manifest);
}

/** The file's bytes for a template. Never encrypted: a template holds no content (decision 62). */
export function writeTemplateFile(
  template: ProjectTemplate,
  appVersion: string,
  now: Date = new Date(),
): Uint8Array<ArrayBuffer> {
  return zipSync(
    {
      [MANIFEST]: manifestBytes(manifestFor(template, appVersion, now, undefined, 'template')),
      [TEMPLATE]: strToU8(JSON.stringify(template)),
    },
    { level: 6, mtime: now },
  ) as Uint8Array<ArrayBuffer>;
}

/**
 * Reads a template file, with the same checks as a project file. A project file gives `notTemplate`;
 * a template with a password is refused, because this app never makes one.
 */
export function readTemplateFile(bytes: Uint8Array): TemplateReadResult {
  const opened = openFile(bytes, 'template');
  if ('ok' in opened) return opened;
  if (opened.manifest.encryption !== undefined) return fail('invalid', [t('file.encryptedTemplate')]);
  const content = opened.files[TEMPLATE];
  if (!content) return fail('invalid', [t('file.noTemplate')]);
  let raw: unknown;
  try {
    raw = JSON.parse(strFromU8(content));
  } catch {
    return fail('invalid', [t('file.badJson')]);
  }
  const loaded = parseTemplate(raw);
  if (!loaded.ok) return loaded;
  return { ok: true, template: loaded.template, manifest: opened.manifest };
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
 * A copy to store next to the others (an import, or a duplicate): a new project id and new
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

/**
 * A duplicate (plan 7, choice 5): new ids as for an import, " copy" after the title, and created
 * now, because it is a new project. Everything else, content included, is the same.
 */
export function copyOfProject(project: Project, newId: () => string, now: Date = new Date()): Project {
  const copy = withNewIds(project, newId, now);
  return { ...copy, title: t('home.copyTitle', { title: project.title }), createdAt: copy.modifiedAt };
}

/**
 * "Brug Noord 18-12-2026.endstate": the title (characters that file names do not allow left out) and the
 * Dutch date. Exports of pictures and documents give their own extension (".svg").
 */
export function fileNameFor(title: string, now: Date = new Date(), extension = FILE_EXTENSION): string {
  const safe = title
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 100);
  const date = formatDateTime(now.toISOString()).split(' ')[0] ?? '';
  return `${safe || t('file.defaultName')} ${date}${extension}`;
}

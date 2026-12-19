// A read-only view of a project that does not pass the checks (stage 7.4, owner 2026-12-19): the
// parts that fail are left out, so the rest can be shown. Only for looking at it: nothing here is
// ever stored or exported, and the stored data stays as it is (data model §10.1: never repaired).
// Pure.
import { migrate, MIGRATIONS } from './load';
import { CURRENT_SCHEMA_VERSION, ProjectSchema, type Project } from './schema';

export interface Salvaged {
  project: Project;
  /** How many items were left out to show it. */
  leftOut: number;
}

type Path = readonly PropertyKey[];

const MAX_ROUNDS = 200;

const isObject = (v: unknown): v is Record<PropertyKey, unknown> => !!v && typeof v === 'object';

function at(root: unknown, path: Path): unknown {
  let v = root;
  for (const key of path) {
    if (!isObject(v)) return undefined;
    v = v[key];
  }
  return v;
}

/**
 * The item to leave out for a problem at `path`: a plain value in a list (such as an object id in a
 * layer) goes by itself; otherwise the nearest list item that is a thing with an id (an object, a
 * sketch, a frame, a layer, a phase, a task), or else the nearest list item at all.
 */
function itemToDrop(root: unknown, path: Path): Path | undefined {
  let nearest: Path | undefined;
  for (let end = path.length; end >= 1; end--) {
    const p = path.slice(0, end);
    if (!Array.isArray(at(root, p.slice(0, -1))) || typeof p.at(-1) !== 'number') continue;
    const item = at(root, p);
    if (!isObject(item)) {
      if (end === path.length || nearest === undefined) return p;
      continue;
    }
    nearest ??= p;
    if (typeof item.id === 'string') return p;
  }
  return nearest;
}

/**
 * What can be shown of stored data that fails the checks, or undefined when a required part outside
 * any list fails (the paper, the title, the sheet layout): then nothing can be drawn reliably. A
 * failing field outside a list is left out when it is optional (such as the whole-page sketch whose
 * sketch is gone); if it was required, the next round reports it again and the salvage gives up.
 */
export function salvageProject(raw: unknown): Salvaged | undefined {
  // Older stored data is migrated first (in a copy); newer data is not shown.
  const migrated = migrate(raw, MIGRATIONS, CURRENT_SCHEMA_VERSION);
  if (!migrated.ok) return undefined;
  const data: unknown = structuredClone(migrated.data);
  let leftOut = 0;
  const cleared = new Set<string>();
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const parsed = ProjectSchema.safeParse(data);
    if (parsed.success) return { project: parsed.data, leftOut };
    const drops = new Map<string, Path>();
    const fields = new Map<string, Path>();
    for (const issue of parsed.error.issues) {
      const p = itemToDrop(data, issue.path);
      if (p) {
        drops.set(JSON.stringify(p), p);
        continue;
      }
      const key = JSON.stringify(issue.path);
      const field = issue.path.at(-1);
      const owner = at(data, issue.path.slice(0, -1));
      if (field === undefined || cleared.has(key) || !isObject(owner) || Array.isArray(owner) || !(field in owner)) return undefined;
      fields.set(key, issue.path);
    }
    // One round can name a field and a part inside it (stage 9.1, damaged-file test): what is already
    // gone with its parent is skipped.
    for (const [key, p] of fields) {
      const owner = at(data, p.slice(0, -1));
      if (!isObject(owner)) continue;
      Reflect.deleteProperty(owner, p.at(-1) as PropertyKey);
      cleared.add(key);
      leftOut += 1;
    }
    // Deepest and last first, so removing one item never shifts another that is still to go.
    const ordered = [...drops.values()].sort((a, b) => {
      for (let i = 0; i < Math.min(a.length, b.length); i++) {
        if (a[i] !== b[i]) return typeof a[i] === 'number' && typeof b[i] === 'number' ? (b[i] as number) - (a[i] as number) : 0;
      }
      return b.length - a.length;
    });
    for (const p of ordered) {
      const list = at(data, p.slice(0, -1));
      if (!Array.isArray(list)) continue;
      list.splice(p.at(-1) as number, 1);
      leftOut += 1;
    }
  }
  return undefined;
}

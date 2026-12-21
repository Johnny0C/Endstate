// Damaged project files (Phase 9 plan, choice 3). The v1 fixture and a v2 file are damaged many
// times with a seeded random generator: bytes cut off, bytes changed, a wrong JSON value at a random
// path. Reading must always end in a report or a project that passes every check, and the read-only
// view (salvage) must never crash or show a project that fails the checks. Never a throw.
import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseProject } from '../model/load';
import { salvageProject } from '../model/salvage';
import { NOW, richProject } from '../test/fixtures';
import { readProjectFile, writeProjectFile, type ReadResult } from './projectFile';

const V1 = new Uint8Array(readFileSync(new URL('./fixtures/project-v1.endstate', import.meta.url)));
const V2 = writeProjectFile(richProject(), '0.9.0', NOW);
const FILES = { v1: V1, v2: V2 } as const;

/** Mulberry32: small, seeded, the same numbers on every run. */
function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n: number) => Math.floor(next() * n) };
}

/** A read that worked must give a project that passes every check again. */
function expectSound(result: ReadResult, what: string) {
  if (result.ok) {
    const again = parseProject(result.project);
    expect(again.ok, `${what}: read as a project that fails the checks`).toBe(true);
  } else {
    expect(result.reason, what).toBeTypeOf('string');
  }
}

describe('damaged bytes', () => {
  for (const [name, bytes] of Object.entries(FILES)) {
    it(`${name}: cut off anywhere, the reader reports it`, () => {
      const r = random(1);
      for (let i = 0; i < 300; i++) {
        const length = r.int(bytes.length);
        const result = readProjectFile(bytes.slice(0, length));
        expect(result.ok, `cut at ${length}`).toBe(false);
      }
    });

    it(`${name}: changed bytes give a report or a project that passes every check`, () => {
      const r = random(2);
      let reports = 0;
      for (let i = 0; i < 400; i++) {
        const damaged = bytes.slice();
        const count = 1 + r.int(8);
        for (let k = 0; k < count; k++) damaged[r.int(damaged.length)] = r.int(256);
        const result = readProjectFile(damaged);
        expectSound(result, `round ${i}`);
        if (!result.ok) reports++;
      }
      expect(reports).toBeGreaterThan(0);
    });
  }
});

// ---- Wrong values inside the project ----

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Every path in the JSON tree (objects and arrays included), root excluded. */
function paths(value: Json, prefix: (string | number)[] = [], out: (string | number)[][] = []) {
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const key = Array.isArray(value) ? Number(k) : k;
      const path = [...prefix, key];
      out.push(path);
      paths(v as Json, path, out);
    }
  }
  return out;
}

const WRONG: Json[] = [null, -1, 0, 1e300, '', 'x', true, [], {}, ['x'], { id: 'x' }];

/** Puts a wrong value at the path, or deletes it (a removed key, or a removed list item). */
function damage(root: Json, path: (string | number)[], r: ReturnType<typeof random>) {
  let parent = root as Record<string | number, Json>;
  for (const key of path.slice(0, -1)) parent = parent[key] as Record<string | number, Json>;
  const last = path.at(-1)!;
  const choice = r.int(WRONG.length + 1);
  if (choice === WRONG.length) {
    if (Array.isArray(parent)) parent.splice(last as number, 1);
    else Reflect.deleteProperty(parent, last);
  } else {
    parent[last] = structuredClone(WRONG[choice]!);
  }
}

const projectJson = (bytes: Uint8Array): Json => JSON.parse(strFromU8(unzipSync(bytes)['project.json']!)) as Json;
const manifestOf = (bytes: Uint8Array) => unzipSync(bytes)['manifest.json']!;

describe('a wrong value at a random path', () => {
  for (const [name, bytes] of Object.entries(FILES)) {
    it(`${name}: the loader reports or passes it, and the read-only view never fails the checks`, () => {
      const r = random(3);
      const original = projectJson(bytes);
      const all = paths(original);
      let refused = 0;
      let salvaged = 0;
      for (let i = 0; i < 600; i++) {
        const raw = structuredClone(original);
        // A few times two damages at once.
        const n = r.next() < 0.2 ? 2 : 1;
        for (let k = 0; k < n; k++) {
          const path = all[r.int(all.length)]!;
          try {
            damage(raw, path, r);
          } catch {
            // The first damage removed what the second path pointed into.
          }
        }
        const loaded = parseProject(structuredClone(raw));
        if (loaded.ok) {
          expect(parseProject(loaded.project).ok).toBe(true);
          continue;
        }
        refused++;
        expect(loaded.issues.length, `round ${i}: refused without a reason`).toBeGreaterThan(0);
        const view = salvageProject(structuredClone(raw));
        if (view) {
          salvaged++;
          const check = parseProject(view.project);
          expect(check.ok ? [] : check.issues, `round ${i}: the read-only view fails the checks`).toEqual([]);
          expect(view.leftOut).toBeGreaterThanOrEqual(0);
        }
        // The same damage inside a file: the reader refuses it too, never throws.
        const file = zipSync({ 'manifest.json': manifestOf(bytes), 'project.json': strToU8(JSON.stringify(raw)) });
        expect(readProjectFile(file).ok).toBe(false);
      }
      expect(refused).toBeGreaterThan(300);
      expect(salvaged).toBeGreaterThan(0);
      // 600 rounds: about 2 s alone, but over the usual 5 s when all suites run at once.
    }, 20_000);
  }
});

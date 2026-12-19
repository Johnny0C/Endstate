// The project file (.endstate, stage 7.1): round trip, refusals, new ids, and the stored version-1
// file that every later migration must keep reading (data model §10.3).
import { readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseProject } from '../model/load';
import { CURRENT_SCHEMA_VERSION, type Project } from '../model/schema';
import { createProject } from '../project/factory';
import { idMaker, richProject } from '../test/fixtures';
import { templateFromProject } from '../project/projectTemplate';
import {
  fileNameFor,
  readProjectFile,
  readTemplateFile,
  withNewIds,
  writeEncryptedProjectFile,
  writeProjectFile,
  writeTemplateFile,
} from './projectFile';

const V1_FILE = new URL('./fixtures/project-v1.endstate', import.meta.url);
const NOW = new Date('2026-12-18T09:30:00Z');

/** The rich project, with the planning fields of Phase 6 too, so the fixture covers them. */
function fixtureProject(): Project {
  const p = richProject();
  p.phases[0]!.lineAt = 0.4;
  p.phases[1]!.startTime = '06:00';
  delete p.phases[1]!.start;
  p.tasks[0]!.startTime = '07:30';
  delete p.tasks[0]!.start;
  return p;
}

const zip = (files: Record<string, unknown>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(typeof v === 'string' ? v : JSON.stringify(v))])));

const manifest = { format: 'endstate', kind: 'project', schemaVersion: 1, appVersion: '0.7.0', createdAt: '2026-12-18T10:30:00+01:00' };

describe('writing and reading', () => {
  it('round-trips a rich project unchanged', () => {
    const p = fixtureProject();
    expect(parseProject(p).ok).toBe(true);
    const read = readProjectFile(writeProjectFile(p, '0.7.0', NOW));
    expect(read).toMatchObject({ ok: true, project: p });
    if (read.ok) {
      expect(read.manifest).toEqual({
        format: 'endstate',
        kind: 'project',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        appVersion: '0.7.0',
        createdAt: '2026-12-18T10:30:00+01:00',
      });
    }
  });

  it('round-trips both new-project kinds', () => {
    for (const mode of ['planningSheet', 'blankCanvas'] as const) {
      const p = createProject({ mode, paper: { kind: 'iso', size: 'A4', orientation: 'portrait' } });
      expect(readProjectFile(writeProjectFile(p, '0.7.0'))).toMatchObject({ ok: true, project: p });
    }
  });

  it('is a zip with only the manifest and the project', () => {
    const files = unzipSync(writeProjectFile(fixtureProject(), '0.7.0', NOW));
    expect(Object.keys(files).sort()).toEqual(['manifest.json', 'project.json']);
  });
});

describe('the stored version-1 file', () => {
  // Written once, in stage 7.1. Never regenerate it after the format is released: it stands for
  // files that users already have. Set WRITE_V1_FIXTURE=1 only to create it when it is missing.
  if (process.env.WRITE_V1_FIXTURE === '1') {
    it('writes the fixture', () => {
      writeFileSync(V1_FILE, writeProjectFile(fixtureProject(), '0.6.0', NOW));
    });
  }

  it('still reads, with every field of the version-1 format', () => {
    const read = readProjectFile(new Uint8Array(readFileSync(V1_FILE)));
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.manifest.schemaVersion).toBe(1);
    expect(read.project).toEqual(fixtureProject());
  });

  it('is migrated from version 1 to 2 without any change but the number (stage 8.4)', () => {
    const files = unzipSync(new Uint8Array(readFileSync(V1_FILE)));
    const raw = JSON.parse(strFromU8(files['project.json']!)) as Record<string, unknown>;
    expect(raw.schemaVersion).toBe(1);
    expect(raw).not.toHaveProperty('classification');
    const loaded = parseProject(raw);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.project.schemaVersion).toBe(2);
    expect({ ...loaded.project, schemaVersion: 1 }).toEqual(raw);
  });

  it('a version-2 project with a marking is refused by an app that knows only version 1', () => {
    const marked = { ...fixtureProject(), classification: { level: 'NATO RESTRICTED', caveat: 'REL TO NLD' } };
    expect(parseProject(marked).ok).toBe(true);
    // What the 0.7 app ran: its current version was 1, with no migrations.
    expect(parseProject(marked, {}, 1)).toMatchObject({ ok: false, reason: 'newerVersion' });
    const read = readProjectFile(writeProjectFile(marked as Project, '0.8.0', NOW));
    expect(read).toMatchObject({ ok: true, project: marked, manifest: { schemaVersion: 2 } });
  });
});

describe('refusals', () => {
  const good = () => JSON.stringify(fixtureProject());

  it('refuses what is not a zip, or has no Endstate manifest', () => {
    expect(readProjectFile(strToU8('hello'))).toMatchObject({ ok: false, reason: 'notEndstate' });
    expect(readProjectFile(zip({ 'project.json': good() }))).toMatchObject({ ok: false, reason: 'notEndstate' });
    expect(readProjectFile(zip({ 'manifest.json': '{', 'project.json': good() }))).toMatchObject({
      ok: false,
      reason: 'notEndstate',
    });
    expect(
      readProjectFile(zip({ 'manifest.json': { ...manifest, format: 'other' }, 'project.json': good() })),
    ).toMatchObject({ ok: false, reason: 'notEndstate' });
  });

  it('refuses a newer format without reading the project', () => {
    const newer = { ...manifest, schemaVersion: CURRENT_SCHEMA_VERSION + 1 };
    expect(readProjectFile(zip({ 'manifest.json': newer, 'project.json': '{}' }))).toMatchObject({
      ok: false,
      reason: 'newerVersion',
    });
    // The project's own version is checked too, by the loader.
    const inside = { ...fixtureProject(), schemaVersion: CURRENT_SCHEMA_VERSION + 1 };
    expect(readProjectFile(zip({ 'manifest.json': manifest, 'project.json': inside }))).toMatchObject({
      ok: false,
      reason: 'newerVersion',
    });
  });

  it('refuses templates, and files encrypted by a method this app does not know', () => {
    expect(
      readProjectFile(zip({ 'manifest.json': { ...manifest, kind: 'template' }, 'project.json': good() })),
    ).toMatchObject({ ok: false, reason: 'notProject' });
    expect(
      readProjectFile(
        zip({ 'manifest.json': { ...manifest, encryption: { method: 'x' } }, 'project.json': good() }),
      ),
    ).toMatchObject({ ok: false, reason: 'unknownMethod' });
  });

  it('refuses a project that is missing, damaged or breaks a rule, with the problems', () => {
    expect(readProjectFile(zip({ 'manifest.json': manifest }))).toMatchObject({ ok: false, reason: 'invalid' });
    expect(readProjectFile(zip({ 'manifest.json': manifest, 'project.json': '{"x' }))).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
    const broken = fixtureProject();
    broken.sheet.frames[0]!.sketchId = 'not-a-sketch';
    const read = readProjectFile(zip({ 'manifest.json': manifest, 'project.json': broken }));
    expect(read).toMatchObject({ ok: false, reason: 'invalid' });
    if (!read.ok) expect(read.issues.length).toBeGreaterThan(0);
    const unknownKey = { ...fixtureProject(), extra: 1 };
    expect(readProjectFile(zip({ 'manifest.json': manifest, 'project.json': unknownKey }))).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
  });
});

describe('new ids', () => {
  it('gives the project and every sketch a new id and keeps every link', () => {
    const p = fixtureProject();
    const copy = withNewIds(p, idMaker(Date.UTC(2027, 0, 1)), NOW);
    expect(copy.id).not.toBe(p.id);
    const old = new Set(p.sketches.map((s) => s.id));
    expect(copy.sketches.some((s) => old.has(s.id))).toBe(false);
    expect(parseProject(copy).ok).toBe(true);
    // Every old sketch id is gone from the whole project.
    const text = JSON.stringify(copy);
    for (const id of old) expect(text).not.toContain(id);
    // Links point at the same sketch as before.
    const newOf = new Map(p.sketches.map((s, i) => [s.id, copy.sketches[i]!.id]));
    copy.sheet.frames.forEach((f, i) => expect(f.sketchId).toBe(newOf.get(p.sheet.frames[i]!.sketchId)));
    copy.tasks.forEach((t, i) => expect(t.sketchId).toBe(p.tasks[i]!.sketchId && newOf.get(p.tasks[i]!.sketchId)));
    // Everything else is the same.
    let back = text.replaceAll(copy.id, p.id);
    for (const [o, n] of newOf) back = back.replaceAll(n, o);
    expect({ ...(JSON.parse(back) as Project), modifiedAt: p.modifiedAt }).toEqual(p);
    expect(copy.title).toBe(p.title);
    expect(copy.modifiedAt).toBe('2026-12-18T10:30:00+01:00');
  });

  it('is stored as a separate project from the original', () => {
    const p = fixtureProject();
    const a = withNewIds(p, idMaker(Date.UTC(2027, 0, 1)));
    const b = withNewIds(p, idMaker(Date.UTC(2027, 0, 2)));
    expect(new Set([p.id, a.id, b.id]).size).toBe(3);
  });
});

describe('file name', () => {
  it('is the title and the Dutch date', () => {
    expect(fileNameFor('Brug Noord', NOW)).toBe('Brug Noord 18-12-2026.endstate');
  });

  it('leaves out characters that file names do not allow', () => {
    expect(fileNameFor('  A/B: "C"?  ', NOW)).toBe('AB C 18-12-2026.endstate');
    expect(fileNameFor('Plan...', NOW)).toBe('Plan 18-12-2026.endstate');
  });

  it('has a name when the title is empty', () => {
    expect(fileNameFor('', NOW)).toBe('Project 18-12-2026.endstate');
    expect(fileNameFor('???', NOW)).toBe('Project 18-12-2026.endstate');
  });

  it('uses the date in the Netherlands', () => {
    expect(fileNameFor('X', new Date('2026-12-18T23:30:00Z'))).toBe('X 19-12-2026.endstate');
  });
});

describe('template files (stage 7.5)', () => {
  const tpl = () => templateFromProject(richProject(), 'Standaard', idMaker(Date.UTC(2027, 0, 1)), NOW);

  it('round-trips a template, with kind "template" and template.json', () => {
    const t1 = tpl();
    const bytes = writeTemplateFile(t1, '0.7.0', NOW);
    expect(Object.keys(unzipSync(bytes)).sort()).toEqual(['manifest.json', 'template.json']);
    const read = readTemplateFile(bytes);
    expect(read).toMatchObject({ ok: true, manifest: { format: 'endstate', kind: 'template', schemaVersion: 1 } });
    if (read.ok) expect(read.template).toEqual(t1);
  });

  it('a template is not a project, and a project is not a template', () => {
    expect(readProjectFile(writeTemplateFile(tpl(), '0.7.0', NOW))).toMatchObject({ ok: false, reason: 'notProject' });
    expect(readTemplateFile(writeProjectFile(richProject(), '0.7.0', NOW))).toMatchObject({
      ok: false,
      reason: 'notTemplate',
    });
  });

  it('refuses a newer format, a damaged template, a template with content, and a password', async () => {
    const tm = { ...manifest, kind: 'template' };
    expect(readTemplateFile(zip({ 'manifest.json': { ...tm, schemaVersion: 2 }, 'template.json': tpl() }))).toMatchObject({
      ok: false,
      reason: 'newerVersion',
    });
    expect(readTemplateFile(zip({ 'manifest.json': tm, 'template.json': '{' }))).toMatchObject({ ok: false, reason: 'invalid' });
    expect(readTemplateFile(zip({ 'manifest.json': tm }))).toMatchObject({ ok: false, reason: 'invalid' });
    const full = tpl();
    const layer = full.sketches.flatMap((s) => s.layerTree).find((n) => n.kind === 'layer');
    if (layer?.kind === 'layer') layer.objectIds = ['x'];
    expect(readTemplateFile(zip({ 'manifest.json': tm, 'template.json': full }))).toMatchObject({ ok: false, reason: 'invalid' });
    // This app never encrypts a template; a file that claims to be one with a password is refused.
    const locked = unzipSync(await writeEncryptedProjectFile(richProject(), '0.7.0', 'wachtwoord', NOW));
    const lockedManifest = {
      ...JSON.parse(new TextDecoder().decode(locked['manifest.json'])),
      kind: 'template',
      schemaVersion: 1,
    };
    expect(readTemplateFile(zip({ 'manifest.json': lockedManifest, 'template.json': tpl() }))).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
  });
});

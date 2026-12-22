// The stored format: factory output, round-trips, and refusal of invalid data (never repaired).
import { describe, expect, it, vi } from 'vitest';
import { createProject } from '../project/factory';
import { NOW, idMaker, richProject } from '../test/fixtures';
import { uuidv7, UUID_PATTERN } from './ids';
import { MAX_LAYERS_PER_SKETCH, countLayers } from './integrity';
import { parseProject } from './load';
import { CURRENT_SCHEMA_VERSION, ProjectSchema, ProjectTemplateSchema, type Layer, type Project } from './schema';
import { formatDateTime, formatDtg, formatSince, isoInAmsterdam } from './time';

const refused = (p: unknown) => {
  const r = parseProject(p);
  if (r.ok) throw new Error('expected the project to be refused');
  return r;
};
const issuesOf = (mutate: (p: Project) => void) => {
  const p = richProject();
  mutate(p);
  return refused(p).issues;
};

describe('ids', () => {
  it('makes UUIDv7 strings that sort by time', () => {
    const a = uuidv7(1_000);
    const b = uuidv7(2_000);
    expect(a).toMatch(UUID_PATTERN);
    expect(a[14]).toBe('7');
    expect('89ab').toContain(a[19]);
    expect(a < b).toBe(true);
  });
});

describe('time (decision 6)', () => {
  it('stores ISO 8601 with the Amsterdam offset, winter and summer', () => {
    expect(isoInAmsterdam(new Date('2026-12-14T16:00:00Z'))).toBe('2026-12-14T17:00:00+01:00');
    expect(isoInAmsterdam(new Date('2026-07-01T15:00:00Z'))).toBe('2026-07-01T17:00:00+02:00');
  });
  it('shows dd-mm-yyyy and 24-hour time without a colon', () => {
    expect(formatDateTime('2026-12-14T17:00:00+01:00')).toBe('14-12-2026 1700');
    expect(formatDateTime('2026-12-14T16:05:00Z')).toBe('14-12-2026 1705');
    expect(formatDateTime('not a time')).toBe('');
  });
  it('shows only the time on the same Dutch day, else the date too (save status)', () => {
    const now = new Date('2026-12-19T22:30:00Z'); // 2330 in the Netherlands
    expect(formatSince('2026-12-19T13:32:00Z', now)).toBe('1432');
    expect(formatSince('2026-12-18T22:59:00Z', now)).toBe('18-12-2026 2359');
    expect(formatSince('2026-12-19T23:10:00Z', now)).toBe('20-12-2026 0010');
    expect(formatSince('nonsense', now)).toBe('');
  });
  it('shows a date-time group in Dutch time, with zone A in winter and B in summer', () => {
    expect(formatDtg('2026-12-16T17:05:30+01:00')).toBe('161705ADEC2026');
    expect(formatDtg('2026-07-01T22:30:00Z')).toBe('020030BJUL2026');
    expect(formatDtg('not a time')).toBe('');
  });
});

describe('project factory', () => {
  it('planning sheet: template copy, Dutch labels, empty blocks, no frames, no sketches', () => {
    const p = createProject({
      mode: 'planningSheet',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
      now: NOW,
    });
    expect(p.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(p.zone).toBe('Europe/Amsterdam');
    expect(p.createdAt).toBe('2026-12-14T17:00:00+01:00');
    expect(p.title).toBe('Untitled project');
    expect(p.sheet.labels).toEqual({
      opdracht: 'Opdracht',
      rol: 'Rol',
      effect: 'Effect',
      endstate: 'Endstate',
      tijdlijn: 'Tijdlijn',
      operatieschets: 'Operatieschets',
      deeltaken: 'Opgedragen deeltaken',
      deeltaakNr: 'Nr',
      deeltaakNaam: 'Deeltaak',
      deeltaakWie: 'Wie',
      deeltaakTijd: 'Tijd',
      deeltaakFase: 'Fase',
      verplichtingen: 'Verplichtingen',
      beperkingen: 'Beperkingen',
      aannames: 'Aannames/veronderstellingen',
      feiten: 'Feiten',
      randvoorwaarden: 'Randvoorwaarden',
      kritiekePunten: 'Kritieke punten',
      kansen: 'Kansen',
      risicos: "Risico's/bedreigingen",
      coordinatie: 'Coördinatie: wie',
      inlichtingenbehoefte: 'Inlichtingenbehoefte',
      vragen: 'Vragen',
    });
    expect(p.sheet.blocks).toEqual({
      opdracht: { kind: 'text', text: '' },
      rolEffectEndstate: { kind: 'fields', fields: { rol: '', effect: '', endstate: '' } },
      tijdlijn: { kind: 'timeline' },
      operatieschets: { kind: 'sketchArea' },
      deeltaken: { kind: 'tasks' },
      verplichtingenBeperkingen: { kind: 'fields', fields: { verplichtingen: '', beperkingen: '' } },
      aannamesFeiten: { kind: 'fields', fields: { aannames: '', feiten: '' } },
      randvoorwaardenKritiekePunten: { kind: 'fields', fields: { randvoorwaarden: '', kritiekePunten: '' } },
      kansenRisicos: { kind: 'fields', fields: { kansen: '', risicos: '', coordinatie: '' } },
      inlichtingen: { kind: 'fields', fields: { inlichtingenbehoefte: '', vragen: '' } },
    });
    expect(p.sheet.frames).toEqual([]);
    expect(p.sheet.pageSketch).toBeUndefined();
    expect(p.sketches).toEqual([]);
    expect(p.sheet.splitSizes).toEqual({});
  });
  it('planning sheet: the template is a copy, not shared', () => {
    const a = createProject({
      mode: 'planningSheet',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
    });
    const b = createProject({
      mode: 'planningSheet',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
    });
    expect(a.sheet.template).toEqual(b.sheet.template);
    expect(a.sheet.template).not.toBe(b.sheet.template);
  });
  it('blank canvas: one page sketch at paper size with an empty layer tree', () => {
    const p = createProject({
      mode: 'blankCanvas',
      paper: { kind: 'iso', size: 'A3', orientation: 'landscape' },
      title: '  Kaart  ',
    });
    expect(p.title).toBe('Kaart');
    expect(p.sheet.template.root).toBeUndefined();
    expect(p.sheet.blocks).toEqual({});
    expect(p.sketches).toHaveLength(1);
    const [s] = p.sketches;
    expect(s).toMatchObject({
      name: 'Sketch 1',
      widthMm: 420,
      heightMm: 297,
      layerTree: [],
      objects: [],
      phaseIds: [],
    });
    expect(p.sheet.pageSketch).toEqual({ sketchId: s!.id });
  });
  it('blank canvas on a custom size', () => {
    const p = createProject({ mode: 'blankCanvas', paper: { kind: 'custom', widthMm: 1500, heightMm: 600 } });
    expect(p.sketches[0]).toMatchObject({ widthMm: 1500, heightMm: 600 });
  });
  it('refuses a custom size outside the limits', () => {
    expect(() =>
      createProject({ mode: 'blankCanvas', paper: { kind: 'custom', widthMm: 6000, heightMm: 600 } }),
    ).toThrow(/5080 mm/);
  });
});

describe('schema round-trip', () => {
  it('the rich fixture (every entity kind) is valid', () => {
    const r = parseProject(richProject());
    expect(r.ok ? [] : r.issues).toEqual([]);
  });
  it('survives JSON (the .endstate route) unchanged', () => {
    const p = richProject();
    const r = parseProject(JSON.parse(JSON.stringify(p)));
    expect(r).toEqual({ ok: true, project: p });
  });
  it('survives structured clone (the IndexedDB route) unchanged', () => {
    const p = richProject();
    expect(parseProject(structuredClone(p))).toEqual({ ok: true, project: p });
    // An older stored version says where it came from (1.0.1), so the app can tell the user.
    const old = parseProject({ ...structuredClone(p), schemaVersion: 1 });
    expect(old).toMatchObject({ ok: true, from: 1, project: { schemaVersion: CURRENT_SCHEMA_VERSION } });
  });
});

describe('invalid data is refused and reported, never repaired', () => {
  it('names the path and the problem', () => {
    const issues = issuesOf((p) => Object.assign(p, { title: 5 }));
    expect(issues).toEqual([expect.stringMatching(/^title: /)]);
  });
  it('refuses unknown properties instead of dropping them', () => {
    expect(issuesOf((p) => Object.assign(p.sketches[0]!, { colour: 'red' }))).toEqual([
      expect.stringMatching(/^sketches\[0\] \(id "[0-9a-f-]+"\): Unrecognized key/),
    ]);
  });
  it('refuses null (the stored format uses undefined for "not set")', () => {
    expect(issuesOf((p) => Object.assign(p.tasks[0]!, { description: null }))).toHaveLength(1);
  });
  it('does not change the input', () => {
    const p = richProject();
    Object.assign(p.sketches[0]!, { colour: 'red' });
    const before = structuredClone(p);
    refused(p);
    expect(p).toEqual(before);
  });
  it('refuses a sketch with more than 10 layers (decision 2)', () => {
    const issues = issuesOf((p) => {
      const s = p.sketches[1]!;
      const id = idMaker(Date.UTC(2027, 0, 1));
      for (let i = 0; i < MAX_LAYERS_PER_SKETCH + 1; i++) {
        s.layerTree.push({
          kind: 'layer',
          id: id(),
          name: `L${i}`,
          visible: true,
          locked: false,
          opacity: 1,
          objectIds: [],
        });
      }
    });
    expect(issues).toEqual([expect.stringContaining('11 layers; the maximum is 10')]);
  });
  it('folders do not count toward the 10 layers', () => {
    const p = richProject();
    const id = idMaker(Date.UTC(2027, 0, 1));
    const layers: Layer[] = Array.from({ length: 10 }, (_, i) => ({
      kind: 'layer',
      id: id(),
      name: `L${i}`,
      visible: true,
      locked: false,
      opacity: 1,
      objectIds: [],
    }));
    p.sketches[1]!.layerTree = [
      {
        kind: 'folder',
        id: id(),
        name: 'A',
        expanded: true,
        visible: true,
        locked: false,
        children: layers.slice(0, 5),
      },
      {
        kind: 'folder',
        id: id(),
        name: 'B',
        expanded: false,
        visible: true,
        locked: false,
        children: [
          {
            kind: 'folder',
            id: id(),
            name: 'C',
            expanded: true,
            visible: true,
            locked: false,
            children: layers.slice(5),
          },
        ],
      },
    ];
    expect(countLayers(p.sketches[1]!.layerTree)).toBe(10);
    expect(parseProject(p).ok).toBe(true);
  });
  it('refuses a frame whose size differs from its sketch (1:1, decision 18)', () => {
    expect(issuesOf((p) => (p.sheet.frames[0]!.w = 121))).toEqual([
      expect.stringContaining('different sizes'),
    ]);
  });
  it('refuses a page sketch that is not the paper size', () => {
    expect(issuesOf((p) => (p.sketches[1]!.widthMm = 410))).toEqual([
      expect.stringContaining('not the size of the paper'),
    ]);
  });
  it('refuses one sketch in two places', () => {
    expect(issuesOf((p) => (p.sheet.pageSketch = { sketchId: p.sheet.frames[0]!.sketchId }))).toEqual(
      expect.arrayContaining([expect.stringContaining('shown more than once')]),
    );
  });
  it('refuses a frame that points at a missing sketch', () => {
    expect(issuesOf((p) => (p.sheet.frames[0]!.sketchId = uuidv7()))).toEqual([
      expect.stringContaining('does not exist'),
    ]);
  });
  it('refuses an object listed in a layer it does not belong to', () => {
    const issues = issuesOf((p) => {
      const s = p.sketches[0]!;
      const layer = s.layerTree[1] as Layer;
      layer.objectIds.push(s.objects[0]!.id);
    });
    expect(issues).toEqual(expect.arrayContaining([expect.stringContaining('belongs to another layer')]));
  });
  it('refuses an object whose layer does not list it', () => {
    expect(
      issuesOf((p) => ((p.sketches[0]!.layerTree[1] as Layer).objectIds = [p.sketches[0]!.objects[4]!.id])),
    ).toEqual([expect.stringContaining('is not listed in its layer')]);
  });
  it('refuses repeated ids', () => {
    expect(issuesOf((p) => (p.tasks[0]!.id = p.phases[0]!.id))).toEqual([
      expect.stringContaining('used more than once'),
    ]);
  });
  it('refuses dangling phase and sketch links', () => {
    const issues = issuesOf((p) => {
      p.tasks[0]!.phaseId = uuidv7();
      p.sketches[0]!.phaseIds.push(uuidv7());
    });
    expect(issues).toHaveLength(2);
  });
  it('refuses an end before the start, and a milestone with an end', () => {
    const issues = issuesOf((p) => {
      p.phases[0]!.end = '2026-12-15T05:00:00+01:00';
      p.timeline.entries[0]!.end = '2026-12-15T13:00:00+01:00';
    });
    expect(issues).toEqual([
      expect.stringContaining('end time is before'),
      expect.stringContaining('milestone has no end'),
    ]);
  });
  it('refuses a time without an offset (decision 6)', () => {
    expect(issuesOf((p) => (p.tasks[0]!.start = '2026-12-15T07:00:00'))).toHaveLength(1);
  });
  it('refuses bad block content and divider sizes', () => {
    const issues = issuesOf((p) => {
      p.sheet.blocks.opdracht = { kind: 'fields', fields: {} };
      p.sheet.splitSizes.header = [0.7, 0.7];
      p.sheet.splitSizes.nope = [1];
      delete p.sheet.labels.tijdlijn;
    });
    expect(issues).toHaveLength(4);
  });
  it('refuses a blank canvas without its page sketch', () => {
    const p = createProject({
      mode: 'blankCanvas',
      paper: { kind: 'iso', size: 'A4', orientation: 'portrait' },
    });
    delete p.sheet.pageSketch;
    expect(refused(p).issues).toEqual([expect.stringContaining('must have its page sketch')]);
  });
  it('refuses a custom paper outside 10..5080 mm', () => {
    expect(issuesOf((p) => (p.paper = { kind: 'custom', widthMm: 5081, heightMm: 300 }))).toEqual(
      expect.arrayContaining([expect.stringContaining('between 10 and 5080 mm')]),
    );
  });
  it('refuses symbol sets outside the land scope (decision 1)', () => {
    expect(
      issuesOf((p) => {
        const sym = p.sketches[0]!.objects[0]!;
        if (sym.kind === 'symbol') (sym.sidc as { symbolSet: string }).symbolSet = '30';
      }),
    ).toHaveLength(1);
  });
});

describe('versions and migrations (data model §10.3)', () => {
  it('refuses a newer version with the agreed message, without reading further', () => {
    const r = refused({ ...richProject(), schemaVersion: CURRENT_SCHEMA_VERSION + 1, title: 5 });
    expect(r).toEqual({
      ok: false,
      reason: 'newerVersion',
      issues: ['This file was made with a newer version of the app. Update the app to open it.'],
    });
  });
  it('refuses data without a schema version', () => {
    const { schemaVersion: _v, ...rest } = richProject();
    expect(refused(rest).issues).toEqual([expect.stringContaining('schemaVersion')]);
    expect(refused(null).reason).toBe('invalid');
    expect(refused([1]).reason).toBe('invalid');
  });
  it('runs each migration in order from the stored version', () => {
    const m1 = vi.fn((d: Record<string, unknown>) => ({ ...d, step1: true }));
    const m2 = vi.fn((d: Record<string, unknown>) => {
      const { step1: _s, ...rest } = d;
      return rest;
    });
    // A pretend future: current version 3, data at 1. The result is checked against the v1 schema
    // here, so only the calls are asserted.
    parseProject({ ...richProject(), schemaVersion: 1 }, { 1: m1, 2: m2 }, 3);
    expect(m1).toHaveBeenCalledOnce();
    expect(m2).toHaveBeenCalledWith(expect.objectContaining({ step1: true, schemaVersion: 2 }));
  });
  it('refuses when a migration is missing', () => {
    expect(parseProject({ ...richProject(), schemaVersion: 1 }, {}, 2)).toEqual({
      ok: false,
      reason: 'invalid',
      issues: [expect.stringContaining('no conversion from format version 1')],
    });
  });
});

describe('project template (data model §9)', () => {
  const tpl = () => {
    const p = richProject();
    return {
      id: uuidv7(),
      name: 'Standaard',
      createdAt: p.createdAt,
      schemaVersion: 1,
      mode: p.mode,
      paper: p.paper,
      sheet: {
        template: p.sheet.template,
        splitSizes: p.sheet.splitSizes,
        labels: p.sheet.labels,
        frames: [{ sketchIndex: 0, x: 10, y: 5, w: 120, h: 80 }],
        pageSketchIndex: 1,
      },
      phases: [{ name: 'Fase 1' }, { name: 'Fase 2', description: 'Aanval' }],
      sketches: p.sketches.map((s) => ({
        name: s.name,
        widthMm: s.widthMm,
        heightMm: s.heightMm,
        layerTree: structuredClone(s.layerTree),
      })),
    };
  };
  const emptyLayers = (t: ReturnType<typeof tpl>) => {
    const walk = (nodes: (typeof t.sketches)[0]['layerTree']) =>
      nodes.forEach((n) => (n.kind === 'layer' ? (n.objectIds = []) : walk(n.children)));
    t.sketches.forEach((s) => walk(s.layerTree));
    return t;
  };
  it('keeps structure only', () => {
    expect(ProjectTemplateSchema.safeParse(emptyLayers(tpl())).success).toBe(true);
  });
  it('refuses layers with objects, content fields and bad sketch indexes', () => {
    expect(ProjectTemplateSchema.safeParse(tpl()).success).toBe(false);
    expect(ProjectTemplateSchema.safeParse({ ...emptyLayers(tpl()), tasks: [] }).success).toBe(false);
    const bad = emptyLayers(tpl());
    bad.sheet.frames[0]!.sketchIndex = 1;
    expect(ProjectTemplateSchema.safeParse(bad).success).toBe(false);
  });
});

it('ProjectSchema is the same check parseProject uses', () => {
  expect(ProjectSchema.safeParse(richProject()).success).toBe(true);
});

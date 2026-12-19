// Project templates (stage 7.5): a template keeps the structure and no content; a project made
// from it has new ids, the same structure and nothing in it.
import { describe, expect, it } from 'vitest';
import { pageSizeMm } from '../model/paper';
import { ProjectSchema, ProjectTemplateSchema, type LayerNode, type Project } from '../model/schema';
import { idMaker, richProject } from '../test/fixtures';
import { createProject } from './factory';
import { projectFromTemplate, templateFromProject } from './projectTemplate';

const NOW = new Date('2026-12-19T10:00:00Z');

/** The rich project with a phase line and a phase description, as the planning of Phase 6 stores them. */
function source(): Project {
  const p = richProject();
  p.phases[0]!.lineAt = 0.4;
  p.phases[0]!.description = 'Naderen';
  p.phases[1]!.lineAt = 0.8;
  p.sheet.labels.deeltaakNr = 'Nr';
  return p;
}

/** The layer tree without ids of objects: what a template should keep of it. */
const shape = (nodes: LayerNode[]): unknown =>
  nodes.map((n) => (n.kind === 'layer' ? { ...n, objectIds: [] } : { ...n, children: shape(n.children) }));

const objectIdsIn = (nodes: LayerNode[]): string[] =>
  nodes.flatMap((n) => (n.kind === 'layer' ? n.objectIds : objectIdsIn(n.children)));

describe('templateFromProject', () => {
  it('keeps the structure: mode, paper, layout, labels, frames, page sketch, phases, layers', () => {
    const p = source();
    const tpl = templateFromProject(p, '  Standaard brigade ', idMaker(Date.UTC(2027, 0, 1)), NOW);
    expect(ProjectTemplateSchema.safeParse(tpl).success).toBe(true);
    expect(tpl.name).toBe('Standaard brigade');
    expect(tpl.mode).toBe(p.mode);
    expect(tpl.paper).toEqual(p.paper);
    expect(tpl.sheet.template).toEqual(p.sheet.template);
    expect(tpl.sheet.splitSizes).toEqual(p.sheet.splitSizes);
    expect(tpl.sheet.labels).toEqual(p.sheet.labels);
    expect(tpl.sheet.labels.opdracht).toBe('Mission');
    expect(tpl.sheet.frames).toEqual([{ sketchIndex: 0, x: 10, y: 5, w: 120, h: 80 }]);
    expect(tpl.sheet.pageSketchIndex).toBe(1);
    expect(tpl.phases).toEqual([
      { name: 'Fase 1', description: 'Naderen', lineAt: 0.4 },
      { name: 'Fase 2', lineAt: 0.8 },
    ]);
    expect(tpl.sketches.map((s) => [s.name, s.widthMm, s.heightMm])).toEqual(
      p.sketches.map((s) => [s.name, s.widthMm, s.heightMm]),
    );
    p.sketches.forEach((s, i) => expect(tpl.sketches[i]!.layerTree).toEqual(shape(s.layerTree)));
  });

  it('keeps no content: no objects, block texts, tasks, times or timeline', () => {
    const p = source();
    expect(p.sketches.some((s) => objectIdsIn(s.layerTree).length > 0)).toBe(true);
    const tpl = templateFromProject(p, 'Leeg', idMaker(Date.UTC(2027, 0, 1)), NOW);
    const text = JSON.stringify(tpl);
    for (const content of ['Beveilig brug X', 'Voorhoede', 'Verken route', 'A-Cie', '2026-12-15T06:00']) {
      expect(text).not.toContain(content);
    }
    expect(tpl.sketches.every((s) => objectIdsIn(s.layerTree).length === 0)).toBe(true);
    expect(Object.keys(tpl)).not.toContain('tasks');
    expect(Object.keys(tpl.sheet)).not.toContain('blocks');
    // Nothing of the project's own ids either: the template stands on its own.
    expect(text).not.toContain(p.id);
    for (const s of p.sketches) expect(text).not.toContain(s.id);
  });

  it('does not change the project', () => {
    const p = source();
    const before = structuredClone(p);
    templateFromProject(p, 'X', idMaker(Date.UTC(2027, 0, 1)), NOW);
    expect(p).toEqual(before);
  });
});

describe('projectFromTemplate', () => {
  it('gives new ids and the same structure, with nothing in it', () => {
    const p = source();
    const tpl = templateFromProject(p, 'Standaard', idMaker(Date.UTC(2027, 0, 1)), NOW);
    const made = projectFromTemplate(tpl, { title: 'Brug Zuid', newId: idMaker(Date.UTC(2027, 1, 1)), now: NOW });
    expect(ProjectSchema.safeParse(made).success).toBe(true);
    expect(made.title).toBe('Brug Zuid');
    expect(made.createdAt).toBe(made.modifiedAt);
    const oldIds = [p.id, ...p.sketches.map((s) => s.id), ...p.sheet.frames.map((f) => f.id), ...p.phases.map((x) => x.id)];
    const newIds = [made.id, ...made.sketches.map((s) => s.id), ...made.sheet.frames.map((f) => f.id), ...made.phases.map((x) => x.id)];
    expect(newIds.filter((x) => oldIds.includes(x))).toEqual([]);
    expect(new Set(newIds).size).toBe(newIds.length);

    // Frames and the page sketch point at the sketches of the same name and size.
    const byId = new Map(made.sketches.map((s) => [s.id, s]));
    expect(made.sheet.frames.map((f) => [byId.get(f.sketchId)?.name, f.x, f.y, f.w, f.h])).toEqual(
      p.sheet.frames.map((f) => [p.sketches.find((s) => s.id === f.sketchId)?.name, f.x, f.y, f.w, f.h]),
    );
    expect(byId.get(made.sheet.pageSketch!.sketchId)?.name).toBe('Kaart');

    expect(made.sheet.labels).toEqual(p.sheet.labels);
    expect(made.sheet.splitSizes).toEqual(p.sheet.splitSizes);
    expect(made.sheet.blocks).toEqual(createProject({ mode: 'planningSheet', paper: p.paper }).sheet.blocks);
    expect(made.sketches.every((s) => s.objects.length === 0 && s.phaseIds.length === 0)).toBe(true);
    made.sketches.forEach((s, i) => expect(s.layerTree).toEqual(shape(p.sketches[i]!.layerTree)));
    expect(made.phases.map(({ id: _id, ...rest }) => rest)).toEqual(tpl.phases);
    expect(made.tasks).toEqual([]);
    expect(made.timeline).toEqual({ entries: [] });
    expect(made.templateId).toBe(p.sheet.template.id);
  });

  it('without a title gets the default title', () => {
    const tpl = templateFromProject(source(), 'T', idMaker(Date.UTC(2027, 0, 1)), NOW);
    expect(projectFromTemplate(tpl, { newId: idMaker(Date.UTC(2027, 1, 1)) }).title).toBe('Untitled project');
  });

  it('two projects from one template share no sketch or frame ids', () => {
    const tpl = templateFromProject(source(), 'T', idMaker(Date.UTC(2027, 0, 1)), NOW);
    const newId = idMaker(Date.UTC(2027, 1, 1));
    const a = projectFromTemplate(tpl, { newId });
    const b = projectFromTemplate(tpl, { newId });
    expect(b.sketches.map((s) => s.id).some((x) => a.sketches.some((s) => s.id === x))).toBe(false);
    expect(b.id).not.toBe(a.id);
  });

  it('a blank canvas keeps its page sketch at paper size, and its extra frames', () => {
    const newId = idMaker();
    const p = createProject({ mode: 'blankCanvas', paper: { kind: 'iso', size: 'A2', orientation: 'portrait' }, newId });
    p.sketches.push({ ...p.sketches[0]!, id: newId(), name: 'Detail', widthMm: 100, heightMm: 60 });
    p.sheet.frames.push({ id: newId(), sketchId: p.sketches[1]!.id, x: 20, y: 30, w: 100, h: 60 });
    const tpl = templateFromProject(p, 'Kaart A2', newId, NOW);
    expect(tpl.sheet.template.root).toBeUndefined();
    const made = projectFromTemplate(tpl, { newId });
    expect(made.mode).toBe('blankCanvas');
    const page = made.sketches.find((s) => s.id === made.sheet.pageSketch?.sketchId)!;
    expect([page.widthMm, page.heightMm]).toEqual([pageSizeMm(p.paper).w, pageSizeMm(p.paper).h]);
    expect(made.sheet.frames).toHaveLength(1);
  });

  it('round trip: a template of a project from a template is the same template', () => {
    const tpl = templateFromProject(source(), 'T', idMaker(Date.UTC(2027, 0, 1)), NOW);
    const again = templateFromProject(projectFromTemplate(tpl, { newId: idMaker(Date.UTC(2027, 1, 1)) }), 'T', () => tpl.id, NOW);
    expect(again).toEqual(tpl);
  });
});

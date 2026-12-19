// Undo and redo across every store recipe (Phase 9 plan, choice 2). Each row commits one recipe on
// the rich project; undo must give back exactly the project before it, and redo exactly the one
// after it. A recipe added later without a row here fails the last test.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import * as objectOps from '../canvas/objectOps';
import * as layerOps from '../layers/ops';
import { parseProject } from '../model/load';
import type { Project, SketchObject } from '../model/schema';
import * as planningOps from '../planning/ops';
import * as sheetOps from '../sheet/ops';
import { idMaker, richProject } from '../test/fixtures';
import { createProjectStore, type Recipe } from './store';

const newId = idMaker(Date.UTC(2026, 11, 19, 12, 0, 0));

/** The ids of the rich project, read once: recipes never change ids, but they do move things. */
function idsOf(p: Project) {
  const sketch = p.sketches[0]!;
  const page = p.sketches[1]!;
  const [folder, layer2] = sketch.layerTree;
  const layer1 = folder!.kind === 'folder' ? folder!.children[0]! : undefined;
  return {
    sketch,
    page,
    folderId: folder!.id,
    layer1Id: layer1!.id,
    layer2Id: layer2!.id,
    objectIds: sketch.objects.map((o) => o.id),
    frame: p.sheet.frames[0]!,
    phaseA: p.phases[0]!,
    phaseB: p.phases[1]!,
    task: p.tasks[0]!,
  };
}

const moved = (o: SketchObject): SketchObject =>
  o.kind === 'tacticalGraphic' || (o.kind === 'drawing' && 'points' in o)
    ? ({ ...o, points: o.points.map((q) => ({ x: q.x + 3, y: q.y + 2 })) } as SketchObject)
    : ({ ...o, x: (o as { x: number }).x + 3, y: (o as { y: number }).y + 2 } as SketchObject);

const IDS = idsOf(richProject());
/** The rich project's sketch as it is in `p` now. */
const sketchIn = (p: Project) => p.sketches.find((s) => s.id === IDS.sketch.id)!;
const parts = (p: Project) => ({ ...IDS, sketch: sketchIn(p), objects: sketchIn(p)?.objects ?? [] });

type Row = (p: Project) => Recipe;

/** One row per recipe: a call that changes the rich project. */
const ROWS: Record<string, Row> = {
  // Objects (canvas/objectOps.ts)
  addObject: () => {
    const { sketch, layer2Id } = IDS;
    return objectOps.addObject(sketch.id, { ...sketch.objects[2]!, id: newId(), layerId: layer2Id });
  },
  addObjects: () => {
    const { sketch } = IDS;
    const base = sketch.objects[3]!;
    return objectOps.addObjects(sketch.id, [
      { ...base, id: newId() },
      { ...moved(base), id: newId() },
    ]);
  },
  replaceObjects: (p) => objectOps.replaceObjects(parts(p).sketch.id, parts(p).objects.map(moved)),
  deleteObjects: () => {
    const { objectIds } = IDS;
    return objectOps.deleteObjects(IDS.sketch.id, [objectIds[0]!, objectIds[3]!, objectIds[4]!]);
  },

  // Layers (layers/ops.ts)
  addLayer: (p) => layerOps.addLayer(parts(p).sketch.id, newId(), 'Vijand', { parentId: parts(p).folderId, beforeId: undefined }),
  addFolder: (p) => layerOps.addFolder(parts(p).sketch.id, newId(), 'Map', { parentId: undefined, beforeId: parts(p).layer2Id }),
  patchNode: (p) =>
    layerOps.patchNode(parts(p).sketch.id, parts(p).layer2Id, {
      name: 'Notes',
      visible: false,
      locked: true,
      opacity: 0.3,
      color: '#cc3333',
    }),
  moveNode: (p) => layerOps.moveNode(parts(p).sketch.id, parts(p).layer2Id, { parentId: parts(p).folderId, beforeId: undefined }),
  duplicateLayer: (p) => layerOps.duplicateLayer(parts(p).sketch.id, parts(p).layer2Id, newId(), 'Notities kopie'),
  deleteNode: (p) => layerOps.deleteNode(parts(p).sketch.id, parts(p).folderId),
  moveObjectsToLayer: (p) => {
    const { objectIds, layer1Id } = parts(p);
    return layerOps.moveObjectsToLayer(IDS.sketch.id, [objectIds[1]!, objectIds[2]!], layer1Id);
  },

  // Sheet, sketches and frames (sheet/ops.ts)
  setTitle: () => sheetOps.setTitle('Oefening Zuid'),
  setClassification: () => sheetOps.setClassification({ level: 'NATO RESTRICTED', caveat: 'REL TO NLD' }),
  setBlockText: () => sheetOps.setBlockText('opdracht', 'Verdedig brug Y.'),
  setBlockField: () => sheetOps.setBlockField('rolEffectEndstate', 'effect', 'Blokkeren'),
  setLabel: () => sheetOps.setLabel('tijdlijn', 'Timeline'),
  setSplitSizes: () => sheetOps.setSplitSizes('rows', [0.25, 0.1, 0.35, 0.15, 0.15]),
  renameSketch: (p) => sheetOps.renameSketch(parts(p).sketch.id, 'Eindsituatie'),
  deleteSketch: (p) => sheetOps.deleteSketch(parts(p).sketch.id),
  setFrameRect: (p) => sheetOps.setFrameRect(parts(p).frame.id, { x: 20, w: 90, h: 70 }),
  addFrame: () => sheetOps.addFrame({ frameId: newId(), sketchId: newId() }, 'Schets 2', { x: 140, y: 5, w: 60, h: 40 }),
  duplicateSketch: (p) =>
    sheetOps.duplicateSketch(parts(p).sketch.id, { frameId: newId(), sketchId: newId() }, 'Kopie', { x: 15, y: 10 }),
  addPageSketch: (p) => {
    // The rich project has a page sketch already; the row takes it away in the same recipe first.
    const remove = sheetOps.deleteSketch(parts(p).page.id);
    const add = sheetOps.addPageSketch(newId(), 'Nieuwe kaart');
    return (d) => {
      remove(d);
      add(d);
    };
  },

  // Phases and tasks (planning/ops.ts)
  addPhase: () => planningOps.addPhase(newId(), 'Fase 3'),
  setPhaseLine: (p) => planningOps.setPhaseLine(parts(p).phaseA.id, 0.3, 0.01),
  patchPhase: (p) =>
    planningOps.patchPhase(parts(p).phaseB.id, { name: 'Aanval', description: 'Over de brug', start: '2026-12-15T18:00:00+01:00' }),
  movePhase: (p) => planningOps.movePhase(parts(p).phaseB.id, parts(p).phaseA.id),
  duplicatePhase: (p) => planningOps.duplicatePhase(parts(p).phaseA.id, newId(), 'Fase 1 kopie'),
  deletePhase: (p) => planningOps.deletePhase(parts(p).phaseA.id),
  linkSketch: (p) => planningOps.linkSketch(parts(p).sketch.id, parts(p).phaseB.id, false),
  addTask: () => planningOps.addTask(newId(), 'Beveilig'),
  patchTask: (p) =>
    planningOps.patchTask(parts(p).task.id, { responsible: 'B-Cie', phaseId: parts(p).phaseB.id, startTime: '08:00', start: undefined }),
  moveTask: (p) => {
    // Needs a second task to move before.
    const second = newId();
    const add = planningOps.addTask(second, 'Tweede');
    const move = planningOps.moveTask(second, parts(p).task.id);
    return (d) => {
      add(d);
      move(d);
    };
  },
  deleteTask: (p) => planningOps.deleteTask(parts(p).task.id),
};

const withoutClock = (p: Project) => ({ ...p, modifiedAt: '' });

describe('every recipe is undone and redone exactly', () => {
  for (const [name, row] of Object.entries(ROWS)) {
    it(name, () => {
      const before = richProject();
      const recipe = row(before);
      const expected = produce(before, recipe);
      expect(expected, `${name} changes nothing on the rich project`).not.toBe(before);
      // The changed project is still a valid project.
      const parsed = parseProject(expected);
      expect(parsed.ok ? [] : parsed.issues).toEqual([]);

      // A fresh recipe: some make ids of their own (duplicates), so the commit is compared with itself.
      const store = createProjectStore(before);
      expect(store.commit(row(before))).toBe(true);
      const after = withoutClock(store.getState());
      expect(store.undo()).toBe(true);
      expect(withoutClock(store.getState())).toEqual(withoutClock(before));
      expect(store.redo()).toBe(true);
      expect(withoutClock(store.getState())).toEqual(after);
      // And once more, so the history is not used up by one round.
      store.undo();
      expect(withoutClock(store.getState())).toEqual(withoutClock(before));
    });
  }

  it('a run of all recipes, one after the other, is undone back to the start and redone to the end', () => {
    const start = richProject();
    const store = createProjectStore(start);
    const states: Project[] = [store.getState()];
    // Rows that delete what later rows need come last.
    const order = Object.keys(ROWS).sort((a, b) => Number(a.startsWith('delete')) - Number(b.startsWith('delete')));
    for (const name of order) {
      if (store.commit(ROWS[name]!(store.getState()))) states.push(store.getState());
    }
    expect(states.length).toBeGreaterThan(order.length * 0.8);
    const end = withoutClock(store.getState());
    for (let i = states.length - 2; i >= 0; i--) {
      store.undo();
      expect(withoutClock(store.getState())).toEqual(withoutClock(states[i]!));
    }
    expect(store.canUndo()).toBe(false);
    while (store.redo());
    expect(withoutClock(store.getState())).toEqual(end);
  });
});

/** Every exported function in src whose return type is Recipe. */
function recipeExports(): string[] {
  const root = join(__dirname, '..');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(path);
    }
  };
  walk(root);
  const found: string[] = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/export function (\w+)\s*\(/g)) {
      // Skip the parameter list (it may span lines), then read the return type up to the body.
      let depth = 1;
      let i = (m.index ?? 0) + m[0].length;
      while (depth > 0 && i < src.length) {
        if (src[i] === '(') depth++;
        else if (src[i] === ')') depth--;
        i++;
      }
      const returns = src.slice(i, src.indexOf('{', i));
      if (/:\s*Recipe\b/.test(returns)) found.push(`${relative(root, file).replace(/\\/g, '/')}:${m[1]}`);
    }
  }
  return found;
}

describe('the table is complete', () => {
  it('has a row for every recipe in the code', () => {
    const recipes = recipeExports();
    expect(recipes.length).toBeGreaterThanOrEqual(Object.keys(ROWS).length);
    const missing = recipes.filter((r) => !(r.split(':')[1]! in ROWS));
    expect(missing, 'add a row to ROWS in undoRedo.test.ts').toEqual([]);
  });
});

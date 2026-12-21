import { describe, expect, it } from 'vitest';
import { duplicateLayer, deleteNode, moveObjectsToLayer } from '../layers/ops';
import { parseProject } from '../model/load';
import { salvageProject } from '../model/salvage';
import type { Project, SketchObject } from '../model/schema';
import { createProjectStore, type Recipe } from '../project/store';
import { duplicateSketch } from '../sheet/ops';
import { samplePoints } from '../symbols/graphicSamples';
import { graphicsData } from '../symbols/graphics';
import { plainSidc } from '../symbols/sidc';
import { idMaker, richProject } from '../test/fixtures';
import { arrowUnder, attachedTo, attachTo, isAttackArrow, placeOn, reattached } from './attach';
import { insertPoint, movePointTo } from './graphicEdit';
import { addObjects, deleteObjects, graphicObject, replaceObjects, symbolObject } from './objectOps';
import { duplicateOf, scaleObject, translateObject, type GraphicObject, type SymbolObject } from './selection';

const newId = idMaker(Date.UTC(2026, 11, 21));
const L = [
  { x: 200, y: 50 },
  { x: 100, y: 50 },
  { x: 100, y: 150 },
];
const axis = (extra: Partial<GraphicObject> = {}, layerId?: string): GraphicObject => ({
  ...graphicObject({ sidc: plainSidc('25', '151403'), modifiers: {} }, [...L, { x: 180, y: 60 }], layerId, newId()),
  ...extra,
});
const unit = (x: number, y: number, layerId?: string): SymbolObject =>
  symbolObject({ config: { sidc: plainSidc('10', '121100'), modifiers: {} }, sizeMm: 10 }, { x, y }, layerId, newId());
const on = (arrow: GraphicObject, s: SymbolObject): SymbolObject => ({ ...s, attach: attachTo(arrow, s) });

describe('the place along an arrow', () => {
  it('gives the same point back: beside the line, in and around a bend, and past the ends', () => {
    for (const smooth of [false, true])
      for (const code of ['151403', '140602']) {
        const points = code === '151403' ? [...L, { x: 180, y: 60 }] : L;
        const arrow = graphicObject({ sidc: plainSidc('25', code), modifiers: {}, smooth }, points, undefined, newId());
        for (const [x, y] of [[150, 50], [150, 56], [100, 50], [93, 42], [108, 60], [100.2, 49.9], [95, 120], [100, 170], [215, 44]] as const) // prettier-ignore
          expect(placeOn(arrow, attachTo(arrow, { x, y })), `${code} ${smooth} ${x},${y}`).toEqual({ x, y });
      }
  });

  it('is a share of the length, so it stays halfway when the arrow gets longer', () => {
    const arrow = graphicObject({ sidc: plainSidc('25', '140602'), modifiers: {} }, [{ x: 0, y: 0 }, { x: 100, y: 0 }], undefined); // prettier-ignore
    const a = attachTo(arrow, { x: 50, y: 4 });
    expect(a).toEqual({ to: arrow.id, t: 0.5, offset: 4 });
    expect(placeOn({ ...arrow, points: [{ x: 0, y: 0 }, { x: 0, y: 200 }] }, a)).toEqual({ x: -4, y: 100 }); // prettier-ignore
  });

  it('does not fail on an arrow without a length', () => {
    const arrow = axis({ points: Array.from({ length: 4 }, () => ({ x: 7, y: 8 })) });
    expect(placeOn(arrow, attachTo(arrow, { x: 7, y: 8 }))).toEqual({ x: 7, y: 8 });
  });
});

describe('which arrows take a symbol', () => {
  it('the attack arrows of the plan, all of them drawn from the tip to the rear', () => {
    const codes = Object.keys(graphicsData.graphics).filter((code) =>
      isAttackArrow(graphicObject({ sidc: plainSidc('25', code), modifiers: {} }, samplePoints(code), undefined)),
    );
    expect(codes).toEqual('140601 140602 140603 140605 151401 151402 151403 151404 151406 340600 342900'.split(' '));
    for (const code of codes) expect(['axis', 'arrowLine']).toContain(graphicsData.graphics[code]!.rule);
  });

  it('only one that the symbol stands in, on the same layer; the nearest of several; never a control point', () => {
    const p = richProject();
    const sketch = { ...p.sketches[0]!, objects: [] as SketchObject[] };
    const [arrow, other] = [axis(), axis({ points: [{ x: 200, y: 56 }, { x: 100, y: 56 }, { x: 180, y: 66 }] })]; // prettier-ignore
    sketch.objects = [arrow, other];
    expect(arrowUnder(sketch, unit(150, 51))?.id).toBe(arrow.id);
    expect(arrowUnder(sketch, unit(150, 55))?.id).toBe(other.id);
    expect(arrowUnder(sketch, unit(150, 90))).toBeUndefined();
    expect(arrowUnder(sketch, unit(150, 51, 'elsewhere'))).toBeUndefined();
    expect(arrowUnder(sketch, { ...unit(150, 51), sidc: plainSidc('25', '130100') })).toBeUndefined();
    expect(arrowUnder({ ...sketch, objects: [{ ...arrow, hidden: true }] }, unit(150, 51))).toBeUndefined();
  });
});

/** The rich project with an axis and two units attached to it, on a layer or on the base level. */
function plan(layered = false) {
  const p = richProject();
  const sketch = p.sketches[0]!;
  const [folder, layer2] = sketch.layerTree;
  const layer1 = folder!.kind === 'folder' ? folder!.children[0]! : folder!;
  const layerId = layered ? layer2!.id : undefined;
  const arrow = axis({}, layerId);
  const [a, b] = [on(arrow, unit(150, 52, layerId)), on(arrow, unit(97, 100, layerId))];
  const store = createProjectStore(p);
  store.commit(addObjects(sketch.id, [arrow, a, b]));
  const objects = () => store.getState().sketches[0]!.objects;
  const get = <T extends SketchObject>(o: T) => objects().find((x) => x.id === o.id) as T | undefined;
  /** Commits, and checks that the project can be stored and that undo gives everything back. */
  const run = (recipe: Recipe) => {
    const before = store.getState().sketches;
    expect(store.commit(recipe)).toBe(true);
    const loaded = parseProject(JSON.parse(JSON.stringify(store.getState())));
    expect(loaded.ok ? [] : loaded.issues).toEqual([]);
    const after = store.getState().sketches;
    store.undo();
    expect(store.getState().sketches).toEqual(before);
    store.redo();
    expect(store.getState().sketches).toEqual(after);
  };
  return { p, store, sketch, arrow, a, b, get, run, objects, layer1Id: layer1.id, layer2Id: layer2!.id };
}
const placed = (arrow: GraphicObject | undefined, s: SymbolObject | undefined) => {
  expect(s?.attach?.to).toBe(arrow!.id);
  expect({ x: s!.x, y: s!.y }).toEqual(placeOn(arrow!, s!.attach!));
};

describe('an arrow takes its symbols along, in one undo step', () => {
  const changes: [string, (o: GraphicObject) => GraphicObject][] = [
    ['moved', (o) => translateObject(o, 12.5, -7)],
    ['one point dragged', (o) => movePointTo(o, 1, { x: 90, y: 20 })],
    ['made smooth', (o) => ({ ...o, smooth: true })],
    ['resized', (o) => scaleObject(o, { x: 100, y: 50, w: 100, h: 100 }, { x: 100, y: 50, w: 50, h: 80 })],
    ['its points in the other order', (o) => ({ ...o, points: [...o.points.slice(0, -1).reverse(), { x: 110, y: 130 }] })],
  ];
  for (const [name, change] of changes)
    it(name, () => {
      const { sketch, arrow, a, b, get, run } = plan();
      run(replaceObjects(sketch.id, [change(arrow)]));
      for (const s of [a, b]) {
        placed(get(arrow), get(s));
        expect([get(s)!.x, get(s)!.y], name).not.toEqual([s.x, s.y]);
        expect(get(s)!.attach).toEqual(s.attach);
        expect(get(s)!.sizeMm).toBe(s.sizeMm);
      }
    });

  it('a plain move is exactly the same move; so is moving both, and a new point changes nothing', () => {
    const { sketch, arrow, a, b, get, run } = plan();
    run(replaceObjects(sketch.id, [insertPoint(arrow, 1, { x: 150, y: 50 })]));
    expect([get(a), get(b)]).toEqual([a, b]);
    run(replaceObjects(sketch.id, [get(arrow)!, get(a)!].map((o) => translateObject(o, 10, 5))));
    expect(get(a)).toMatchObject({ x: 160, y: 57 });
    expect(get(b)).toMatchObject({ x: 107, y: 105 });
  });

  it('dragging a point previews the symbols, and Escape puts them back', () => {
    const { store, sketch, arrow, a, get } = plan();
    for (const y of [40, 30, 20]) store.preview(replaceObjects(sketch.id, [movePointTo(arrow, 1, { x: 90, y })]));
    placed(get(arrow), get(a));
    expect(get(a)!.y).not.toBe(a.y);
    store.cancelGesture();
    expect(get(a)).toEqual(a);
  });

  it('a symbol moved by itself stays attached at its new place; other changes do not move it', () => {
    const { sketch, arrow, a, get, run } = plan();
    run(replaceObjects(sketch.id, [translateObject(a, -30, 3)]));
    expect(get(a)).toMatchObject({ x: 120, y: 55 });
    placed(get(arrow), get(a));
    expect(get(a)!.attach!.t).toBeGreaterThan(a.attach!.t);
    run(replaceObjects(sketch.id, [{ ...get(a)!, sizeMm: 20 }]));
    expect(get(a)).toMatchObject({ x: 120, y: 55, sizeMm: 20 });
  });
});

describe('deleting, copying and layers', () => {
  it('deleting the arrow deletes its symbols, deleting a symbol keeps the arrow', () => {
    for (const layered of [false, true]) {
      const { sketch, arrow, a, b, get, run, objects } = plan(layered);
      expect(attachedTo(objects(), new Set([arrow.id]))).toEqual([a.id, b.id]);
      expect(attachedTo(objects(), new Set([arrow.id, a.id]))).toEqual([b.id]);
      run(deleteObjects(sketch.id, [a.id]));
      expect([get(arrow), get(a), get(b)].map(Boolean)).toEqual([true, false, true]);
      run(deleteObjects(sketch.id, [arrow.id]));
      expect([get(arrow), get(b)]).toEqual([undefined, undefined]);
    }
  });

  it('a copy is attached to the copy of the arrow, and free without it', () => {
    const { arrow, a } = plan();
    const ids = new Map([[arrow.id, 'arrow2'], [a.id, 'a2']]); // prettier-ignore
    const [, together] = reattached([duplicateOf(arrow, 'arrow2'), duplicateOf(a, 'a2')], ids);
    expect(together).toMatchObject({ id: 'a2', x: a.x + 5, attach: { ...a.attach, to: 'arrow2' } });
    expect(reattached([duplicateOf(a, 'a2')], new Map([[a.id, 'a2']]))[0]).not.toHaveProperty('attach');
  });

  it('a copied layer and a copied sketch have pairs of their own', () => {
    const one = plan(true);
    one.run(duplicateLayer(one.sketch.id, one.layer2Id, newId(), 'Kopie'));
    const two = plan(true);
    two.run(duplicateSketch(two.sketch.id, { frameId: newId(), sketchId: newId() }, 'Kopie', { x: 5, y: 5 }));
    for (const objects of [one.objects().slice(-3), two.store.getState().sketches[1]!.objects.slice(-3)]) {
      const [arrow, ...symbols] = objects as [GraphicObject, SymbolObject, SymbolObject];
      expect([one.arrow.id, two.arrow.id]).not.toContain(arrow.id);
      symbols.forEach((s) => placed(arrow, s));
    }
  });

  it('an arrow takes its symbols to another layer; a symbol that leaves is detached', () => {
    const { sketch, arrow, a, b, get, run, layer1Id } = plan(true);
    run(moveObjectsToLayer(sketch.id, [arrow.id], layer1Id));
    expect([arrow, a, b].map((o) => get(o)!.layerId)).toEqual([layer1Id, layer1Id, layer1Id]);
    placed(get(arrow), get(a));
    run(moveObjectsToLayer(sketch.id, [a.id], undefined));
    expect(get(a)).not.toHaveProperty('attach');
    expect(get(b)).toHaveProperty('attach');
  });

  it('deleting the layer deletes both; also a symbol that a damaged file has on another layer', () => {
    const { store, sketch, arrow, a, get, run, layer2Id } = plan(true);
    const stray = on(arrow, unit(120, 50));
    store.commit(addObjects(sketch.id, [stray]));
    run(deleteNode(sketch.id, layer2Id));
    expect([get(arrow), get(a), get(stray)]).toEqual([undefined, undefined, undefined]);
  });
});

describe('the stored format', () => {
  it('refuses a symbol attached to nothing, or to something that is no line; the read-only view leaves it out', () => {
    const { store, sketch, a } = plan();
    for (const to of [newId(), sketch.objects[2]!.id]) {
      const bad = structuredClone(store.getState()) as Project;
      (bad.sketches[0]!.objects.find((o) => o.id === a.id) as SymbolObject).attach!.to = to;
      const loaded = parseProject(bad);
      expect(loaded.ok ? [] : loaded.issues).toEqual([expect.stringContaining('attached to a line that does not exist')]);
      const shown = salvageProject(bad)!.project.sketches[0]!.objects;
      expect(shown.some((o) => o.id === a.id)).toBe(false);
      expect(shown).toHaveLength(store.getState().sketches[0]!.objects.length - 1);
    }
  });
});

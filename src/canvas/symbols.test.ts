// Symbols on the canvas (plan 4, stage 4.3): their box, moving, even resizing, selections mixed with
// drawings, and placing them as stored objects.
import { beforeAll, describe, expect, it } from 'vitest';
import { ProjectSchema, SymbolObjectSchema, type Sketch, type SketchObject } from '../model/schema';
import { createProjectStore } from '../project/store';
import { loadCodeList, type CodeList } from '../symbols/codelist';
import { createSymbolEngine } from '../symbols/engine';
import { milsymbolRenderer, ownRenderer } from '../symbols/milsymbolRenderer';
import { plainSidc } from '../symbols/sidc';
import type { EngineState } from '../symbols/useSymbolEngine';
import { richProject } from '../test/fixtures';
import { addObject, deleteObjects, symbolObject, type NewSymbol } from './objectOps';
import {
  duplicateOf,
  keepsProportions,
  marqueeHits,
  MAX_SYMBOL_MM,
  MIN_SYMBOL_MM,
  objectBounds,
  scaleObject,
  selectableObjects,
  translateObject,
  type Selectable,
  type SymbolBox,
  type SymbolObject,
} from './selection';
import { symbolBoxFor, turnedBox } from './symbolBox';

let box: SymbolBox;
let list: CodeList;
let state: EngineState;
beforeAll(async () => {
  list = await loadCodeList();
  state = {
    status: 'ready',
    list,
    abbreviations: [],
    engine: createSymbolEngine(list, [milsymbolRenderer, ownRenderer]),
  };
  box = symbolBoxFor(state);
});

const measure = (s: string) => s.length * 2;
const infantry: NewSymbol = { config: { sidc: plainSidc('10', '121100'), modifiers: {} }, sizeMm: 10 };
const at = (x: number, y: number, more: Partial<SymbolObject> = {}): SymbolObject => ({
  ...symbolObject(infantry, { x, y }, undefined),
  ...more,
});
const rect = {
  id: '01890a5d-ac96-774b-bcce-00000000aaaa',
  hidden: false,
  locked: false,
  kind: 'drawing',
  shape: 'rect',
  x: 0,
  y: 0,
  w: 10,
  h: 10,
  rotation: 0,
  fill: { color: '#000000' },
} as Extract<SketchObject, { kind: 'drawing' }>;

describe('the box of a symbol', () => {
  it('is what the engine draws, around its point, in mm', () => {
    const b = box(at(50, 40));
    // A friendly unit frame is 1.5 × 1 of its size, and has an outline.
    expect(b.w).toBeGreaterThan(14.9);
    expect(b.w).toBeLessThan(17);
    expect(b.h).toBeGreaterThan(9.9);
    expect(b.h).toBeLessThan(12);
    expect(b.x + b.w / 2).toBeCloseTo(50, 1);
    expect(b.y + b.h / 2).toBeCloseTo(40, 1);
    const big = box(at(50, 40, { sizeMm: 20 }));
    expect(big.w).toBeCloseTo(2 * b.w, 6);
  });

  it('includes the labels; a headquarters stands above its point', () => {
    expect(box(at(0, 0, { modifiers: { T: 'LONG NAME' } })).w).toBeGreaterThan(box(at(0, 0)).w + 5);
    const hq = box(at(0, 0, { sidc: { ...infantry.config.sidc, hqTfDummy: '2' } }));
    expect(hq.y + hq.h).toBeLessThan(1);
    expect(hq.x).toBeGreaterThan(-1);
  });

  it('turns only where the standard allows rotation', () => {
    const event = { sidc: plainSidc('25', '281300'), modifiers: {} };
    const upright = box(at(0, 0, event));
    const turned = box(at(0, 0, { ...event, rotation: 90 }));
    expect(turned.w).toBeCloseTo(upright.h, 6);
    expect(turned.h).toBeCloseTo(upright.w, 6);
    expect(box(at(0, 0, { rotation: 90 }))).toEqual(box(at(0, 0)));
    const b = turnedBox({ x: 0, y: -1, w: 10, h: 1 }, 90);
    expect([b.x, b.y, b.w, b.h].map((n) => Math.round(n * 1e6) / 1e6 + 0)).toEqual([0, 0, 1, 10]);
  });

  it('is a square of the basic size until the engine is there; a placeholder has the size of its box', () => {
    expect(symbolBoxFor({ status: 'loading' })(at(50, 40))).toEqual({ x: 45, y: 35, w: 10, h: 10 });
    const b = box(at(0, 0, { sidc: plainSidc('10', '165400') }));
    expect([b.x, b.y, b.w, b.h]).toEqual([-9.5, -6, 19, 12]);
  });
});

describe('selecting and editing', () => {
  it('symbols are selectable like drawings, unless hidden, locked or on a hidden or locked layer', () => {
    const layer = { kind: 'layer', id: 'L', name: 'L', visible: true, locked: false, opacity: 1 } as const;
    const base = at(0, 0);
    const onLayer = at(0, 0, { layerId: 'L' });
    const sketch = (more: object): Sketch => ({
      id: 's',
      name: 'S',
      widthMm: 100,
      heightMm: 100,
      layerTree: [{ ...layer, objectIds: [onLayer.id], ...more }],
      objects: [base, onLayer, at(0, 0, { hidden: true }), at(0, 0, { locked: true })],
      phaseIds: [],
    });
    expect(selectableObjects(sketch({})).map((o) => o.id)).toEqual([base.id, onLayer.id]);
    expect(selectableObjects(sketch({ visible: false })).map((o) => o.id)).toEqual([base.id]);
    expect(selectableObjects(sketch({ locked: true })).map((o) => o.id)).toEqual([base.id]);
  });

  it('the marquee takes a symbol when its whole drawing is inside, not only its point', () => {
    const s = at(50, 40);
    const hits = (x: number, w: number) => marqueeHits([s], { x, y: 20, w, h: 40 }, measure, box);
    expect(hits(40, 20)).toEqual([s.id]);
    expect(hits(45, 20)).toEqual([]);
  });

  it('moves, and duplicates with a new id and all its fields', () => {
    const s = at(50, 40, { modifiers: { T: '1-11' } });
    expect(translateObject(s, 1.005, -2)).toEqual({ ...s, x: 51.01, y: 38 });
    const copy = duplicateOf(s);
    expect(copy).toEqual({ ...s, id: copy.id, x: 55, y: 45 });
    expect(copy.id).not.toBe(s.id);
  });

  it('resizes evenly: its box lands in the new box', () => {
    const s = at(50, 40);
    const from = box(s);
    const to = { x: from.x, y: from.y, w: from.w * 2, h: from.h * 2 };
    const big = scaleObject(s, from, to);
    expect(big.sizeMm).toBe(20);
    expect(box(big).x).toBeCloseTo(to.x, 1);
    expect(box(big).h).toBeCloseTo(to.h, 1);
    expect(SymbolObjectSchema.safeParse(big).success).toBe(true);
  });

  it('is never stretched, and stays within its size limits', () => {
    const from = { x: 0, y: 0, w: 100, h: 100 };
    const s = at(50, 50);
    expect(scaleObject(s, from, { ...from, w: 400 })).toMatchObject({ x: 200, y: 50, sizeMm: 20 });
    expect(scaleObject(s, from, { ...from, w: 1, h: 1 }).sizeMm).toBe(MIN_SYMBOL_MM);
    expect(scaleObject(s, from, { ...from, w: 1e4, h: 1e4 }).sizeMm).toBe(MAX_SYMBOL_MM);
  });

  it('a mixed selection: the rectangle stretches, the symbol does not; symbols alone keep proportions', () => {
    const mixed: Selectable[] = [rect, at(5, 5)];
    expect(keepsProportions(mixed)).toBe(false);
    expect(keepsProportions([at(5, 5)])).toBe(true);
    const from = { x: 0, y: 0, w: 10, h: 10 };
    const [r, s] = mixed.map((o) => scaleObject(o, from, { ...from, w: 40 }));
    expect(r).toMatchObject({ w: 40, h: 10 });
    expect(s).toMatchObject({ x: 20, y: 5, sizeMm: 20 });
    expect(objectBounds(rect, measure, box)).toEqual(from);
  });
});

describe('placing', () => {
  it('stores a valid symbol on the layer, as one undo step, and deletes it from both', () => {
    const p = richProject();
    const sketch = p.sketches.find((s) => s.layerTree.some((n) => n.kind === 'layer'))!;
    const layer = sketch.layerTree.find((n) => n.kind === 'layer')!;
    const store = createProjectStore(p);
    const o = symbolObject(infantry, { x: 10.123, y: 20 }, layer.id);
    expect(o).toMatchObject({ x: 10.12, y: 20, sizeMm: 10, layerId: layer.id });
    expect('rotation' in o).toBe(false);
    store.commit(addObject(sketch.id, o));
    expect(ProjectSchema.safeParse(store.getState()).success).toBe(true);
    store.commit(deleteObjects(sketch.id, [o.id]));
    expect(ProjectSchema.safeParse(store.getState()).success).toBe(true);
    store.undo();
    store.undo();
    expect(store.getState().sketches).toEqual(p.sketches);
  });
});

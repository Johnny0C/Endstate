// Selection and editing (plan 3, stage 3.3): what can be selected, boxes, marquee, the resize maths
// for each shape, and the move/duplicate/delete recipes as single undo steps.
import { describe, expect, it } from 'vitest';
import { DrawingObjectSchema, ProjectSchema, type LayerNode, type Sketch, type SketchObject } from '../model/schema';
import { createProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { addObjects, deleteObjects, replaceObjects, toObject } from './objectOps';
import type { TextMeasure } from './render';
import {
  duplicateOf,
  DUPLICATE_OFFSET_MM,
  handlePoint,
  marqueeHits,
  objectBounds,
  keepsProportions,
  resizeBox,
  scaleObject,
  selectableObjects,
  translateObject,
  unionBox,
} from './selection';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;

/** Symbols have their own tests (symbols.test.ts). */
const symbolBox = () => ({ x: 0, y: 0, w: 1, h: 1 });
/** A fixed-width font: every character 2 mm wide. */
const measure: TextMeasure = (s) => s.length * 2;
const stroke = { color: '#000000', widthMm: 0.5, dash: 'solid' as const };
let n = 0;
const nextId = () => `01890a5d-ac96-774b-bcce-${String(++n).padStart(12, '0')}`;
const base = (extra: Partial<Drawing> = {}) => ({ id: nextId(), hidden: false, locked: false, kind: 'drawing' as const, ...extra });

const line = (x0: number, y0: number, x1: number, y1: number, extra: Partial<Drawing> = {}) =>
  ({ ...base(extra), shape: 'line', points: [{ x: x0, y: y0 }, { x: x1, y: y1 }], stroke }) as Drawing;
const rect = (x: number, y: number, w: number, h: number, extra: Partial<Drawing> = {}) =>
  ({ ...base(extra), shape: 'rect', x, y, w, h, rotation: 0, stroke }) as Drawing;
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  ({ ...base(), shape: 'ellipse', cx, cy, rx, ry, rotation: 0, stroke }) as Drawing;
const polygon = () =>
  ({ ...base(), shape: 'polygon', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 20 }], fill: { color: '#0070C066' } }) as Drawing;
const text = (x: number, y: number, s: string, box?: { w: number }) =>
  ({
    ...base(),
    shape: 'text',
    x,
    y,
    rotation: 0,
    text: s,
    font: { family: 'Roboto', sizePt: 12, bold: false, italic: false, underline: false, align: 'left' },
    color: '#000000',
    ...(box ? { box } : {}),
  }) as Drawing;

const layer = (id: string, objectIds: string[], o: { visible?: boolean; locked?: boolean } = {}): LayerNode => ({
  kind: 'layer',
  id,
  name: id,
  visible: o.visible ?? true,
  locked: o.locked ?? false,
  opacity: 1,
  objectIds,
});
const sketchOf = (layerTree: LayerNode[], objects: SketchObject[]): Sketch => ({
  id: 's',
  name: 'S',
  widthMm: 200,
  heightMm: 100,
  layerTree,
  objects,
  phaseIds: [],
});
const valid = (o: Drawing) => expect(DrawingObjectSchema.safeParse(o).success).toBe(true);

describe('what can be selected (master prompt §8.5)', () => {
  it('shown, unlocked objects on the base level or on visible, unlocked layers, in draw order', () => {
    const a = line(0, 0, 1, 1);
    const hiddenObj = line(0, 0, 1, 1, { hidden: true });
    const lockedObj = line(0, 0, 1, 1, { locked: true });
    const onTop = line(0, 0, 1, 1, { layerId: 'L1' });
    const onLocked = line(0, 0, 1, 1, { layerId: 'L2' });
    const inLockedFolder = line(0, 0, 1, 1, { layerId: 'L3' });
    const onHidden = line(0, 0, 1, 1, { layerId: 'L4' });
    const sketch = sketchOf(
      [
        layer('L1', [onTop.id]),
        layer('L2', [onLocked.id], { locked: true }),
        {
          kind: 'folder',
          id: 'F',
          name: 'F',
          expanded: true,
          visible: true,
          locked: true,
          children: [layer('L3', [inLockedFolder.id])],
        },
        layer('L4', [onHidden.id], { visible: false }),
      ],
      [a, hiddenObj, lockedObj, onTop, onLocked, inLockedFolder, onHidden],
    );
    expect(selectableObjects(sketch).map((o) => o.id)).toEqual([a.id, onTop.id]);
  });
});

describe('bounds and marquee', () => {
  it('each shape has its geometric box (line width not included)', () => {
    expect(objectBounds(line(10, 20, 4, 30), measure, symbolBox)).toEqual({ x: 4, y: 20, w: 6, h: 10 });
    expect(objectBounds(rect(1, 2, 3, 4), measure, symbolBox)).toEqual({ x: 1, y: 2, w: 3, h: 4 });
    expect(objectBounds(ellipse(10, 10, 5, 2), measure, symbolBox)).toEqual({ x: 5, y: 8, w: 10, h: 4 });
    expect(objectBounds(polygon(), measure, symbolBox)).toEqual({ x: 0, y: 0, w: 10, h: 20 });
    const t = objectBounds(text(5, 5, 'abc\nab'), measure, symbolBox);
    expect(t.x).toBe(5);
    expect(t.w).toBe(6); // widest line, 3 characters
    expect(t.h).toBeCloseTo(2 * 12 * (25.4 / 72) * 1.2);
    expect(objectBounds(text(0, 0, 'a', { w: 40 }), measure, symbolBox).w).toBe(40);
  });

  it('unionBox spans all boxes; none gives undefined', () => {
    expect(unionBox([])).toBeUndefined();
    expect(unionBox([{ x: 0, y: 0, w: 1, h: 1 }, { x: 5, y: -2, w: 1, h: 1 }])).toEqual({ x: 0, y: -2, w: 6, h: 3 });
  });

  it('the marquee selects only objects lying wholly inside it', () => {
    const inside = rect(10, 10, 5, 5);
    const across = rect(18, 10, 5, 5);
    const exact = line(0, 0, 20, 0);
    expect(marqueeHits([inside, across, exact], { x: 0, y: 0, w: 20, h: 20 }, measure, symbolBox)).toEqual([inside.id, exact.id]);
  });
});

describe('moving', () => {
  it('moves every shape by dx, dy, rounded to 0.01 mm', () => {
    const shapes = [line(0, 0, 1, 1), rect(1, 1, 2, 2), ellipse(5, 5, 1, 1), polygon(), text(0, 0, 'x')];
    for (const o of shapes) {
      const moved = translateObject(o, 1.004, -2);
      valid(moved);
      const a = objectBounds(o, measure, symbolBox);
      const b = objectBounds(moved, measure, symbolBox);
      expect(b.x).toBeCloseTo(a.x + 1, 2);
      expect(b.y).toBeCloseTo(a.y - 2, 2);
      expect(b.w).toBeCloseTo(a.w, 2);
    }
  });
});

describe('resizing', () => {
  const box = { x: 10, y: 10, w: 20, h: 10 };

  it('handles sit on the corners and edge middles', () => {
    expect(handlePoint(box, 'nw')).toEqual({ x: 10, y: 10 });
    expect(handlePoint(box, 'e')).toEqual({ x: 30, y: 15 });
    expect(handlePoint(box, 's')).toEqual({ x: 20, y: 20 });
  });

  it('keeps the opposite corner or edge in place', () => {
    expect(resizeBox(box, 'se', { x: 50, y: 30 }, false)).toEqual({ x: 10, y: 10, w: 40, h: 20 });
    expect(resizeBox(box, 'nw', { x: 0, y: 5 }, false)).toEqual({ x: 0, y: 5, w: 30, h: 15 });
    // An edge handle changes one side only.
    expect(resizeBox(box, 'e', { x: 40, y: 99 }, false)).toEqual({ x: 10, y: 10, w: 30, h: 10 });
    expect(resizeBox(box, 'n', { x: 99, y: 0 }, false)).toEqual({ x: 10, y: 0, w: 20, h: 20 });
  });

  it('never flips and never gets smaller than the minimum', () => {
    expect(resizeBox(box, 'se', { x: 0, y: 0 }, false, 1)).toEqual({ x: 10, y: 10, w: 1, h: 1 });
    expect(resizeBox(box, 'nw', { x: 100, y: 100 }, false, 1)).toEqual({ x: 29, y: 19, w: 1, h: 1 });
  });

  it('Shift keeps proportions on a corner handle (the larger factor wins)', () => {
    expect(resizeBox(box, 'se', { x: 50, y: 15 }, true)).toEqual({ x: 10, y: 10, w: 40, h: 20 });
    expect(resizeBox(box, 'nw', { x: 10, y: -10 }, true)).toEqual({ x: -30, y: -10, w: 60, h: 30 });
  });

  it('a flat side (a straight horizontal line) keeps its size', () => {
    const flat = { x: 0, y: 5, w: 10, h: 0 };
    expect(resizeBox(flat, 'se', { x: 20, y: 50 }, false)).toEqual({ x: 0, y: 5, w: 20, h: 0 });
    expect(resizeBox(flat, 'se', { x: 20, y: 50 }, true)).toEqual({ x: 0, y: 5, w: 20, h: 0 });
  });

  const from = { x: 0, y: 0, w: 20, h: 20 };
  const to = { x: 10, y: 10, w: 40, h: 10 }; // ×2 wide, ×0.5 high, moved by 10, 10

  it('scales points of lines, polylines, freehand lines and polygons', () => {
    const l = scaleObject(line(0, 0, 20, 20), from, to);
    expect(l.shape === 'line' && l.points).toEqual([{ x: 10, y: 10 }, { x: 50, y: 20 }]);
    const g = scaleObject(polygon(), from, to);
    expect(g.shape === 'polygon' && g.points).toEqual([{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 20, y: 20 }]);
    valid(l);
    valid(g);
  });

  it('scales rectangles and ellipses; line width stays', () => {
    const r = scaleObject(rect(10, 10, 10, 10), from, to);
    expect(r).toMatchObject({ x: 30, y: 15, w: 20, h: 5, stroke: { widthMm: 0.5 } });
    const e = scaleObject(ellipse(10, 10, 10, 10), from, to);
    expect(e).toMatchObject({ cx: 30, cy: 15, rx: 20, ry: 5 });
    valid(r);
    valid(e);
  });

  it('scales text: font by √(sx·sy), box width by sx', () => {
    const t = scaleObject(text(0, 0, 'abc', { w: 10 }), from, to);
    expect(t).toMatchObject({ x: 10, y: 10, font: { sizePt: 12 }, box: { w: 20 } }); // √(2·0.5) = 1
    const big = scaleObject(text(0, 0, 'abc'), from, { x: 0, y: 0, w: 30, h: 30 });
    expect(big.shape === 'text' && big.font.sizePt).toBe(18);
    valid(t);
  });

  it('sizes never round down to zero (the stored format needs positive sizes)', () => {
    const tiny = scaleObject(rect(0, 0, 0.01, 0.01), { x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 1, h: 1 });
    valid(tiny);
    const flatLine = scaleObject(line(0, 5, 10, 5), { x: 0, y: 5, w: 10, h: 0 }, { x: 0, y: 5, w: 30, h: 0 });
    expect(flatLine.shape === 'line' && flatLine.points).toEqual([{ x: 0, y: 5 }, { x: 30, y: 5 }]);
  });

  it('a selection of only text keeps its proportions', () => {
    expect(keepsProportions([text(0, 0, 'a'), text(1, 1, 'b')])).toBe(true);
    expect(keepsProportions([text(0, 0, 'a'), rect(0, 0, 1, 1)])).toBe(false);
    expect(keepsProportions([])).toBe(false);
  });
});

describe('recipes (one undo step each)', () => {
  const setup = () => {
    const p = richProject();
    const sketch = p.sketches.find((s) => s.layerTree.some((x) => x.kind === 'layer'));
    if (!sketch) throw new Error('fixture has a layered sketch');
    const top = sketch.layerTree.find((x) => x.kind === 'layer');
    if (top?.kind !== 'layer') throw new Error('fixture has a top-level layer');
    return { p, sketch, top, store: createProjectStore(p) };
  };
  const sk = (store: ReturnType<typeof createProjectStore>, id: string) =>
    store.getState().sketches.find((s) => s.id === id) as Sketch;

  it('replaceObjects keeps the z-order; duplicate adds copies on top of their layer; delete removes them', () => {
    const { p, sketch, top, store } = setup();
    const a = toObject({ shape: 'rect', x: 0, y: 0, w: 5, h: 5, rotation: 0, stroke }, undefined) as Drawing;
    const b = toObject({ shape: 'rect', x: 10, y: 0, w: 5, h: 5, rotation: 0, stroke }, top.id) as Drawing;
    store.commit(addObjects(sketch.id, [a, b]));
    const order = sk(store, sketch.id).objects.map((o) => o.id);

    store.commit(replaceObjects(sketch.id, [translateObject(a, 3, 4)]));
    expect(sk(store, sketch.id).objects.map((o) => o.id)).toEqual(order);
    expect(sk(store, sketch.id).objects.find((o) => o.id === a.id)).toMatchObject({ x: 3, y: 4 });

    const copies = [duplicateOf(a), duplicateOf(b)];
    expect(copies[1]).toMatchObject({ x: 10 + DUPLICATE_OFFSET_MM, y: DUPLICATE_OFFSET_MM, layerId: top.id });
    expect(copies[0]?.id).not.toBe(a.id);
    store.commit(addObjects(sketch.id, copies));
    const layerAfter = sk(store, sketch.id).layerTree.find((x) => x.id === top.id);
    expect(layerAfter?.kind === 'layer' && layerAfter.objectIds.at(-1)).toBe(copies[1]?.id);
    expect(ProjectSchema.safeParse(store.getState()).success).toBe(true);

    store.commit(deleteObjects(sketch.id, [b.id, copies[1]?.id as string]));
    const afterDelete = sk(store, sketch.id);
    expect(afterDelete.objects.some((o) => o.id === b.id)).toBe(false);
    const layerAfterDelete = afterDelete.layerTree.find((x) => x.id === top.id);
    expect(layerAfterDelete?.kind === 'layer' && layerAfterDelete.objectIds.includes(b.id)).toBe(false);
    expect(ProjectSchema.safeParse(store.getState()).success).toBe(true);

    // Four actions, four undo steps, back to the start.
    for (let i = 0; i < 4; i++) expect(store.undo()).toBe(true);
    expect(store.getState().sketches).toEqual(p.sketches);
    expect(store.commit(deleteObjects(sketch.id, ['not-there']))).toBe(false);
  });

  it('a resize gesture of many previews is one undo step', () => {
    const { p, sketch, store } = setup();
    const r = toObject({ shape: 'rect', x: 0, y: 0, w: 10, h: 10, rotation: 0, stroke }, undefined) as Drawing;
    store.commit(addObjects(sketch.id, [r]));
    const from = { x: 0, y: 0, w: 10, h: 10 };
    for (const w of [12, 15, 20]) store.preview(replaceObjects(sketch.id, [scaleObject(r, from, { ...from, w })]));
    store.endGesture();
    expect(sk(store, sketch.id).objects.find((o) => o.id === r.id)).toMatchObject({ w: 20 });
    store.undo();
    expect(sk(store, sketch.id).objects.find((o) => o.id === r.id)).toMatchObject({ w: 10 });
    store.undo();
    expect(store.getState().sketches).toEqual(p.sketches);
  });
});

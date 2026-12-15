// Drawing tools (plan 3, stage 3.2): geometry, what each tool stores, and where new objects go.
import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE } from '../drawing/presets';
import { DrawingObjectSchema, ProjectSchema, type LayerNode } from '../model/schema';
import { createProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { constrain45, dragBox, pathLength, screenToSketch, simplify } from './geometry';
import { addObject, drawTarget, toObject } from './objectOps';
import {
  addPoint,
  dragShape,
  nextPoint,
  pathShape,
  pointsShape,
  TOOLS,
  textShape,
  toolForKey,
  type NewShape,
} from './tools';

const S = DEFAULT_STYLE;
const measure = (s: string) => s.length * 2;
const MIN = 0.5;
/** A tool's result must be a valid stored drawing object. */
const stored = (shape: NewShape | null) => {
  expect(shape).not.toBeNull();
  const o = toObject(shape as NewShape, undefined, '01890a5d-ac96-774b-bcce-b302099a8057');
  expect(DrawingObjectSchema.safeParse(o).success).toBe(true);
  return o;
};

describe('geometry', () => {
  it('simplify keeps the ends and drops points within the tolerance', () => {
    const wobbly = Array.from({ length: 101 }, (_, i) => ({ x: i, y: i % 2 ? 0.1 : -0.1 }));
    expect(simplify(wobbly, 0.2)).toEqual([wobbly[0], wobbly[100]]);
    const corner = [
      { x: 0, y: 0 },
      { x: 5, y: 0.05 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect(simplify(corner, 0.2)).toEqual([corner[0], corner[2], corner[3]]);
    // Long strokes do not overflow (no recursion).
    const long = Array.from({ length: 20_000 }, (_, i) => ({ x: i * 0.1, y: Math.sin(i / 500) * 20 }));
    expect(simplify(long, 0.2).length).toBeLessThan(500);
  });

  it('constrain45 snaps the direction to 45° steps and keeps the length', () => {
    const p = constrain45({ x: 0, y: 0 }, { x: 10, y: 1 });
    expect(p.x).toBeCloseTo(Math.hypot(10, 1));
    expect(p.y).toBeCloseTo(0);
    const d = constrain45({ x: 0, y: 0 }, { x: 10, y: 8 });
    expect(d.x).toBeCloseTo(d.y);
  });

  it('dragBox works in every drag direction; square uses the longer side', () => {
    expect(dragBox({ x: 10, y: 10 }, { x: 4, y: 2 }, false)).toEqual({ x: 4, y: 2, w: 6, h: 8 });
    expect(dragBox({ x: 10, y: 10 }, { x: 4, y: 12 }, true)).toEqual({ x: 4, y: 10, w: 6, h: 6 });
    expect(pathLength([{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 3, y: 0 }])).toBe(9);
  });
});

describe('screen to sketch mm', () => {
  const size = { widthMm: 100, heightMm: 70 };
  it('maps a point in a frame on the sheet and full-size to the same sketch point', () => {
    // The same sketch in a frame at 2 px/mm, and full-size at 8 px/mm.
    const frame = { left: 340, top: 220, width: 200, height: 140 };
    const full = { left: 50, top: 60, width: 800, height: 560 };
    const a = screenToSketch({ clientX: 340 + 25 * 2, clientY: 220 + 40 * 2 }, frame, size);
    const b = screenToSketch({ clientX: 50 + 25 * 8, clientY: 60 + 40 * 8 }, full, size);
    expect(a.p).toEqual({ x: 25, y: 40 });
    expect(b.p).toEqual({ x: 25, y: 40 });
    expect([a.mmPerPx, b.mmPerPx]).toEqual([0.5, 0.125]);
  });
  it('goes on past the edges of the sketch', () => {
    const at = screenToSketch({ clientX: 0, clientY: 160 }, { left: 10, top: 10, width: 200, height: 140 }, size);
    expect(at.p).toEqual({ x: -5, y: 75 });
  });
});

describe('tools', () => {
  it('has the 11 tools with their keyboard shortcuts', () => {
    expect(TOOLS.map((x) => x.key).join('')).toBe('VPLAYRCEGFT');
    expect(toolForKey('r')).toBe('rect');
    expect(toolForKey('Q')).toBeUndefined();
  });

  it('line and arrow: two points; the arrow has a filled head; Shift snaps to 45°', () => {
    const line = stored(dragShape('line', { x: 1, y: 1 }, { x: 11, y: 2 }, true, S, MIN));
    expect(line).toMatchObject({ shape: 'line', points: [{ x: 1, y: 1 }, { x: 11.05, y: 1 }] });
    expect(line).not.toHaveProperty('endArrow');
    const arrow = stored(dragShape('arrow', { x: 0, y: 0 }, { x: 5, y: 5 }, false, S, MIN));
    expect(arrow).toMatchObject({ shape: 'line', endArrow: 'filled', stroke: S.stroke });
    expect(dragShape('line', { x: 0, y: 0 }, { x: 0.2, y: 0.2 }, false, S, MIN)).toBeNull();
  });

  it('rectangle, circle and ellipse from a drag; Shift squares; tiny drags make nothing', () => {
    expect(stored(dragShape('rect', { x: 20, y: 5 }, { x: 10, y: 25 }, false, S, MIN))).toMatchObject({
      shape: 'rect',
      x: 10,
      y: 5,
      w: 10,
      h: 20,
      rotation: 0,
    });
    expect(dragShape('rect', { x: 0, y: 0 }, { x: 10, y: 4 }, true, S, MIN)).toMatchObject({ w: 10, h: 10 });
    expect(stored(dragShape('circle', { x: 0, y: 0 }, { x: 10, y: 4 }, false, S, MIN))).toMatchObject({
      shape: 'ellipse',
      cx: 5,
      cy: 5,
      rx: 5,
      ry: 5,
    });
    expect(dragShape('ellipse', { x: 0, y: 0 }, { x: 10, y: 4 }, false, S, MIN)).toMatchObject({ rx: 5, ry: 2 });
    expect(dragShape('rect', { x: 0, y: 0 }, { x: 10, y: 0.1 }, false, S, MIN)).toBeNull();
  });

  it('freehand is simplified; a filled area becomes a filled polygon without the closing point', () => {
    const pts = Array.from({ length: 50 }, (_, i) => ({ x: i * 0.5, y: 0.01 * (i % 3) }));
    const free = stored(pathShape('freehand', pts, S, MIN));
    expect(free).toMatchObject({ shape: 'freehand', points: [{ x: 0, y: 0 }, { x: 24.5, y: 0.01 }] });
    const loop = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 0.1, y: 0.1 },
    ];
    const area = stored(pathShape('area', loop, S, MIN));
    expect(area).toMatchObject({ shape: 'polygon', fill: S.fill });
    expect(area).not.toHaveProperty('stroke');
    expect((area as { points: unknown[] }).points).toHaveLength(4);
    expect(pathShape('freehand', [{ x: 0, y: 0 }, { x: 0.1, y: 0 }], S, MIN)).toBeNull();
    expect(pathShape('area', [{ x: 0, y: 0 }, { x: 10, y: 0 }], S, MIN)).toBeNull();
  });

  it('polyline and polygon from clicks; repeated clicks on one spot add one point', () => {
    let pts = addPoint([], { x: 0, y: 0 }, MIN);
    pts = addPoint(pts, { x: 10, y: 0 }, MIN);
    pts = addPoint(pts, { x: 10.1, y: 0 }, MIN); // the second click of a double-click
    expect(pts).toHaveLength(2);
    expect(stored(pointsShape('polyline', pts, S))).toMatchObject({ shape: 'polyline' });
    expect(pointsShape('polygon', pts, S)).toBeNull();
    pts = addPoint(pts, nextPoint(pts, { x: 11, y: 9 }, true), MIN);
    expect(pts[2]?.x).toBeCloseTo(10);
    const poly = stored(pointsShape('polygon', pts, S));
    expect(poly).toMatchObject({ shape: 'polygon', stroke: S.stroke });
    expect(poly).not.toHaveProperty('fill');
  });

  it('text: placed at its top-left with the current font; empty text makes nothing', () => {
    expect(stored(textShape({ x: 3.333, y: 4 }, 'Doel\nNoord  \n', S, measure))).toMatchObject({
      shape: 'text',
      x: 3.33,
      y: 4,
      text: 'Doel\nNoord',
      font: S.font,
      color: '#000000',
    });
    expect(textShape({ x: 0, y: 0 }, '  \n ', S, measure)).toBeNull();
  });
});

describe('new objects', () => {
  const sketchWithLayers = () => {
    const p = richProject();
    const sketch = p.sketches.find((s) => s.layerTree.length > 0);
    if (!sketch) throw new Error('fixture has a layered sketch');
    return { p, sketch };
  };
  const layers = (nodes: readonly LayerNode[]): LayerNode[] =>
    nodes.flatMap((n) => (n.kind === 'folder' ? [n, ...layers(n.children)] : [n]));

  it('go to the base level, or to the active layer, which must be visible and unlocked', () => {
    const { sketch } = sketchWithLayers();
    const all = layers(sketch.layerTree);
    const folder = all.find((n) => n.kind === 'folder');
    const inFolder = all.find((n) => n.kind === 'layer' && folder?.kind === 'folder' && folder.children.includes(n));
    const top = sketch.layerTree.find((n) => n.kind === 'layer');
    if (!folder || !inFolder || !top || folder.kind !== 'folder') throw new Error('fixture');
    expect(drawTarget(sketch, undefined)).toEqual({ layerId: undefined });
    expect(drawTarget(sketch, 'gone')).toEqual({ layerId: undefined });
    expect(drawTarget(sketch, top.id)).toEqual({ layerId: top.id });
    top.locked = true;
    expect(drawTarget(sketch, top.id)).toEqual({ refused: 'draw.layerLocked' });
    folder.visible = false; // hidden through its folder
    expect(drawTarget(sketch, inFolder.id)).toEqual({ refused: 'draw.layerHidden' });
  });

  it('are added on top, one undo step each, and keep the project valid', () => {
    const { p, sketch } = sketchWithLayers();
    const top = sketch.layerTree.find((n) => n.kind === 'layer');
    if (top?.kind !== 'layer') throw new Error('fixture');
    const store = createProjectStore(p);
    const shape = dragShape('rect', { x: 0, y: 0 }, { x: 10, y: 10 }, false, S, MIN) as NewShape;
    store.commit(addObject(sketch.id, toObject(shape, undefined)));
    const layered = toObject(shape, top.id);
    store.commit(addObject(sketch.id, layered));
    const s = store.getState();
    const after = s.sketches.find((x) => x.id === sketch.id);
    expect(after?.objects).toHaveLength(sketch.objects.length + 2);
    expect(after?.objects.at(-1)).toEqual(layered);
    const layerAfter = after?.layerTree.find((n) => n.id === top.id);
    expect(layerAfter?.kind === 'layer' && layerAfter.objectIds.at(-1)).toBe(layered.id);
    expect(ProjectSchema.safeParse(s).success).toBe(true);
    store.undo();
    store.undo();
    expect(store.getState().sketches).toEqual(p.sketches);
    expect(store.commit(addObject('no-such-sketch', layered))).toBe(false);
  });
});

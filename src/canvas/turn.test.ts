// Turning drawings (decision 52): each shape, boxes and the marquee around turned shapes, resizing along a
// turned shape's own sides, several at once, and the places of the handle.
import { describe, expect, it } from 'vitest';
import { DrawingObjectSchema, type SketchObject } from '../model/schema';
import type { Point } from './geometry';
import type { TextMeasure } from './render';
import {
  frameOf,
  handlePoint,
  keepsProportions,
  marqueeHits,
  objectBounds,
  resizeInFrame,
  scaleObject,
  turnTogether,
  type Handle,
} from './selection';
import { withBox } from './textBox';
import { baseAngle, canTurn, centreOf, frameCorners, normalAngle, snapTurn, turnHandle, turnObject, turnPoint } from './turn';

type Drawing = Extract<SketchObject, { kind: 'drawing' }>;
const measure: TextMeasure = (s) => s.length * 2;
const symbolBox = () => ({ x: 0, y: 0, w: 1, h: 1 });
const stroke = { color: '#000000', widthMm: 0.5, dash: 'solid' as const };
let n = 0;
const make = (shape: object) =>
  ({
    id: `01890a5d-ac96-774b-bcce-${String(++n).padStart(12, '0')}`,
    hidden: false,
    locked: false,
    kind: 'drawing',
    ...shape,
  }) as Drawing;
const rect = (rotation = 0) => make({ shape: 'rect', x: 10, y: 20, w: 40, h: 20, rotation, stroke });
const ellipse = (rx: number, ry: number, rotation = 0) =>
  make({ shape: 'ellipse', cx: 50, cy: 50, rx, ry, rotation, stroke });
const line = (extra = {}) => make({ shape: 'line', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], stroke, ...extra });
const text = (rotation = 0, extra = {}) =>
  make({
    shape: 'text',
    x: 10,
    y: 10,
    rotation,
    text: 'Doel',
    font: { family: 'Roboto', sizePt: 12, bold: false, italic: false, underline: false, align: 'left' },
    color: '#000000',
    ...extra,
  });
const bounds = (o: Drawing) => objectBounds(o, measure, symbolBox);
const frame = (o: Drawing) => frameOf(o, bounds(o), measure);
const near = (a: Point, b: Point, digits = 1) => {
  expect(a.x).toBeCloseTo(b.x, digits);
  expect(a.y).toBeCloseTo(b.y, digits);
};
const valid = (o: unknown) => expect(DrawingObjectSchema.safeParse(o).success).toBe(true);

describe('turning one drawing', () => {
  it('a rectangle keeps its size and centre and stores the angle, clockwise', () => {
    const o = turnObject(rect(), 90, { x: 30, y: 30 });
    expect(o).toMatchObject({ x: 10, y: 20, w: 40, h: 20, rotation: 90 });
    valid(o);
    expect(bounds(o)).toMatchObject({ w: expect.closeTo(20), h: expect.closeTo(40) });
    // Around another point, its centre goes along.
    near(centreOf(bounds(turnObject(rect(), 90, { x: 0, y: 0 }))), { x: -30, y: 30 });
  });

  it('lines turn their points, and a bend stays', () => {
    const o = turnObject(line({ bend: 90 }), 90, { x: 0, y: 0 });
    expect(o).toMatchObject({ points: [{ x: 0, y: 0 }, { x: 0, y: 10 }], bend: 90 });
    expect('rotation' in o).toBe(false);
    valid(o);
  });

  it('a text turned around its centre keeps that centre', () => {
    const o = text();
    const c = centreOf(bounds(o));
    const turned = turnObject(o, 60, c);
    expect(turned).toMatchObject({ rotation: 60 });
    near(centreOf(frame(turned).box), c);
    near(centreOf(bounds(turned)), c);
    valid(turned);
  });

  it('a circle by itself cannot be turned; a turned ellipse can be turned back', () => {
    expect(canTurn([ellipse(10, 10)])).toBe(false);
    expect(canTurn([ellipse(10, 5)])).toBe(true);
    expect(canTurn([ellipse(10, 10, 30)])).toBe(true);
    expect(canTurn([ellipse(10, 10), ellipse(5, 5)])).toBe(true);
    expect(canTurn([])).toBe(false);
  });

  it('angles stay above -180 and up to 180, and snap to steps from the angle it has', () => {
    expect([190, -180, 360, -90, 450].map(normalAngle)).toEqual([-170, 180, 0, -90, 90]);
    expect(snapTurn(40, 7, 15)).toBe(38); // 7 + 38 = 45
    expect(baseAngle(line({ points: [{ x: 0, y: 0 }, { x: 5, y: 5 }] }))).toBeCloseTo(45);
  });
});

describe('boxes of turned drawings', () => {
  it('are upright and fit around the shape', () => {
    const r = bounds(rect(45));
    expect(r.w).toBeCloseTo(60 * Math.SQRT1_2);
    expect(r.h).toBeCloseTo(60 * Math.SQRT1_2);
    const e = bounds(ellipse(20, 10, 90));
    expect(e).toMatchObject({ x: expect.closeTo(40), y: expect.closeTo(30), w: expect.closeTo(20), h: expect.closeTo(40) });
  });

  it('the marquee must hold the whole turned shape', () => {
    const o = rect(90); // now x 20 to 40, y 10 to 50
    const hits = (y: number, h: number) =>
      marqueeHits([o], { x: 15, y, w: 30, h }, measure, symbolBox);
    expect(hits(5, 50)).toEqual([o.id]);
    expect(hits(15, 30)).toEqual([]); // would hold the unturned height
  });
});

describe('resizing turned drawings', () => {
  const opposite: Record<string, Handle> = { se: 'nw', e: 'w', n: 's' };
  it.each(['se', 'e', 'n'] as const)('by %s, along its own sides, with the other side in place', (h) => {
    for (const o of [rect(30), ellipse(20, 10, -50)]) {
      const f = frame(o);
      const at = (fr: typeof f, handle: Handle) => turnPoint(handlePoint(fr.box, handle), centreOf(fr.box), fr.angle);
      const p = at(f, h);
      const out = turnPoint({ x: h === 'n' ? 0 : 8, y: h === 'n' ? -6 : h === 'se' ? 6 : 0 }, { x: 0, y: 0 }, f.angle);
      const next = resizeInFrame(o, f, h, { x: p.x + out.x, y: p.y + out.y }, false, measure) as Drawing;
      const g = frame(next);
      expect(g.angle).toBe(f.angle);
      near(at(g, opposite[h] as Handle), at(f, opposite[h] as Handle));
      expect(g.box.w).toBeCloseTo(f.box.w + (h === 'n' ? 0 : 8), 1);
      expect(g.box.h).toBeCloseTo(f.box.h + (h === 'e' ? 0 : 6), 1);
      valid(next);
    }
  });

  it('a turned text grows from the opposite corner', () => {
    const o = text(90);
    const f = frame(o);
    const corner = frameCorners(f);
    const next = resizeInFrame(o, f, 'se', turnPoint({ x: f.box.x + 2 * f.box.w, y: f.box.y + 2 * f.box.h }, centreOf(f.box), 90), true, measure);
    expect(next).toMatchObject({ rotation: 90, font: { sizePt: 24 } });
    near(next as unknown as Point, corner[0]);
  });

  it('several with a turned one keep their proportions, and stay together', () => {
    expect(keepsProportions([rect(), rect()])).toBe(false);
    expect(keepsProportions([rect(), rect(10)])).toBe(true);
    expect(keepsProportions([rect(10)])).toBe(false);
    const o = rect(30);
    const from = { x: 0, y: 0, w: 100, h: 100 };
    const b = bounds(scaleObject(o, from, { x: 0, y: 0, w: 200, h: 200 }));
    const a = bounds(o);
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(b[k]).toBeCloseTo(2 * a[k], 1);
  });
});

describe('several together, and the rest', () => {
  it('turn around the middle of the box around them', () => {
    const a = make({ shape: 'rect', x: 0, y: 0, w: 10, h: 10, rotation: 0, stroke });
    const b = make({ shape: 'rect', x: 90, y: 0, w: 10, h: 10, rotation: 0, stroke });
    const [p, q] = turnTogether([a, b], 90, measure) as [Drawing, Drawing];
    expect(p).toMatchObject({ x: 45, y: -45, rotation: 90 });
    expect(q).toMatchObject({ x: 45, y: 45, rotation: 90 });
    expect(turnTogether([], 90, measure)).toEqual([]);
  });

  it('the letters of a turned text stay in place when it gets a background', () => {
    const o = text(90) as Extract<Drawing, { shape: 'text' }>;
    // The padding of 1 mm goes along the text's own axes.
    expect(withBox(o, { w: 'auto', fill: { color: '#FFFFFF' } }, measure)).toMatchObject({ x: 11, y: 9 });
  });

  it('the handle goes to another side when it would be off the page', () => {
    const page = { widthMm: 100, heightMm: 100 };
    const box = { x: 40, y: 40, w: 20, h: 20 };
    near(turnHandle({ box, angle: 0 }, 8, page).at, { x: 50, y: 32 });
    near(turnHandle({ box, angle: 90 }, 8, page).at, { x: 68, y: 50 });
    near(turnHandle({ box: { ...box, y: 0 }, angle: 0 }, 8, page).at, { x: 50, y: 28 });
    near(turnHandle({ box: { ...box, y: 0, h: 100 }, angle: 0 }, 8, page).at, { x: 68, y: 50 });
  });
});

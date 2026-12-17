import { describe, expect, it } from 'vitest';
import { plainSidc } from '../symbols/sidc';
import { addPlaces, canDeletePoint, canReverse, deletePoint, insertPoint, movePointTo, reversed } from './graphicEdit';
import { graphicObject } from './objectOps';
import { objectBounds, scaleObject, translateObject, type GraphicObject } from './selection';

const graphic = (entity: string, ...points: [number, number][]): GraphicObject =>
  graphicObject(
    { sidc: plainSidc('25', entity), modifiers: {} },
    points.map(([x, y]) => ({ x, y })),
    undefined,
    'g',
  );
const phaseLine = graphic('140300', [0, 0], [10, 0], [10, 10]);
const area = graphic('150200', [0, 0], [10, 0], [10, 10], [0, 10]);
const axis = graphic('151403', [30, 0], [15, 0], [0, 0], [25, 5]);
const circle = graphic('240804', [0, 0], [5, 0]);

describe('editing the points of a line or area', () => {
  it('adds a point in the middle of a part of the path', () => {
    expect(addPlaces(phaseLine)).toEqual([
      { index: 1, at: { x: 5, y: 0 } },
      { index: 2, at: { x: 10, y: 5 } },
    ]);
    expect(insertPoint(phaseLine, 1, { x: 5, y: 2 }).points).toHaveLength(4);
    expect(insertPoint(phaseLine, 1, { x: 5, y: 2 }).points[1]).toEqual({ x: 5, y: 2 });
  });

  it('adds a point on the curve of a smooth line, not beside it', () => {
    const [first, second] = addPlaces({ ...phaseLine, smooth: true });
    expect(first?.index).toBe(1);
    expect(first?.at.y).toBeLessThan(-0.5);
    expect(second?.at.x).toBeGreaterThan(10.5);
    expect(addPlaces({ ...area, smooth: true })).toHaveLength(4);
    expect(addPlaces({ ...axis, smooth: true }).map((a) => a.index)).toEqual([1, 2]);
  });

  it('closes an area and leaves out the width point of an arrow', () => {
    expect(addPlaces(area).at(-1)).toEqual({ index: 4, at: { x: 0, y: 5 } });
    expect(addPlaces(axis).map((a) => a.index)).toEqual([1, 2]);
    expect(canDeletePoint(axis, 1)).toBe(true);
    expect(canDeletePoint(axis, 3)).toBe(false);
  });

  it('never goes below the number of points the draw rule needs', () => {
    expect(canDeletePoint(phaseLine, 0)).toBe(true);
    expect(canDeletePoint(deletePoint(phaseLine, 0), 0)).toBe(false);
    expect(canDeletePoint(area, 0)).toBe(true);
    expect(canDeletePoint(deletePoint(area, 0), 0)).toBe(false);
  });

  it('adds and deletes nothing where the number of points is fixed', () => {
    expect(addPlaces(circle)).toEqual([]);
    expect(canDeletePoint(circle, 0)).toBe(false);
    expect(deletePoint(circle, 0)).toBe(circle);
  });

  it('moves one point and turns a line around', () => {
    expect(movePointTo(phaseLine, 2, { x: 1.234, y: 5 }).points[2]).toEqual({ x: 1.23, y: 5 });
    expect(canReverse(phaseLine)).toBe(true);
    expect(canReverse(axis)).toBe(false);
    expect(canReverse(circle)).toBe(false);
    expect(reversed(phaseLine).points[0]).toEqual({ x: 10, y: 10 });
  });

  it('moves and resizes a whole graphic by its points', () => {
    expect(translateObject(phaseLine, 1, 2).points[2]).toEqual({ x: 11, y: 12 });
    const from = { x: 0, y: 0, w: 10, h: 10 };
    expect(scaleObject(phaseLine, from, { ...from, w: 20 }).points[2]).toEqual({ x: 20, y: 10 });
    const box = objectBounds(
      phaseLine,
      () => 0,
      () => from,
    );
    expect(box).toEqual(from);
  });
});

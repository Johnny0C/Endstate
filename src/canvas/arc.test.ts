import { describe, expect, it } from 'vitest';
import { arcBox, arcDirection, arcOf, arcPath, arcPoint, bendHandle, bendThrough, type Arc } from './arc';

const a = { x: 0, y: 0 };
const b = { x: 10, y: 0 };
const close = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x, 3);
  expect(p.y).toBeCloseTo(y, 3);
};

describe('a bent line', () => {
  it('is straight without a bend', () => {
    expect(arcOf(a, b, 0)).toBeUndefined();
    expect(arcOf(a, a, 90)).toBeUndefined();
    close(bendHandle(a, b, undefined), 5, 0);
  });

  it('turns through the bend angle, bulging left of the way it runs', () => {
    const half = arcOf(a, b, 180) as Arc;
    expect(half.r).toBeCloseTo(5);
    close(arcPoint(half, 0), 0, 0);
    close(arcPoint(half, 0.5), 5, -5);
    close(arcPoint(half, 1), 10, 0);
    close(arcDirection(half, 0), 0, -1);
    close(arcDirection(half, 1), 0, 1);
    close(bendHandle(a, b, -180), 5, 5);
  });

  it('has a quarter circle at 90 degrees', () => {
    const quarter = arcOf(a, b, 90) as Arc;
    close(quarter.centre, 5, 5);
    close(arcDirection(quarter, 0), Math.SQRT1_2, -Math.SQRT1_2);
  });

  it('has a box around all of the arc', () => {
    const box = arcBox(arcOf(a, b, 180) as Arc);
    close(box, 0, -5);
    expect(box.w).toBeCloseTo(10);
    expect(box.h).toBeCloseTo(5);
    const most = arcBox(arcOf(a, b, 270) as Arc);
    expect(most.w).toBeGreaterThan(10);
  });

  it('makes a path with the large-arc and direction flags', () => {
    expect(arcPath(arcOf(a, b, 180) as Arc)).toBe('M0,0A5,5 0 0 1 10,0');
    expect(arcPath(arcOf(a, b, -270) as Arc)).toContain(' 0 1 0 ');
  });

  it('follows the handle, and snaps to straight', () => {
    expect(bendThrough(a, b, { x: 5, y: -5 }, 0.5)).toBe(180);
    expect(bendThrough(a, b, { x: 5, y: 5 }, 0.5)).toBe(-180);
    expect(bendThrough(a, b, { x: 5, y: 0.3 }, 0.5)).toBe(0);
    expect(bendThrough(a, b, { x: 5, y: -500 }, 0.5)).toBe(270);
  });
});

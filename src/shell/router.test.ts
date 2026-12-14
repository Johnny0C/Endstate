import { describe, expect, it } from 'vitest';
import { hrefFor, parseHash } from './router';

describe('parseHash', () => {
  it.each(['', '#', '#/', '#//'])('treats %j as home', (h) => {
    expect(parseHash(h)).toEqual({ name: 'home' });
  });
  it('parses a project route', () => {
    expect(parseHash('#/project/abc-1')).toEqual({ name: 'project', projectId: 'abc-1' });
  });
  it('parses a sketch route, with or without a trailing slash', () => {
    const want = { name: 'sketch', projectId: 'p1', sketchId: 's_2' };
    expect(parseHash('#/project/p1/sketch/s_2')).toEqual(want);
    expect(parseHash('#/project/p1/sketch/s_2/')).toEqual(want);
  });
  it.each(['#/project', '#/project/a/b', '#/nope', '#/project/a%20b', '#/project/../x'])(
    'refuses %j',
    (h) => {
      expect(parseHash(h).name).toBe('notFound');
    },
  );
  it('round-trips hrefFor', () => {
    for (const r of [
      { name: 'home' },
      { name: 'project', projectId: 'p' },
      { name: 'sketch', projectId: 'p', sketchId: 's' },
    ] as const) {
      expect(parseHash(hrefFor(r))).toEqual(r);
    }
  });
});

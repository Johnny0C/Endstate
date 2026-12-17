// Typed times (phase 6, choice 2) and the changes to phases (stage 6.1).
import { describe, expect, it } from 'vitest';
import { momentsAt, parseDate, parseTime, repeatedHour } from '../model/time';
import { ProjectSchema, type Project } from '../model/schema';
import { createProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import {
  addPhase,
  copyPhaseName,
  deletePhase,
  duplicatePhase,
  linkSketch,
  movePhase,
  nextPhaseName,
  patchPhase,
  phaseLinks,
} from './ops';
import { formatPeriod, readEdge, readPeriod } from './period';

const NEW = '0193c5a0-0000-7000-8000-000000000001';
const names = (p: Project) => p.phases.map((x) => x.name);
const valid = (p: Project) => ProjectSchema.safeParse(p).success;

describe('typed dates and times', () => {
  it('reads a date, day first', () => {
    for (const s of ['17-12-2026', '17/12/2026', '17.12.2026', ' 17 12 2026 ', '17122026', '17-12-26']) {
      expect(parseDate(s), s).toBe('2026-12-17');
    }
    expect(parseDate('1-2-2028')).toBe('2028-02-01');
    expect(parseDate('29-02-2028')).toBe('2028-02-29');
  });

  it('refuses what is not a date on the calendar', () => {
    for (const s of ['', '29-02-2026', '31-04-2026', '12-17-2026', '2026-12-17', '17-12', '00-01-2026', '17-12-0026', 'x']) {
      expect(parseDate(s), s).toBeUndefined();
    }
  });

  it('reads a time, 1700 directly', () => {
    expect(parseTime('1700')).toBe('17:00');
    expect(parseTime('0000')).toBe('00:00');
    expect(parseTime('2359')).toBe('23:59');
    expect(parseTime('930')).toBe('09:30');
    expect(parseTime('17:00')).toBe('17:00');
    for (const s of ['', '2400', '1760', '17', '17000', 'noon']) expect(parseTime(s), s).toBeUndefined();
  });

  it('uses Dutch winter and summer time', () => {
    expect(momentsAt('2026-12-17', '17:00')).toEqual(['2026-12-17T17:00:00+01:00']);
    expect(momentsAt('2026-07-01', '17:00')).toEqual(['2026-07-01T17:00:00+02:00']);
  });

  it('knows the hour skipped in spring and the hour repeated in autumn', () => {
    expect(momentsAt('2026-03-29', '01:59')).toHaveLength(1);
    expect(momentsAt('2026-03-29', '02:30')).toEqual([]);
    expect(momentsAt('2026-03-29', '03:00')).toEqual(['2026-03-29T03:00:00+02:00']);
    expect(momentsAt('2026-10-25', '02:30')).toEqual([
      '2026-10-25T02:30:00+02:00',
      '2026-10-25T02:30:00+01:00',
    ]);
    expect(repeatedHour('2026-10-25T02:30:00+02:00')).toBe('first');
    expect(repeatedHour('2026-10-25T02:30:00+01:00')).toBe('second');
    expect(repeatedHour('2026-10-25T03:00:00+01:00')).toBeUndefined();
  });
});

describe('a period', () => {
  it('without a time a start is 0000 and an end 2359', () => {
    expect(readPeriod({}, { start: { date: '17-12-2026' }, end: { date: '17-12-2026' } })).toEqual({
      next: { start: '2026-12-17T00:00:00+01:00', end: '2026-12-17T23:59:00+01:00' },
      errors: {},
      order: false,
    });
  });

  it('says what is wrong and keeps the stored value', () => {
    const start = '2026-12-17T17:00:00+01:00';
    expect(readEdge('start', start, { date: 'x' })).toEqual({ error: 'date' });
    expect(readEdge('start', start, { time: '2500' })).toEqual({ error: 'time' });
    expect(readEdge('start', undefined, { time: '1700' })).toEqual({ error: 'noDate' });
    expect(readEdge('end', undefined, { date: '29-03-2026', time: '0230' })).toEqual({ error: 'skipped' });
    const r = readPeriod({ start }, { start: { date: 'x' }, end: { date: '18-12-2026' } });
    expect(r.next).toEqual({ start, end: '2026-12-18T23:59:00+01:00' });
    expect(r.errors).toEqual({ start: 'date' });
  });

  it('an emptied date removes the time, and an untouched second 0230 stays the second', () => {
    expect(readEdge('start', '2026-12-17T17:00:00+01:00', { date: '' })).toEqual({ iso: undefined });
    const second = '2026-10-25T02:30:00+01:00';
    expect(readEdge('start', second, { time: '0230' })).toEqual({ iso: second });
  });

  it('an end before the start is refused; moving both works', () => {
    const stored = { start: '2026-12-17T06:00:00+01:00', end: '2026-12-17T17:00:00+01:00' };
    const start = { date: '18-12-2026' };
    expect(readPeriod(stored, { start }).order).toBe(true);
    const both = readPeriod(stored, { start, end: { date: '18-12-2026' } });
    expect(both.order).toBe(false);
    expect(both.next).toEqual({ start: '2026-12-18T06:00:00+01:00', end: '2026-12-18T17:00:00+01:00' });
  });

  it('is shown without a colon, and with one date when it is one day', () => {
    const start = '2026-12-17T06:00:00+01:00';
    expect(formatPeriod({})).toBe('No time yet');
    expect(formatPeriod({ start })).toBe('From 17-12-2026 0600');
    expect(formatPeriod({ end: start })).toBe('Until 17-12-2026 0600');
    expect(formatPeriod({ start, end: '2026-12-17T17:00:00+01:00' })).toBe('17-12-2026 0600 – 1700');
    expect(formatPeriod({ start, end: '2026-12-18T17:00:00+01:00' })).toBe(
      '17-12-2026 0600 – 18-12-2026 1700',
    );
  });
});

describe('changes to phases', () => {
  it('adds, names and describes; an emptied field is removed', () => {
    const store = createProjectStore(richProject());
    expect(nextPhaseName([{ name: 'Phase 1' }, { name: 'Phase 3' }])).toBe('Phase 2');
    store.commit(addPhase(NEW, 'Phase 1'));
    store.commit(patchPhase(NEW, { name: 'Aanval', description: 'Snel', color: '#D00000' }));
    expect(store.getState().phases[2]).toEqual({ id: NEW, name: 'Aanval', description: 'Snel', color: '#D00000' });
    store.commit(patchPhase(NEW, { description: '', color: undefined }));
    expect(store.getState().phases[2]).toStrictEqual({ id: NEW, name: 'Aanval' });
    expect(store.commit(patchPhase(NEW, { description: '' }))).toBe(false);
    expect(valid(store.getState())).toBe(true);
  });

  it('never stores an end before the start', () => {
    const store = createProjectStore(richProject());
    const id = store.getState().phases[0]!.id;
    expect(store.commit(patchPhase(id, { end: '2026-12-14T00:00:00+01:00' }))).toBe(false);
  });

  it('moves a phase; a move to the same place is no undo step', () => {
    const store = createProjectStore(richProject());
    store.commit(addPhase(NEW, 'Fase 3'));
    const [a, b] = store.getState().phases.map((p) => p.id);
    store.commit(movePhase(NEW, a));
    expect(names(store.getState())).toEqual(['Fase 3', 'Fase 1', 'Fase 2']);
    store.commit(movePhase(NEW, b));
    expect(names(store.getState())).toEqual(['Fase 1', 'Fase 3', 'Fase 2']);
    store.commit(movePhase(NEW, undefined));
    expect(names(store.getState())).toEqual(['Fase 1', 'Fase 2', 'Fase 3']);
    expect(store.commit(movePhase(NEW, undefined))).toBe(false);
    expect(store.commit(movePhase(a!, b))).toBe(false);
    expect(store.commit(movePhase(a!, a))).toBe(false);
  });

  it('duplicates the phase only, right after it', () => {
    const store = createProjectStore(richProject());
    const before = store.getState();
    const original = before.phases[0]!;
    store.commit(duplicatePhase(original.id, NEW, copyPhaseName(before.phases, original.name)));
    const after = store.getState();
    expect(names(after)).toEqual(['Fase 1', 'Fase 1 copy', 'Fase 2']);
    expect(after.phases[1]).toEqual({ ...original, id: NEW, name: 'Fase 1 copy' });
    expect(copyPhaseName(after.phases, 'Fase 1')).toBe('Fase 1 copy 2');
    expect(phaseLinks(after, NEW)).toEqual({ sketches: 0, tasks: 0, entries: 0 });
    expect(after.sketches).toBe(before.sketches);
    expect(valid(after)).toBe(true);
  });

  it('deleting keeps what was linked, and undo brings the links back', () => {
    const store = createProjectStore(richProject());
    const before = store.getState();
    const id = before.phases[0]!.id;
    expect(phaseLinks(before, id)).toEqual({ sketches: 1, tasks: 1, entries: 1 });
    store.commit(deletePhase(id));
    const after = store.getState();
    expect(names(after)).toEqual(['Fase 2']);
    expect(phaseLinks(after, id)).toEqual({ sketches: 0, tasks: 0, entries: 0 });
    expect(after.sketches).toHaveLength(before.sketches.length);
    expect(after.sketches[0]!.phaseIds).toEqual([before.phases[1]!.id]);
    expect(after.tasks).toHaveLength(1);
    expect(after.timeline.entries).toHaveLength(2);
    expect(valid(after)).toBe(true);
    store.undo();
    expect(store.getState().phases).toEqual(before.phases);
    expect(phaseLinks(store.getState(), id)).toEqual({ sketches: 1, tasks: 1, entries: 1 });
  });

  it('links a sketch to several phases, once each', () => {
    const store = createProjectStore(richProject());
    const { phases, sketches } = store.getState();
    const page = sketches[1]!.id;
    for (const p of phases) store.commit(linkSketch(page, p.id, true));
    expect(store.commit(linkSketch(page, phases[0]!.id, true))).toBe(false);
    expect(store.commit(linkSketch(page, NEW, true))).toBe(false);
    expect(store.getState().sketches[1]!.phaseIds).toEqual(phases.map((p) => p.id));
    store.commit(linkSketch(page, phases[0]!.id, false));
    expect(store.getState().sketches[1]!.phaseIds).toEqual([phases[1]!.id]);
    expect(valid(store.getState())).toBe(true);
  });
});

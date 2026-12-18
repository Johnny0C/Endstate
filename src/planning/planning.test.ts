// Typed times (phase 6, choice 2), only a start (decision 60), and the changes to phases (stage 6.1).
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
import { formatPeriod, formatStart, phasePeriod, readStart, sheetStart, startsOutside } from './period';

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

describe('a start', () => {
  const none = {};
  const full = (start: string) => ({ value: { start, startTime: undefined } });
  const timeOnly = (startTime: string) => ({ value: { start: undefined, startTime } });

  it('without a time a start is 0000', () => {
    expect(readStart(none, { date: '17-12-2026' })).toEqual(full('2026-12-17T00:00:00+01:00'));
    expect(readStart(none, { date: '17-12-2026', time: '1700' })).toEqual(full('2026-12-17T17:00:00+01:00'));
  });

  it('can be a time without a date (decision 61)', () => {
    expect(readStart(none, { time: '1700' })).toEqual(timeOnly('17:00'));
    expect(readStart(none, { time: '6:30' })).toEqual(timeOnly('06:30'));
    // Adding a date to a time only makes it a full start; emptying the date keeps the time only.
    expect(readStart({ startTime: '17:00' }, { date: '17-12-2026' })).toEqual(full('2026-12-17T17:00:00+01:00'));
    expect(readStart({ start: '2026-12-17T17:00:00+01:00' }, { date: '' })).toEqual(timeOnly('17:00'));
    expect(readStart({ startTime: '17:00' }, { time: '' })).toEqual({ value: { start: undefined, startTime: undefined } });
    expect(readStart({ startTime: '17:00' }, undefined)).toEqual(timeOnly('17:00'));
  });

  it('says what is wrong', () => {
    const start = { start: '2026-12-17T17:00:00+01:00' };
    expect(readStart(start, { date: 'x' })).toEqual({ error: 'date' });
    expect(readStart(start, { time: '2500' })).toEqual({ error: 'time' });
    expect(readStart(none, { time: '2500' })).toEqual({ error: 'time' });
    expect(readStart(none, { date: '29-03-2026', time: '0230' })).toEqual({ error: 'skipped' });
  });

  it('both fields emptied remove the start, and an untouched second 0230 stays the second', () => {
    expect(readStart({ start: '2026-12-17T17:00:00+01:00' }, { date: '', time: '' })).toEqual({
      value: { start: undefined, startTime: undefined },
    });
    const second = '2026-10-25T02:30:00+01:00';
    expect(readStart({ start: second }, { time: '0230' })).toEqual(full(second));
    expect(readStart({ start: second }, undefined)).toEqual(full(second));
  });

  it('is shown without a colon; on the sheet without words', () => {
    const start = '2026-12-17T06:00:00+01:00';
    expect(formatStart({})).toBe('No time yet');
    expect(formatStart({ start })).toBe('17-12-2026 0600');
    expect(formatStart({ startTime: '06:00' })).toBe('0600');
    expect(sheetStart({ start })).toBe('17-12-2026\u00a00600');
    expect(sheetStart({ startTime: '06:00' })).toBe('0600');
    expect(sheetStart({})).toBe('');
  });
});

describe('a start of only a time', () => {
  it('is stored, replaces a full start, and is refused together with one', () => {
    const store = createProjectStore(richProject());
    const id = store.getState().phases[0]!.id;
    store.commit(patchPhase(id, { start: undefined, startTime: '06:00' }));
    const phase = store.getState().phases[0]!;
    expect(phase.startTime).toBe('06:00');
    expect(phase).not.toHaveProperty('start');
    expect(valid(store.getState())).toBe(true);
    expect(phasePeriod(store.getState().phases, id)).toBeUndefined();
    const both = structuredClone(store.getState());
    both.phases[0]!.start = '2026-12-17T06:00:00+01:00';
    expect(valid(both)).toBe(false);
    expect(ProjectSchema.safeParse({ ...both, phases: [{ id, name: 'x', startTime: '2400' }] }).success).toBe(false);
  });
});

describe('when a phase lasts', () => {
  const at = (h: number, day = 17) => `2026-12-${day}T${String(h).padStart(2, '0')}:00:00+01:00`;
  const phases = [
    { id: 'a', start: at(6) },
    { id: 'b' },
    { id: 'c', start: at(12) },
    { id: 'd', start: at(9) },
  ];

  it('until the next phase in the list with a start, when that is later', () => {
    expect(phasePeriod(phases, 'a')).toEqual({ start: at(6), end: at(12) });
    expect(phasePeriod(phases, 'b')).toBeUndefined();
    expect(phasePeriod(phases, 'c')).toEqual({ start: at(12) });
    expect(phasePeriod(phases, 'd')).toEqual({ start: at(9) });
    expect(phasePeriod(phases, 'x')).toBeUndefined();
  });

  it('a task starts outside before the start or at the next phase', () => {
    const period = { start: at(6), end: at(12) };
    expect(startsOutside(at(6), period)).toBe(false);
    expect(startsOutside(at(11), period)).toBe(false);
    expect(startsOutside(at(12), period)).toBe(true);
    expect(startsOutside(at(5), period)).toBe(true);
    expect(startsOutside(undefined, period)).toBe(false);
    expect(startsOutside(at(9, 20), { start: at(6) })).toBe(false);
  });

  it('is shown with one date when it is one day', () => {
    const start = at(6);
    expect(formatPeriod({ start })).toBe('From 17-12-2026 0600');
    expect(formatPeriod({ start, end: at(17) })).toBe('17-12-2026 0600 – 1700');
    expect(formatPeriod({ start, end: at(17, 18) })).toBe('17-12-2026 0600 – 18-12-2026 1700');
  });
});

describe('changes to phases', () => {
  it('adds, names and describes; an emptied field is removed', () => {
    const store = createProjectStore(richProject());
    expect(nextPhaseName([{ name: 'Phase 1' }, { name: 'Phase 3' }])).toBe('Phase 2');
    store.commit(addPhase(NEW, 'Phase 1'));
    store.commit(patchPhase(NEW, { name: 'Aanval', description: 'Snel' }));
    // The two phases before it had no line stored: 1/3 and 2/3; the new one goes halfway to the edge.
    const lineAt = 2 / 3 + 1 / 6;
    expect(store.getState().phases[2]).toEqual({ id: NEW, name: 'Aanval', description: 'Snel', lineAt });
    store.commit(patchPhase(NEW, { description: '' }));
    expect(store.getState().phases[2]).toStrictEqual({ id: NEW, name: 'Aanval', lineAt });
    expect(store.commit(patchPhase(NEW, { description: '' }))).toBe(false);
    expect(valid(store.getState())).toBe(true);
  });

  it('keeps an old end and colour, unless a new start comes after that end', () => {
    const store = createProjectStore(richProject());
    const before = store.getState().phases[0]!;
    store.commit(patchPhase(before.id, { start: '2026-12-15T08:00:00+01:00' }));
    expect(store.getState().phases[0]!.end).toBe(before.end);
    store.commit(patchPhase(before.id, { start: '2026-12-16T08:00:00+01:00' }));
    expect(store.getState().phases[0]).not.toHaveProperty('end');
    expect(valid(store.getState())).toBe(true);
    const b = store.getState().phases[1]!;
    store.commit(patchPhase(b.id, { start: '2026-12-16T12:00:00+01:00' }));
    expect(store.getState().phases[1]!.color).toBe(b.color);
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
    // Its line goes halfway between the original's (1/3) and the next one (2/3).
    expect(after.phases[1]).toEqual({ ...original, id: NEW, name: 'Fase 1 copy', lineAt: 0.5 });
    expect(after.phases.map((p) => p.lineAt)).toEqual([1 / 3, 0.5, 2 / 3]);
    expect(copyPhaseName(after.phases, 'Fase 1')).toBe('Fase 1 copy 2');
    expect(phaseLinks(after, NEW)).toEqual({ sketches: 0, tasks: 0 });
    expect(after.sketches).toBe(before.sketches);
    expect(valid(after)).toBe(true);
  });

  it('deleting keeps what was linked, and undo brings the links back', () => {
    const store = createProjectStore(richProject());
    const before = store.getState();
    const id = before.phases[0]!.id;
    expect(phaseLinks(before, id)).toEqual({ sketches: 1, tasks: 1 });
    store.commit(deletePhase(id));
    const after = store.getState();
    expect(names(after)).toEqual(['Fase 2']);
    expect(phaseLinks(after, id)).toEqual({ sketches: 0, tasks: 0 });
    expect(after.sketches).toHaveLength(before.sketches.length);
    expect(after.sketches[0]!.phaseIds).toEqual([before.phases[1]!.id]);
    expect(after.tasks).toHaveLength(1);
    expect(after.timeline.entries).toHaveLength(2);
    expect(valid(after)).toBe(true);
    store.undo();
    expect(store.getState().phases).toEqual(before.phases);
    expect(phaseLinks(store.getState(), id)).toEqual({ sketches: 1, tasks: 1 });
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

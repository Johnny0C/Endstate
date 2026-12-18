// The timeline editor's logic (stage 6.3): items, rows, axis steps in Dutch time, the view; and the
// changes to milestones and events.
import { describe, expect, it } from 'vitest';
import { ProjectSchema, type Project } from '../model/schema';
import { createProjectStore } from '../project/store';
import { richProject } from '../test/fixtures';
import { addEntry, deleteEntry, deletePhase, nextEntryLabel, patchEntry } from './ops';
import {
  axisDays,
  axisTicks,
  DAY,
  extentOf,
  fitView,
  HOUR,
  MINUTE,
  newEntryTime,
  packRows,
  panBy,
  pickStep,
  STEPS,
  stepMs,
  timelineItems,
  ZOOM_LIMITS,
  zoomAt,
} from './timeline';

const NEW = '0193c5a0-0000-7000-8000-000000000001';
const at = (iso: string) => Date.parse(iso);
const labels = (ticks: { label: string }[]) => ticks.map((x) => x.label);
const valid = (p: Project) => ProjectSchema.safeParse(p).success;

describe('axis steps', () => {
  it('goes from minutes to months as the view zooms out, labels never closer than they need', () => {
    expect(pickStep(ZOOM_LIMITS.min)).toEqual({ unit: 'minute', n: 1 });
    expect(pickStep(HOUR / 50)).toEqual({ unit: 'hour', n: 1 });
    expect(pickStep((6 * HOUR) / 50)).toEqual({ unit: 'hour', n: 6 });
    expect(pickStep(DAY / 100)).toEqual({ unit: 'hour', n: 12 });
    expect(pickStep(DAY / 85)).toEqual({ unit: 'day', n: 1 });
    expect(pickStep((30 * DAY) / 100)).toEqual({ unit: 'month', n: 1 });
    expect(pickStep(ZOOM_LIMITS.max)).toEqual({ unit: 'month', n: 6 });
    expect(pickStep(1e9)).toEqual({ unit: 'month', n: 12 });
    for (const msPerPx of [1_200, 3_000, 40_000, 400_000, 4e6, 4e7]) {
      const s = pickStep(msPerPx);
      const i = STEPS.indexOf(s);
      expect(stepMs(s) / msPerPx).toBeGreaterThanOrEqual(44);
      // The step before it would have been too tight.
      if (i > 0) expect(stepMs(STEPS[i - 1]!) / msPerPx).toBeLessThan(s.unit === 'day' || s.unit === 'month' ? 84 : 44);
    }
  });

  it('puts minute ticks at round minutes, in Dutch time', () => {
    const ticks = axisTicks(at('2026-12-17T16:52:00+01:00'), at('2026-12-17T17:31:00+01:00'), { unit: 'minute', n: 15 });
    expect(labels(ticks)).toEqual(['1700', '1715', '1730']);
  });

  it('puts hour ticks at 0000, 0600, … also on the days the clocks change', () => {
    const step = { unit: 'hour', n: 6 } as const;
    // Autumn 2026: 25 October, 0300 summer time becomes 0200 winter time.
    const autumn = axisTicks(at('2026-10-25T00:00:00+02:00'), at('2026-10-26T00:00:00+01:00'), step);
    expect(labels(autumn)).toEqual(['0000', '0600', '1200', '1800', '0000']);
    expect(autumn[1]!.t).toBe(at('2026-10-25T06:00:00+01:00'));
    // Spring 2027: 28 March, 0200 winter time becomes 0300 summer time.
    const spring = axisTicks(at('2027-03-28T00:00:00+01:00'), at('2027-03-29T00:00:00+02:00'), step);
    expect(labels(spring)).toEqual(['0000', '0600', '1200', '1800', '0000']);
    expect(spring[1]!.t).toBe(at('2027-03-28T06:00:00+02:00'));
  });

  it('starts days at 0000 Dutch time, weeks on Monday and months on the first', () => {
    const days = axisTicks(at('2026-12-16T12:00:00+01:00'), at('2026-12-19T12:00:00+01:00'), { unit: 'day', n: 1 });
    expect(labels(days)).toEqual(['17-12-2026', '18-12-2026', '19-12-2026']);
    expect(days[0]!.t).toBe(at('2026-12-17T00:00:00+01:00'));
    const weeks = axisTicks(at('2026-12-01T00:00:00+01:00'), at('2026-12-31T00:00:00+01:00'), { unit: 'day', n: 7 });
    expect(labels(weeks)).toEqual(['07-12-2026', '14-12-2026', '21-12-2026', '28-12-2026']);
    for (const w of weeks) expect(new Date(w.t + HOUR).getUTCDay()).toBe(1);
    const summer = axisTicks(at('2027-03-15T00:00:00+01:00'), at('2027-05-15T00:00:00+02:00'), { unit: 'month', n: 1 });
    expect(labels(summer)).toEqual(['01-04-2027', '01-05-2027']);
    expect(summer[0]!.t).toBe(at('2027-04-01T00:00:00+02:00'));
    const quarters = axisTicks(at('2026-11-01T00:00:00+01:00'), at('2027-12-31T00:00:00+01:00'), { unit: 'month', n: 3 });
    expect(labels(quarters)).toEqual(['01-01-2027', '01-04-2027', '01-07-2027', '01-10-2027']);
  });

  it('gives each day in view once, for the row of dates', () => {
    const days = axisDays(at('2026-12-16T20:00:00+01:00'), at('2026-12-18T02:00:00+01:00'));
    expect(labels(days)).toEqual(['16-12-2026', '17-12-2026', '18-12-2026']);
    expect(days[1]!.t).toBe(at('2026-12-17T00:00:00+01:00'));
    expect(axisDays(10, 10)).toEqual([]);
  });
});

describe('rows', () => {
  it('gives overlapping items a row of their own, and reuses a row that is free again', () => {
    const { row, rows } = packRows([
      { key: 'a', x0: 0, x1: 100 },
      { key: 'b', x0: 50, x1: 150 },
      { key: 'c', x0: 104, x1: 200 },
      { key: 'd', x0: 155, x1: 170 },
    ]);
    expect(rows).toBe(2);
    expect([row.get('a'), row.get('b'), row.get('c'), row.get('d')]).toEqual([0, 1, 0, 1]);
  });

  it('keeps a gap and does not depend on the order it is given', () => {
    const spans = [
      { key: 'x', x0: 0, x1: 10 },
      { key: 'y', x0: 12, x1: 20 },
      { key: 'z', x0: 5, x1: 8 },
    ];
    const one = packRows(spans);
    const two = packRows([...spans].reverse());
    expect([...one.row]).toEqual([...two.row]);
    expect(one.row.get('y')).toBe(1); // 2 px is closer than the 4 px gap
    expect(packRows([]).rows).toBe(0);
  });
});

describe('what is on the timeline', () => {
  it('shows phases, entries, tasks and sketches from their own data, and lists what has no time', () => {
    const p = richProject();
    const { items, untimed } = timelineItems(p);
    const fase1 = p.phases[0]!;
    expect(items.map((x) => `${x.kind}:${x.name}`)).toEqual([
      'phase:Fase 1',
      'milestone:Brug bereikt',
      'event:Vuursteun',
      'task:Verken route',
      'sketch:Initial situation',
    ]);
    expect(items[0]).toMatchObject({ start: at(fase1.start!), end: at(fase1.end!), group: 'phases' });
    expect(items[3]).toMatchObject({ start: at('2026-12-15T07:00:00+01:00'), end: undefined });
    // The sketch is there through Fase 1; Fase 2 has no time.
    expect(items[4]).toMatchObject({ start: at(fase1.start!), end: at(fase1.end!), group: 'sketches' });
    expect(untimed.map((x) => `${x.kind}:${x.name}`)).toEqual(
      expect.arrayContaining(['phase:Fase 2']),
    );
    expect(untimed.filter((x) => x.kind === 'sketch')).toHaveLength(p.sketches.length - 1);
    expect(extentOf(items)).toEqual({ start: at(fase1.start!), end: at(fase1.end!) });
    expect(extentOf([])).toBeUndefined();
  });

  it('joins the phases of a sketch that overlap, and keeps the others apart', () => {
    const p = richProject();
    const sketch = p.sketches.find((s) => s.name === 'Initial situation')!;
    const day = (d: number, h: number) => `2026-12-${d}T${String(h).padStart(2, '0')}:00:00+01:00`;
    p.phases = [
      { id: 'a', name: 'A', start: day(15, 6), end: day(15, 12) },
      { id: 'b', name: 'B', start: day(15, 10), end: day(15, 18) },
      { id: 'c', name: 'C', start: day(17, 6), end: day(17, 8) },
      { id: 'd', name: 'D', start: day(18, 6) },
    ];
    sketch.phaseIds = ['c', 'a', 'd', 'b'];
    const parts = timelineItems(p).items.filter((x) => x.kind === 'sketch');
    expect(parts.map((x) => [x.start, x.end])).toEqual([
      [at(day(15, 6)), at(day(15, 18))],
      [at(day(17, 6)), at(day(17, 8))],
      [at(day(18, 6)), undefined],
    ]);
    expect(new Set(parts.map((x) => x.key)).size).toBe(3);
  });
});

describe('the view', () => {
  it('zooms at the pointer: the moment under it stays there, within the limits', () => {
    const v = { start: at('2026-12-17T00:00:00+01:00'), msPerPx: 60_000 };
    const z = zoomAt(v, 2, 300);
    expect(z.msPerPx).toBe(30_000);
    expect(z.start + 300 * z.msPerPx).toBe(v.start + 300 * v.msPerPx);
    expect(zoomAt(v, 1e9, 0).msPerPx).toBe(ZOOM_LIMITS.min);
    expect(zoomAt(v, 1e-9, 0).msPerPx).toBe(ZOOM_LIMITS.max);
    expect(panBy(v, 100).start).toBe(v.start + 100 * 60_000);
  });

  it('"Show all" fits everything with room at the sides; a moment or nothing gets a day', () => {
    const start = at('2026-12-15T06:00:00+01:00');
    const end = at('2026-12-15T17:00:00+01:00');
    const v = fitView({ start, end }, 1000, 0);
    expect(v.start).toBeLessThan(start);
    expect(v.start + 1000 * v.msPerPx).toBeGreaterThan(end);
    expect(v.msPerPx).toBeCloseTo((11 * HOUR * 1.1) / 1000);
    expect(fitView({ start, end: start }, 1000, 0).msPerPx).toBe(DAY / 1000);
    const now = at('2026-12-18T09:00:00+01:00');
    const empty = fitView(undefined, 1000, now);
    expect(empty.start + 500 * empty.msPerPx).toBe(now);
  });

  it('puts a new entry at a round time near the middle of the view', () => {
    const middle = at('2026-12-17T10:07:00+01:00');
    const msPerPx = HOUR / 50; // hour steps
    const iso = newEntryTime({ start: middle - 400 * msPerPx, msPerPx }, 800);
    expect(iso).toBe('2026-12-17T10:00:00+01:00');
    const fine = newEntryTime({ start: middle + 20 * MINUTE - 400 * 3_000, msPerPx: 3_000 }, 800);
    // 3 s per px gives steps of 5 minutes.
    expect(fine).toBe('2026-12-17T10:25:00+01:00');
  });
});

describe('changes to milestones and events', () => {
  const time = '2026-12-16T09:00:00+01:00';

  it('adds with the next free name, changes and deletes, as one undo step each', () => {
    const store = createProjectStore(richProject());
    const entries = () => store.getState().timeline.entries;
    expect(nextEntryLabel(entries(), 'milestone')).toBe('Milestone 1');
    expect(nextEntryLabel([{ label: 'Event 1' }], 'event')).toBe('Event 2');
    store.commit(addEntry(NEW, 'milestone', 'Milestone 1', time));
    expect(entries()[2]).toStrictEqual({ id: NEW, kind: 'milestone', time, label: 'Milestone 1' });
    store.commit(patchEntry(NEW, { label: 'H-uur', phaseId: store.getState().phases[0]!.id }));
    expect(entries()[2]).toMatchObject({ label: 'H-uur' });
    expect(valid(store.getState())).toBe(true);
    store.undo();
    expect(entries()[2]!.label).toBe('Milestone 1');
    store.commit(deleteEntry(NEW));
    expect(entries()).toHaveLength(2);
    store.undo();
    expect(entries()).toHaveLength(3);
  });

  it('gives an event an end and a milestone never; changing an event to a milestone drops it', () => {
    const store = createProjectStore(richProject());
    const entry = () => store.getState().timeline.entries.find((x) => x.id === NEW)!;
    store.commit(addEntry(NEW, 'event', 'Event 1', time));
    store.commit(patchEntry(NEW, { end: '2026-12-16T11:00:00+01:00' }));
    expect(entry().end).toBe('2026-12-16T11:00:00+01:00');
    store.commit(patchEntry(NEW, { kind: 'milestone' }));
    expect(entry()).toStrictEqual({ id: NEW, kind: 'milestone', time, label: 'Event 1' });
    expect(store.commit(patchEntry(NEW, { end: '2026-12-16T11:00:00+01:00' }))).toBe(false);
    expect(valid(store.getState())).toBe(true);
  });

  it('refuses no time, an end before the time, and a link to what does not exist', () => {
    const store = createProjectStore(richProject());
    store.commit(addEntry(NEW, 'event', 'Event 1', time));
    expect(store.commit(patchEntry(NEW, { time: undefined }))).toBe(false);
    expect(store.commit(patchEntry(NEW, { end: '2026-12-16T08:00:00+01:00' }))).toBe(false);
    expect(store.commit(patchEntry(NEW, { phaseId: NEW }))).toBe(false);
    expect(store.commit(patchEntry(NEW, { sketchId: NEW }))).toBe(false);
    // Moving the whole event at once is allowed.
    expect(
      store.commit(patchEntry(NEW, { time: '2026-12-17T08:00:00+01:00', end: '2026-12-17T09:00:00+01:00' })),
    ).toBe(true);
  });

  it('keeps an entry when its phase is deleted, and only removes the link', () => {
    const store = createProjectStore(richProject());
    const phase = store.getState().phases[0]!.id;
    store.commit(deletePhase(phase));
    expect(store.getState().timeline.entries[0]).not.toHaveProperty('phaseId');
    expect(valid(store.getState())).toBe(true);
  });
});

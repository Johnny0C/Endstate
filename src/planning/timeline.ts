// The timeline editor's logic (phase 6, stage 6.3; choices 3, 4 and 6): what is on the timeline and
// what has no time yet, rows for items that overlap, the steps of the time axis from minutes to
// months (in Dutch time, decision 57), and zooming and panning. Pure: the panel is TimelinePanel.tsx.
// Nothing here is stored: the timeline shows the phases, tasks and entries themselves (choice 1).
import { isoInAmsterdam } from '../model/time';
import type { Project } from '../model/schema';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

// ---- What is on the timeline ----

export type ItemKind = 'phase' | 'milestone' | 'event' | 'task' | 'sketch';
export type Group = 'phases' | 'entries' | 'tasks' | 'sketches';
export const GROUPS: readonly Group[] = ['phases', 'entries', 'tasks', 'sketches'];

export interface TimeItem {
  /** Unique on the timeline: a sketch can have several parts, one per stretch of its phases. */
  key: string;
  /** The phase, entry, task or sketch itself. */
  id: string;
  kind: ItemKind;
  group: Group;
  name: string;
  /** In ms. At least one of the two is there; both for a period, one for a moment or an open end. */
  start?: number | undefined;
  end?: number | undefined;
  color?: string | undefined;
}

export interface Untimed {
  id: string;
  kind: 'phase' | 'task' | 'sketch';
  name: string;
}

const ms = (iso: string | undefined) => (iso === undefined ? undefined : Date.parse(iso));

/** The stretches of time a sketch's phases cover: full periods that overlap or touch become one. */
function sketchStretches(periods: readonly { start?: number | undefined; end?: number | undefined }[]) {
  const full = periods
    .filter((p): p is { start: number; end: number } => p.start !== undefined && p.end !== undefined)
    .sort((a, b) => a.start - b.start);
  const merged: { start?: number | undefined; end?: number | undefined }[] = [];
  let last: { start: number; end: number } | undefined;
  for (const p of full) {
    if (last && p.start <= last.end) last.end = Math.max(last.end, p.end);
    else merged.push((last = { ...p }));
  }
  // A phase with only a start or only an end stays a part of its own.
  for (const p of periods) if ((p.start === undefined) !== (p.end === undefined)) merged.push({ ...p });
  return merged;
}

/**
 * Everything with a time, in the order of the project, and the phases, tasks and sketches without
 * one ("No time yet", choice 3). A sketch is there through its timed phases (choice 6).
 */
export function timelineItems(p: Project): { items: TimeItem[]; untimed: Untimed[] } {
  const items: TimeItem[] = [];
  const untimed: Untimed[] = [];
  const timed = (x: { start?: string | undefined; end?: string | undefined }) =>
    x.start !== undefined || x.end !== undefined;
  for (const phase of p.phases) {
    if (!timed(phase)) untimed.push({ id: phase.id, kind: 'phase', name: phase.name });
    else {
      items.push({
        key: phase.id,
        id: phase.id,
        kind: 'phase',
        group: 'phases',
        name: phase.name,
        start: ms(phase.start),
        end: ms(phase.end),
        color: phase.color,
      });
    }
  }
  for (const e of p.timeline.entries) {
    items.push({
      key: e.id,
      id: e.id,
      kind: e.kind,
      group: 'entries',
      name: e.label,
      start: ms(e.time),
      end: ms(e.end),
    });
  }
  for (const task of p.tasks) {
    if (!timed(task)) untimed.push({ id: task.id, kind: 'task', name: task.name });
    else {
      items.push({
        key: task.id,
        id: task.id,
        kind: 'task',
        group: 'tasks',
        name: task.name,
        start: ms(task.start),
        end: ms(task.end),
      });
    }
  }
  const phaseTimes = new Map(p.phases.filter(timed).map((x) => [x.id, { start: ms(x.start), end: ms(x.end) }]));
  for (const sketch of p.sketches) {
    const periods = sketch.phaseIds.flatMap((id) => phaseTimes.get(id) ?? []);
    if (periods.length === 0) {
      untimed.push({ id: sketch.id, kind: 'sketch', name: sketch.name });
      continue;
    }
    sketchStretches(periods).forEach((s, i) =>
      items.push({ key: `${sketch.id}:${i}`, id: sketch.id, kind: 'sketch', group: 'sketches', name: sketch.name, ...s }),
    );
  }
  return { items, untimed };
}

/** The first and last moment of all items, or undefined when nothing has a time. */
export function extentOf(items: readonly TimeItem[]): { start: number; end: number } | undefined {
  let start = Infinity;
  let end = -Infinity;
  for (const x of items) {
    for (const t of [x.start, x.end]) {
      if (t === undefined) continue;
      start = Math.min(start, t);
      end = Math.max(end, t);
    }
  }
  return start <= end ? { start, end } : undefined;
}

// ---- Rows (choice 4: overlapping items get a row of their own) ----

export interface Span {
  key: string;
  /** Left and right in px, the name included. */
  x0: number;
  x1: number;
}

/**
 * Puts each span in the first row where it does not overlap what is already there, keeping `gap`
 * px between them. Spans are taken from left to right, so the result does not depend on the order
 * of the project. Returns the row of each key, and the number of rows.
 */
export function packRows(spans: readonly Span[], gap = 4): { row: Map<string, number>; rows: number } {
  const sorted = [...spans].sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1 || (a.key < b.key ? -1 : 1));
  const ends: number[] = [];
  const row = new Map<string, number>();
  for (const s of sorted) {
    let r = ends.findIndex((end) => end + gap <= s.x0);
    if (r < 0) r = ends.push(s.x1) - 1;
    else ends[r] = s.x1;
    row.set(s.key, r);
  }
  return { row, rows: ends.length };
}

// ---- Dutch time without a formatter per call ----

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Amsterdam',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

interface Local {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
}

function local(t: number): Local {
  const get: Record<string, number> = {};
  for (const p of parts.formatToParts(new Date(t))) if (p.type !== 'literal') get[p.type] = Number(p.value);
  return { y: get.year ?? 0, mo: get.month ?? 0, d: get.day ?? 0, h: get.hour ?? 0, mi: get.minute ?? 0 };
}

/** 0000 in the Netherlands on that calendar day (never in a skipped hour: the clocks change at 0200). */
function midnight(y: number, mo: number, d: number): number {
  const utc = Date.UTC(y, mo - 1, d);
  for (const offset of [1, 2]) {
    const t = utc - offset * HOUR;
    const l = local(t);
    if (l.h === 0 && l.mi === 0 && l.d === new Date(utc).getUTCDate()) return t;
  }
  return utc - HOUR;
}

const two = (n: number) => String(n).padStart(2, '0');
const dateText = (l: Local) => `${two(l.d)}-${two(l.mo)}-${l.y}`;
const clockText = (l: Local) => `${two(l.h)}${two(l.mi)}`;

// ---- The time axis ----

export interface Step {
  unit: 'minute' | 'hour' | 'day' | 'month';
  n: number;
}

export const STEPS: readonly Step[] = [
  { unit: 'minute', n: 1 },
  { unit: 'minute', n: 5 },
  { unit: 'minute', n: 10 },
  { unit: 'minute', n: 15 },
  { unit: 'minute', n: 30 },
  { unit: 'hour', n: 1 },
  { unit: 'hour', n: 2 },
  { unit: 'hour', n: 3 },
  { unit: 'hour', n: 6 },
  { unit: 'hour', n: 12 },
  { unit: 'day', n: 1 },
  { unit: 'day', n: 2 },
  { unit: 'day', n: 7 },
  { unit: 'month', n: 1 },
  { unit: 'month', n: 3 },
  { unit: 'month', n: 6 },
  { unit: 'month', n: 12 },
];

/** About how long a step is, for choosing one. */
export function stepMs(s: Step): number {
  const unit = { minute: MINUTE, hour: HOUR, day: DAY, month: 30.44 * DAY }[s.unit];
  return s.n * unit;
}

/** Room a label needs, in px: "0600" below the dates, or a date itself. */
export const LABEL_PX = { clock: 44, date: 84 } as const;

/** The smallest step whose labels do not run into each other at this zoom. */
export function pickStep(msPerPx: number): Step {
  for (const s of STEPS) {
    const room = s.unit === 'minute' || s.unit === 'hour' ? LABEL_PX.clock : LABEL_PX.date;
    if (stepMs(s) / msPerPx >= room) return s;
  }
  return STEPS[STEPS.length - 1] as Step;
}

export interface Tick {
  t: number;
  label: string;
}

/** Calendar days from the day of `from` to the day of `to`, as [y, mo, d]. */
function* calendarDays(from: number, to: number): Generator<[number, number, number]> {
  const a = local(from);
  const b = local(to);
  const end = Date.UTC(b.y, b.mo - 1, b.d);
  for (let u = Date.UTC(a.y, a.mo - 1, a.d); u <= end; u += DAY) {
    const d = new Date(u);
    yield [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
  }
}

/**
 * The ticks from `start` to `end` for a step, at round times on Dutch clocks: 0600 every 6 hours also
 * on the days the clocks change, weeks from Monday, months from the first. Labels are "0600" for
 * steps below a day, else the date "17-12-2026".
 */
export function axisTicks(start: number, end: number, step: Step): Tick[] {
  const out: Tick[] = [];
  if (!(end > start)) return out;
  if (step.unit === 'minute') {
    // The Dutch offset is whole hours, so round minutes in UTC are round in Dutch time too.
    const s = step.n * MINUTE;
    for (let t = Math.ceil(start / s) * s; t <= end; t += s) out.push({ t, label: clockText(local(t)) });
  } else if (step.unit === 'hour') {
    for (let t = Math.ceil(start / HOUR) * HOUR; t <= end; t += HOUR) {
      const l = local(t);
      if (l.h % step.n === 0) out.push({ t, label: clockText(l) });
    }
  } else if (step.unit === 'day') {
    for (const [y, mo, d] of calendarDays(start, end)) {
      const dayNo = Date.UTC(y, mo - 1, d) / DAY;
      // 1 January 1970 was a Thursday: day numbers 4, 11, … are Mondays.
      const keep = step.n === 7 ? (dayNo - 4) % 7 === 0 : dayNo % step.n === 0;
      const t = midnight(y, mo, d);
      if (keep && t >= start && t <= end) out.push({ t, label: dateText({ y, mo, d, h: 0, mi: 0 }) });
    }
  } else {
    const a = local(start);
    for (let m = a.y * 12 + a.mo - 1; ; m++) {
      const y = Math.floor(m / 12);
      const mo = (m % 12) + 1;
      const t = midnight(y, mo, 1);
      if (t > end) break;
      if (m % step.n === 0 && t >= start) out.push({ t, label: dateText({ y, mo, d: 1, h: 0, mi: 0 }) });
    }
  }
  return out;
}

/** The days in view, for the row of dates above the hours (decision 57: the date once per day). */
export function axisDays(start: number, end: number): Tick[] {
  if (!(end > start)) return [];
  return [...calendarDays(start, end)].map(([y, mo, d]) => ({
    t: midnight(y, mo, d),
    label: dateText({ y, mo, d, h: 0, mi: 0 }),
  }));
}

// ---- The view: what part of time is shown (view state, never stored) ----

export interface View {
  /** The moment at the left edge, in ms. */
  start: number;
  msPerPx: number;
}

/** From a minute in 50 px (steps of 1 minute) to about a year in 300 px. */
export const ZOOM_LIMITS = { min: 1_200, max: 1.2e8 } as const;

const clampZoom = (msPerPx: number) => Math.min(ZOOM_LIMITS.max, Math.max(ZOOM_LIMITS.min, msPerPx));

/** Zooms by `factor` (above 1 is in) keeping the moment under `atPx` in place. */
export function zoomAt(view: View, factor: number, atPx: number): View {
  const msPerPx = clampZoom(view.msPerPx / factor);
  return { start: view.start + atPx * (view.msPerPx - msPerPx), msPerPx };
}

/** Moves the view by `px` (positive: later times come into view). */
export const panBy = (view: View, px: number): View => ({ ...view, start: view.start + px * view.msPerPx });

/**
 * "Show all": the whole extent with some room at both sides. A single moment gets a day around it;
 * with nothing timed, the day around `now`.
 */
export function fitView(extent: { start: number; end: number } | undefined, widthPx: number, now: number): View {
  const w = Math.max(widthPx, 1);
  const { start, end } = extent ?? { start: now, end: now };
  const span = end - start;
  const shown = span < HOUR ? DAY : span * 1.1;
  const msPerPx = clampZoom(shown / w);
  return { start: (start + end) / 2 - (w / 2) * msPerPx, msPerPx };
}

/** A round moment near the middle of the view, for a new milestone or event, as stored. */
export function newEntryTime(view: View, widthPx: number): string {
  const middle = view.start + (widthPx / 2) * view.msPerPx;
  const step = pickStep(view.msPerPx);
  const near = axisTicks(middle - stepMs(step) * 1.5, middle + stepMs(step) * 1.5, step);
  const closest = near.reduce<number | undefined>(
    (a, b) => (a === undefined || Math.abs(b.t - middle) < Math.abs(a - middle) ? b.t : a),
    undefined,
  );
  return isoInAmsterdam(new Date(closest ?? Math.round(middle / MINUTE) * MINUTE));
}

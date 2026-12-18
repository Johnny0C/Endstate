// Start and end of a phase or task (phase 6, choices 2 and 3): reading what was typed into the date
// and time fields, and showing a period as text. Pure; the fields are in PeriodFields.tsx.
import { t } from '../i18n/t';
import { formatDateTime, momentsAt, parseDate, parseTime } from '../model/time';

export type Edge = 'start' | 'end';

export interface Period {
  start?: string | undefined;
  end?: string | undefined;
}

/** What is typed and not yet accepted; undefined = the field shows the stored value. */
export interface EdgeDraft {
  date?: string | undefined;
  time?: string | undefined;
}
export type PeriodDraft = { [K in Edge]?: EdgeDraft | undefined };

export type EdgeError = 'date' | 'time' | 'noDate' | 'skipped' | 'required';

/** Without a time, a start is the beginning of that day and an end the end of it. */
const DEFAULT_TIME: Record<Edge, string> = { start: '00:00', end: '23:59' };

/** The texts in the two fields for a stored time. */
export function fieldsOf(iso: string | undefined): { date: string; time: string } {
  const [date = '', time = ''] = (iso === undefined ? '' : formatDateTime(iso)).split(' ');
  return { date, time };
}

/** Reads one edge. An emptied date removes the time; unchanged fields keep the stored moment exactly. */
export function readEdge(
  edge: Edge,
  stored: string | undefined,
  draft: EdgeDraft | undefined,
): { iso: string | undefined } | { error: EdgeError } {
  const shown = fieldsOf(stored);
  const date = (draft?.date ?? shown.date).trim();
  const time = (draft?.time ?? shown.time).trim();
  if (date === shown.date && time === shown.time) return { iso: stored };
  if (date === '') return draft?.time?.trim() ? { error: 'noDate' } : { iso: undefined };
  const day = parseDate(date);
  if (day === undefined) return { error: 'date' };
  const clock = time === '' ? DEFAULT_TIME[edge] : parseTime(time);
  if (clock === undefined) return { error: 'time' };
  const iso = momentsAt(day, clock)[0];
  return iso === undefined ? { error: 'skipped' } : { iso };
}

export const endsBeforeStart = ({ start, end }: Period): boolean =>
  start !== undefined && end !== undefined && Date.parse(end) < Date.parse(start);

export interface ReadPeriod {
  /** What to store: an edge that cannot be read keeps its stored value. */
  next: Period;
  errors: Partial<Record<Edge, EdgeError>>;
  /** The end is before the start: nothing may be stored until one of them changes. */
  order: boolean;
}

/**
 * Both edges are read together, so a whole period can be moved: first one edge, then the other. A
 * `required` edge (the time of a milestone or event) cannot be emptied.
 */
export function readPeriod(stored: Period, draft: PeriodDraft, required: readonly Edge[] = []): ReadPeriod {
  const errors: ReadPeriod['errors'] = {};
  const read = (edge: Edge) => {
    const r = readEdge(edge, stored[edge], draft[edge]);
    if ('iso' in r && (r.iso !== undefined || !required.includes(edge))) return r.iso;
    errors[edge] = 'error' in r ? r.error : 'required';
    return stored[edge];
  };
  const next = { start: read('start'), end: read('end') };
  return { next, errors, order: endsBeforeStart(next) };
}

/**
 * A period as printed on the sheet: no words, because the sheet is not in the language of the app.
 * "15-12-2026 0600 – 1700"; a missing start or end stays open; "" without both. The only normal space
 * is where the text may be broken over two lines.
 */
export function sheetPeriod({ start, end }: Period): string {
  const a = fieldsOf(start);
  const b = fieldsOf(end);
  const until = a.date === b.date ? b.time : `${b.date}\u00a0${b.time}`;
  if (start === undefined) return end === undefined ? '' : `–\u00a0${until}`;
  const from = `${a.date}\u00a0${a.time}\u00a0–`;
  return end === undefined ? from : `${from} ${until}`;
}

/** Part of a period lies before the start or after the end of another one. Open ends set no limit. */
export function outsidePeriod(period: Period, of: Period): boolean {
  const from = of.start === undefined ? -Infinity : Date.parse(of.start);
  const until = of.end === undefined ? Infinity : Date.parse(of.end);
  return [period.start, period.end].some(
    (x) => x !== undefined && (Date.parse(x) < from || Date.parse(x) > until),
  );
}

/** "15-12-2026 0600 – 1700"; the end's date is left out when it is the same day. */
export function formatPeriod({ start, end }: Period): string {
  if (start === undefined && end === undefined) return t('period.none');
  if (end === undefined) return t('period.from', { start: formatDateTime(start as string) });
  if (start === undefined) return t('period.until', { end: formatDateTime(end) });
  const a = fieldsOf(start);
  const b = fieldsOf(end);
  return t('period.range', {
    start: `${a.date} ${a.time}`,
    end: a.date === b.date ? b.time : `${b.date} ${b.time}`,
  });
}

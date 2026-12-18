// The start of a phase or task (decision 60: only a start; a phase lasts until the next one starts):
// reading what was typed into the date and time fields, and showing times as text. Pure; the fields
// are in StartFields.tsx. Ends stored before decision 60 stay in the file but are not shown or used.
import { t } from '../i18n/t';
import type { Phase } from '../model/schema';
import { formatDateTime, momentsAt, parseDate, parseTime } from '../model/time';

/** A start and, for a phase, the start of the next one. */
export interface Period {
  start?: string | undefined;
  end?: string | undefined;
}

/** What is typed and not yet accepted; undefined = the field shows the stored value. */
export interface StartDraft {
  date?: string | undefined;
  time?: string | undefined;
}

export type StartError = 'date' | 'time' | 'noDate' | 'skipped';

/** The texts in the two fields for a stored time. */
export function fieldsOf(iso: string | undefined): { date: string; time: string } {
  const [date = '', time = ''] = (iso === undefined ? '' : formatDateTime(iso)).split(' ');
  return { date, time };
}

/**
 * Reads the two fields. Without a time it is the beginning of that day. An emptied date removes the
 * start; unchanged fields keep the stored moment exactly.
 */
export function readStart(
  stored: string | undefined,
  draft: StartDraft | undefined,
): { iso: string | undefined } | { error: StartError } {
  const shown = fieldsOf(stored);
  const date = (draft?.date ?? shown.date).trim();
  const time = (draft?.time ?? shown.time).trim();
  if (date === shown.date && time === shown.time) return { iso: stored };
  if (date === '') return draft?.time?.trim() ? { error: 'noDate' } : { iso: undefined };
  const day = parseDate(date);
  if (day === undefined) return { error: 'date' };
  const clock = time === '' ? '00:00' : parseTime(time);
  if (clock === undefined) return { error: 'time' };
  const iso = momentsAt(day, clock)[0];
  return iso === undefined ? { error: 'skipped' } : { iso };
}

/** "17-12-2026 0600", or "No start yet". */
export const formatStart = (iso: string | undefined): string =>
  iso === undefined ? t('period.none') : formatDateTime(iso);

/**
 * A start as printed on the sheet: no words, because the sheet is not in the language of the app.
 * "17-12-2026 0600"; "" without a start. The space may not be broken.
 */
export function sheetStart(iso: string | undefined): string {
  if (iso === undefined) return '';
  const { date, time } = fieldsOf(iso);
  return `${date}\u00a0${time}`;
}

/**
 * When a phase lasts: from its start until the start of the next phase in the list that has one.
 * That one must be later; otherwise the end is open. No start of its own: undefined.
 */
export function phasePeriod(phases: readonly Pick<Phase, 'id' | 'start'>[], id: string): Period | undefined {
  const i = phases.findIndex((p) => p.id === id);
  const start = phases[i]?.start;
  if (i < 0 || start === undefined) return undefined;
  const next = phases.slice(i + 1).find((p) => p.start !== undefined)?.start;
  return next !== undefined && Date.parse(next) > Date.parse(start) ? { start, end: next } : { start };
}

/** A start before the period, or at or after its end (that is when the next phase begins). */
export function startsOutside(start: string | undefined, period: Period): boolean {
  if (start === undefined || period.start === undefined) return false;
  const at = Date.parse(start);
  return at < Date.parse(period.start) || (period.end !== undefined && at >= Date.parse(period.end));
}

/** "15-12-2026 0600 – 1700"; the end's date is left out when it is the same day. Open end: "From …". */
export function formatPeriod({ start, end }: Period): string {
  if (start === undefined) return t('period.none');
  if (end === undefined) return t('period.from', { start: formatDateTime(start) });
  const a = fieldsOf(start);
  const b = fieldsOf(end);
  return t('period.range', {
    start: `${a.date} ${a.time}`,
    end: a.date === b.date ? b.time : `${b.date} ${b.time}`,
  });
}

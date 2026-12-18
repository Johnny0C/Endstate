// Time (decision 6): stored as ISO 8601 with the Europe/Amsterdam offset of that moment.

/** ISO 8601 in the Europe/Amsterdam offset of that moment, e.g. 2026-12-14T17:00:00+01:00. */
export function isoInAmsterdam(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Amsterdam',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const local = `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`;
  const offsetMin = Math.round((Date.parse(`${local}Z`) - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  const sign = offsetMin < 0 ? '-' : '+';
  const abs = Math.abs(offsetMin);
  return `${local}${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

/**
 * Shows a stored time as "dd-mm-yyyy 1700" in Europe/Amsterdam (decision 6): 24-hour, no colon.
 * Returns "" for text that is not a time.
 */
export function formatDateTime(iso: string, zone = 'Europe/Amsterdam'): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}${get('minute')}`;
}

/**
 * A moment as "1432" when it is on the same Dutch day as `now`, otherwise "18-12-2026 1432"
 * (the save status, stage 7.3). Returns "" for text that is not a time.
 */
export function formatSince(iso: string, now: Date, zone = 'Europe/Amsterdam'): string {
  const full = formatDateTime(iso, zone);
  const [date, time] = full.split(' ');
  return date && date === formatDateTime(now.toISOString(), zone).split(' ')[0] ? (time ?? '') : full;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/**
 * A stored time as a date-time group with a four-digit year, as in APP-6(E) field W: "161705ADEC2026".
 * It is the time in the Netherlands: zone letter A in winter (UTC+1), B in summer (UTC+2).
 * Returns "" for text that is not a time.
 */
export function formatDtg(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const local = isoInAmsterdam(new Date(ms));
  const [year, month, day] = local.slice(0, 10).split('-');
  const zone = local.endsWith('+02:00') ? 'B' : 'A';
  return `${day}${local.slice(11, 13)}${local.slice(14, 16)}${zone}${MONTHS[Number(month) - 1]}${year}`;
}

// ---- Typing times: a date field and a time field (phase 6, choice 2) ----

/** The years a typed date may have: far enough for any plan, and the zone rules are known. */
const YEARS = { min: 1950, max: 2199 };

/**
 * Reads a typed date, day first: "17-12-2026", also with dots, slashes or spaces, "17122026", and a
 * year of two digits. Returns "2026-12-17", or undefined when it is not a date on the calendar.
 */
export function parseDate(text: string): string | undefined {
  const s = text.trim();
  const m = /^(\d{1,2})[-./ ](\d{1,2})[-./ ](\d{4}|\d{2})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s);
  if (!m) return undefined;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]) + (m[3]?.length === 2 ? 2000 : 0);
  if (year < YEARS.min || year > YEARS.max) return undefined;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return undefined;
  return d.toISOString().slice(0, 10);
}

/** Reads a typed time: "1700", also "17:00", "930" and "9.30". Returns "17:00", or undefined. */
export function parseTime(text: string): string | undefined {
  const m = /^(\d{1,2})[:. ]?(\d{2})$/.exec(text.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return undefined;
  return `${m[1]?.padStart(2, '0')}:${m[2]}`;
}

/**
 * The moments when clocks in the Netherlands show this date and time, earliest first. Usually one;
 * none in the hour skipped in spring; two in the hour that is repeated in autumn.
 */
export function momentsAt(date: string, time: string): string[] {
  return ['+02:00', '+01:00']
    .map((offset) => `${date}T${time}:00${offset}`)
    .filter((iso) => isoInAmsterdam(new Date(iso)) === iso);
}

/** Which of the two a stored time is, when the clock shows it twice (the hour repeated in autumn). */
export function repeatedHour(iso: string): 'first' | 'second' | undefined {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return undefined;
  const local = isoInAmsterdam(new Date(ms));
  const both = momentsAt(local.slice(0, 10), local.slice(11, 16));
  if (both.length < 2) return undefined;
  return ms < Date.parse(both[1] as string) ? 'first' : 'second';
}

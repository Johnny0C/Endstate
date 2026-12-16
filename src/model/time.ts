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

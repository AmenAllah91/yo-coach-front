/**
 * « Du … au … » above the measurement curve (2026-12-19): only the records between two days, both included, to see the
 * change over a precise period. Days are « 2026-12-19 » keys (an `<input type="date">` value); an empty one leaves that
 * side open (both empty = every record); given the wrong way round, they are swapped.
 */

/** « 2026-11-26 » of an API date (« 2026-11-26 », « 2026-11-26T00:00:00Z » or `{ $date }`), '' when there is none. */
export function measurementDayKey(value: unknown): string {
  const raw = value && typeof value === 'object' && '$date' in value ? (value as { $date: unknown }).$date : value;
  if (!raw) return '';
  const plain = /^(\d{4}-\d{2}-\d{2})/.exec(String(raw));
  if (plain) return plain[1];
  const parsed = new Date(String(raw));
  if (Number.isNaN(parsed.getTime())) return '';
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${parsed.getFullYear()}-${month}-${day}`;
}

/** The local day of a « 2026-11-26 » key (midnight here, not in UTC), or null. */
export function measurementDay(value: unknown): Date | null {
  const key = measurementDayKey(value);
  if (!key) return null;
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Whether the record of [value]'s date is between [from] and [to] (« 2026-12-19 » keys, '' = open). */
export function inMeasurementPeriod(value: unknown, from: string, to: string): boolean {
  if (!from && !to) return true;
  const day = measurementDayKey(value);
  if (!day) return false;
  const [start, end] = from && to && from > to ? [to, from] : [from, to];
  return (!start || day >= start) && (!end || day <= end);
}

/** « −3,2 » / « +1 » / « 0 »: the change rounded to one decimal, with its sign (the minus is a real « − »). */
export function signedChange(change: number, format: (value: number) => string): string {
  const rounded = Math.round(change * 10) / 10;
  if (rounded === 0) return format(0);
  return `${rounded < 0 ? '−' : '+'}${format(Math.abs(rounded))}`;
}

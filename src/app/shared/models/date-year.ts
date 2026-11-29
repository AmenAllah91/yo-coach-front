/**
 * A date of another year shows its year (2026-11-26, as on the mobile): « mar. 20 juil. » for July 2027 read as a past
 * date. This year's dates stay short (« 20 juil. »).
 */
export function isOtherYear(date: Date, today: Date = new Date()): boolean {
  return date.getFullYear() !== today.getFullYear();
}

/** `{ year: 'numeric' }` for a date of another year, to spread into Intl / toLocaleDateString options. */
export function yearIfOther(date: Date, today: Date = new Date()): Intl.DateTimeFormatOptions {
  return isOtherYear(date, today) ? { year: 'numeric' } : {};
}

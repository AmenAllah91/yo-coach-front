/**
 * 2026-12-23: a workout session needs no name. Without one it is « Séance 2 » (its place in the day), everywhere on
 * the site. « Main Session » was the name the builders used to give every new session: it counts as no name.
 */
const DEFAULT_SESSION_NAMES = ['main session', 'séance principale'];

export function isDefaultSessionName(name: unknown): boolean {
  return typeof name === 'string' && DEFAULT_SESSION_NAMES.includes(name.trim().toLowerCase());
}

/** The name the coach typed, or '' (no name, or the old default one). */
export function ownSessionName(name: unknown): string {
  const value = typeof name === 'string' ? name.trim() : '';
  return value && !isDefaultSessionName(value) ? value : '';
}

/** « Leg day », else « Séance 2 » (`numbered` gives the words, e.g. translate SESSION_NUMBER). */
export function sessionDisplayName(name: unknown, index: number, numbered: (number: number) => string): string {
  return ownSessionName(name) || numbered(Math.max(0, index) + 1);
}

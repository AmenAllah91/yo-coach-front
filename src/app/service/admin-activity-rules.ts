/** Activité des coachs (2026-12-28): the small rules of the admin's activity screens, without Angular (tested in tests/admin-activity.test.cjs). */

/** « Il y a 3 h »: the text key and its values for a last visit (null: never seen since the visits are counted). */
export function seenAgo(iso: string | null | undefined, now: number = Date.now()): { key: string; params?: Record<string, number> } {
  if (!iso) return { key: 'ADMIN_ACTIVITY.NEVER' };
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (minutes < 5) return { key: 'ADMIN_ACTIVITY.NOW' };
  if (minutes < 60) return { key: 'ADMIN_ACTIVITY.MINUTES', params: { n: minutes } };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { key: 'ADMIN_ACTIVITY.HOURS', params: { n: hours } };
  const days = Math.floor(hours / 24);
  return days === 1 ? { key: 'ADMIN_ACTIVITY.YESTERDAY' } : { key: 'ADMIN_ACTIVITY.DAYS', params: { n: days } };
}

/** « ≈ 1 h 20 min »: the text key and its values for a number of minutes. */
export function duration(minutes: number): { key: string; params: Record<string, number> } {
  const m = Math.max(0, Math.round(minutes || 0));
  return m >= 60 ? { key: 'ADMIN_ACTIVITY.DURATION_HM', params: { h: Math.floor(m / 60), m: m % 60 } }
    : { key: 'ADMIN_ACTIVITY.DURATION_M', params: { m } };
}

/** The shade of a day square, 0 (no visit) to 4. */
export function dayLevel(visits: number): number {
  return visits <= 0 ? 0 : visits === 1 ? 1 : visits <= 3 ? 2 : visits <= 6 ? 3 : 4;
}

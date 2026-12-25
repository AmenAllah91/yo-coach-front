/**
 * n° 19 2026-12-25: « Archiver » a questionnaire stopped the scheduled sends of every client in one click. It now asks
 * first, saying how many clients have scheduled sends that will stop (GET /forms/{id}/usage, scheduledClients).
 * No imports: tested in Node (tests/questionnaires-moyens.test.cjs).
 */

/** Clients with scheduled sends: null while counted, -1 when the count could not be read. */
export type ArchiveStops = number | null;

/** The sentence of the confirmation for that count. */
export function archiveImpactKey(stops: ArchiveStops): string {
  if (stops === null) return 'CHECKIN_ARCHIVE.COUNTING';
  if (stops < 0) return 'CHECKIN_ARCHIVE.STOPS_UNKNOWN';
  if (stops === 0) return 'CHECKIN_ARCHIVE.STOPS_NONE';
  return stops === 1 ? 'CHECKIN_ARCHIVE.STOPS_ONE' : 'CHECKIN_ARCHIVE.STOPS_MANY';
}

/** « Les envois reprendront… » is only said when some sends stop (or may stop). */
export function archiveMentionsResume(stops: ArchiveStops): boolean {
  return stops !== null && stops !== 0;
}

/** The count read from the server's answer (any missing or odd value reads as « could not be counted »). */
export function archiveStopsFrom(usage: { scheduledClients?: unknown } | null | undefined): number {
  const value = Number(usage?.scheduledClients);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : -1;
}

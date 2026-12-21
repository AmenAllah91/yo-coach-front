/**
 * « Clients à surveiller » (2026-12-09): the dashboard figure opens the client list on these clients only, each with
 * why it is there (« 2 check-ins en retard », « Sans programme »...). The reasons come from the server
 * (GET /api/coach/dashboard/clients-to-watch), with the same rule as the figure. No imports: tested in Node
 * (tests/clients-to-watch.test.cjs).
 */
export interface WatchedClient {
  clientId: string;
  name?: string | null;
  noProgram?: boolean;
  expiredProgram?: boolean;
  inactive?: boolean;
  /** Days since the last activity; null: never active. */
  inactiveDays?: number | null;
  overdueCheckIns?: number;
}

/** A text key and its value, translated by the page. */
export interface WatchReason {
  key: string;
  count?: number;
}

/** ?watch=1 in the address (the dashboard figure). */
export function parseWatch(value: string | null | undefined): boolean {
  return value === '1' || value === 'true';
}

/** Why the client is to watch, the most urgent first: check-ins, then the program, then the activity. */
export function watchReasons(client: WatchedClient | null | undefined): WatchReason[] {
  if (!client) return [];
  const reasons: WatchReason[] = [];
  const overdue = Math.max(0, Math.floor(Number(client.overdueCheckIns) || 0));
  if (overdue === 1) reasons.push({ key: 'CLIENT_WATCH_CHECKIN_LATE_ONE' });
  else if (overdue > 1) reasons.push({ key: 'CLIENT_WATCH_CHECKIN_LATE_MANY', count: overdue });
  if (client.noProgram) reasons.push({ key: 'CLIENT_WATCH_NO_PROGRAM' });
  else if (client.expiredProgram) reasons.push({ key: 'CLIENT_WATCH_PROGRAM_ENDED' });
  if (client.inactive) {
    const days = client.inactiveDays;
    if (days == null || !Number.isFinite(Number(days))) reasons.push({ key: 'CLIENT_WATCH_NEVER_ACTIVE' });
    else reasons.push({ key: 'CLIENT_WATCH_INACTIVE_DAYS', count: Math.max(0, Math.floor(Number(days))) });
  }
  return reasons;
}

/** The reasons of each client, by id; a client without a reason is left out (not to watch). */
export function watchReasonsById(list: readonly WatchedClient[] | null | undefined): Map<string, WatchReason[]> {
  const byId = new Map<string, WatchReason[]>();
  for (const client of list || []) {
    if (!client?.clientId) continue;
    const reasons = watchReasons(client);
    if (reasons.length) byId.set(client.clientId, reasons);
  }
  return byId;
}

/** Only the clients to watch, in the order given. */
export function onlyWatched<T extends { id?: string }>(clients: readonly T[], reasons: ReadonlyMap<string, unknown>): T[] {
  return clients.filter((client) => !!client.id && reasons.has(client.id));
}

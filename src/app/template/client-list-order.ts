/**
 * Order and label filter of the client list (2026-12-09), kept in the address (?sort=activity&tag=…) so that the
 * dashboard opens the list already sorted. The server pages the list by name only: the other orders and the label
 * filter are applied here, on the whole list (read in a few big pages). No imports, so the rules are tested in Node
 * (tests/client-list-order.test.cjs).
 */
export type ClientSortKey = 'name' | 'activity' | 'adherence';

export const CLIENT_SORT_KEYS: readonly ClientSortKey[] = ['name', 'activity', 'adherence'];

/** Biggest page the server gives (ClientsController.MAX_PAGE_SIZE) and most clients read for a sort here. */
export const WHOLE_LIST_PAGE_SIZE = 200;
export const WHOLE_LIST_MAX = 1000;
/** Most clients per « client-stats » request (CoachDashboardService.MAX_CLIENT_STATS). */
export const STATS_CHUNK = 100;

export interface ListClient {
  id?: string;
  firstName?: string;
  lastName?: string;
}

export interface ListStats {
  lastActivityAt: string | null;
  rate: number | null;
}

/** An unknown value in the address: the default order (name). */
export function parseClientSort(value: string | null | undefined): ClientSortKey {
  return (CLIENT_SORT_KEYS as readonly string[]).includes(String(value)) ? (value as ClientSortKey) : 'name';
}

/** Query params of the list; the defaults are left out (/clients stays /clients). */
export function clientListQuery(sort: ClientSortKey, tag: string): { sort: string | null; tag: string | null } {
  return { sort: sort === 'name' ? null : sort, tag: tag.trim() || null };
}

/** The server pages the list by name: any other order, or a label, needs the whole list here. */
export function needsWholeList(sort: ClientSortKey, tag: string): boolean {
  return sort !== 'name' || !!tag.trim();
}

/** The client has this label (upper / lower case ignored). */
export function hasTag(tags: readonly string[] | null | undefined, tag: string): boolean {
  const wanted = tag.trim().toLowerCase();
  return !!wanted && (tags || []).some((item) => item.trim().toLowerCase() === wanted);
}

function compareNames(a: ListClient, b: ListClient): number {
  const options = { sensitivity: 'base' } as const;
  return (
    (a.firstName || '').localeCompare(b.firstName || '', undefined, options) ||
    (a.lastName || '').localeCompare(b.lastName || '', undefined, options) ||
    (a.id || '').localeCompare(b.id || '')
  );
}

/** Never active first, then the oldest activity; unknown (columns not read) last. */
function activityRank(stats: ListStats | undefined): number {
  if (!stats) return Number.POSITIVE_INFINITY;
  if (!stats.lastActivityAt) return Number.NEGATIVE_INFINITY;
  const time = Date.parse(stats.lastActivityAt);
  return Number.isFinite(time) ? time : Number.NEGATIVE_INFINITY;
}

/** Lowest adherence first; nothing planned (no rate) after, unknown last. */
function adherenceRank(stats: ListStats | undefined): number {
  if (!stats) return 1000;
  return stats.rate == null ? 500 : stats.rate;
}

/**
 * The list in the chosen order (a new array). Name: A to Z, as the server. Last activity: the clients to chase first
 * (never active, then the oldest). Adherence: the weakest first. Same value: by name.
 */
export function sortClientList<T extends ListClient>(
  clients: readonly T[],
  sort: ClientSortKey,
  statsOf: (clientId: string) => ListStats | undefined,
): T[] {
  const stats = (client: T) => (client.id ? statsOf(client.id) : undefined);
  const rank = sort === 'activity' ? activityRank : sort === 'adherence' ? adherenceRank : null;
  return [...clients].sort((a, b) => {
    if (rank) {
      const ra = rank(stats(a));
      const rb = rank(stats(b));
      if (ra !== rb) return ra < rb ? -1 : 1;
    }
    return compareNames(a, b);
  });
}

/** One page of a list sorted here: the page asked for, kept inside the list. */
export function pageSlice<T>(list: readonly T[], page: number, size: number): { items: T[]; page: number; totalPages: number } {
  const totalPages = Math.ceil(list.length / Math.max(1, size));
  const safePage = Math.min(Math.max(0, page), Math.max(0, totalPages - 1));
  return { items: list.slice(safePage * size, safePage * size + size), page: safePage, totalPages };
}

/** [1..250] by 100 → [[1..100], [101..200], [201..250]]. */
export function chunk<T>(list: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < list.length; start += Math.max(1, size)) chunks.push(list.slice(start, start + size));
  return chunks;
}

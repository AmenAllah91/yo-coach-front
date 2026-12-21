/**
 * Banner of a library program given to clients (2026-12-09): « Utilisé par Julie Martin, Karim Ben Ali… », each name
 * opening that client's program, instead of a number only. Pure functions: no Angular import, tested by
 * tests/library-copies.test.cjs.
 */
import { displayFullName } from '@shared/models/display-name';

/** One line of GET /api/workout-plan/{id}/client-copies/clients. */
export interface LibraryCopyClient {
  clientId: string;
  firstName?: string | null;
  lastName?: string | null;
  planId: string;
  /** Every copy of this client is over (server 2026-12-16; absent on an older server: counted as in progress). */
  finished?: boolean;
}

export interface LibraryCopyLink {
  name: string;
  /** The client's program in the editor: /clients/create-workout/<client>/edit/<program>. */
  link: string[];
}

export interface LibraryCopiesBanner {
  count: number;
  shown: LibraryCopyLink[];
  /** Names not shown (« et 4 autres »). */
  more: number;
}

/** The names shown (the first `max`, in the server's order), each with its link; lines without ids are left out. */
export function libraryCopiesBanner(clients: LibraryCopyClient[] | null | undefined, max = 8): LibraryCopiesBanner {
  const valid = (clients || []).filter((client) => !!client?.clientId && !!client?.planId);
  const shown = valid.slice(0, Math.max(0, max)).map((client) => ({
    name: displayFullName(client.firstName, client.lastName),
    link: ['/clients/create-workout', client.clientId, 'edit', client.planId],
  }));
  return { count: valid.length, shown, more: valid.length - shown.length };
}

/**
 * The window of the library list (2026-12-16): who follows the program now, then, apart, who already finished it.
 * Same links as the banner; nothing is cut (the window scrolls).
 */
export interface LibraryCopiesSplit {
  inProgress: LibraryCopyLink[];
  finished: LibraryCopyLink[];
}

export function libraryCopiesSplit(clients: LibraryCopyClient[] | null | undefined): LibraryCopiesSplit {
  const valid = (clients || []).filter((client) => !!client?.clientId && !!client?.planId);
  const link = (client: LibraryCopyClient): LibraryCopyLink => ({
    name: displayFullName(client.firstName, client.lastName),
    link: ['/clients/create-workout', client.clientId, 'edit', client.planId],
  });
  return {
    inProgress: valid.filter((client) => client.finished !== true).map(link),
    finished: valid.filter((client) => client.finished === true).map(link),
  };
}

/** How many clients follow the program now: the message after « Enregistrer » in the editor. */
export function libraryCopiesInProgress(clients: LibraryCopyClient[] | null | undefined): number {
  return libraryCopiesSplit(clients).inProgress.length;
}

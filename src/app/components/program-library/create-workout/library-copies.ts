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

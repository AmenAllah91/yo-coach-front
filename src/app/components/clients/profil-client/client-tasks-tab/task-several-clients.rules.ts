/**
 * « Assigner à plusieurs clients » for a task or a habit (2026-12-09). The server has no route for several clients:
 * the site sends one creation per client, one after the other, and says which ones did not get it. No imports:
 * tested in Node (tests/task-several-clients.test.cjs).
 */
export interface ChoiceClient {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}

/** A client ticked in the list, with the name shown in the messages. */
export interface PickedClient {
  id: string;
  name: string;
}

export interface SendResult extends PickedClient {
  ok: boolean;
}

export interface SendSummary {
  total: number;
  done: number;
  failed: PickedClient[];
  allOk: boolean;
}

/** « Julie Martin », or the e-mail when there is no name. */
export function clientLabel(client: ChoiceClient): string {
  const name = `${String(client.firstName ?? '').trim()} ${String(client.lastName ?? '').trim()}`.trim();
  return name || String(client.email ?? '').trim();
}

/** The other active clients (not the one of this file), searched by name or e-mail, A to Z. */
export function otherClients<T extends ChoiceClient>(clients: readonly T[], currentId: string, search: string): T[] {
  const term = String(search ?? '').trim().toLowerCase();
  return clients
    .filter((client) => !!client.id && client.id !== currentId)
    .filter((client) => !term || `${clientLabel(client)} ${client.email ?? ''}`.toLowerCase().includes(term))
    .sort((a, b) => clientLabel(a).localeCompare(clientLabel(b), undefined, { sensitivity: 'base' }));
}

/** Ticks or unticks a client; the order of the ticks is kept. */
export function togglePicked(picked: readonly PickedClient[], client: PickedClient): PickedClient[] {
  return picked.some((item) => item.id === client.id)
    ? picked.filter((item) => item.id !== client.id)
    : [...picked, client];
}

/** What to tell the coach once every client was tried. */
export function sendSummary(results: readonly SendResult[]): SendSummary {
  const failed = results.filter((result) => !result.ok).map(({ id, name }) => ({ id, name }));
  return { total: results.length, done: results.length - failed.length, failed, allOk: failed.length === 0 };
}

/** « Julie, Marc et 3 autres » is too long for a message: the first names, then the count. */
export function namesLine(clients: readonly PickedClient[], max = 3): { names: string; more: number } {
  const names = clients.slice(0, max).map((client) => client.name).filter(Boolean).join(', ');
  return { names, more: Math.max(0, clients.length - max) };
}

/**
 * « Nouveau › Pour un client » on the dashboard (2026-12-09): the coach first picks the client, then goes on in the
 * window the client's profile already uses (check-in, programme, plan nutrition) or in the conversation. No imports,
 * so the rules are tested in Node (tests/client-picker.test.cjs).
 */
export type PickerAction = 'checkin' | 'workout' | 'nutrition' | 'message';

export interface PickerClient {
  id: string;
  /** Name as shown (« Prénom Nom »). */
  name: string;
  email?: string;
  /** Last activity (ISO date); null: never active; missing: not known. */
  lastActivityAt?: string | null;
}

/** Lower case, no accents, single spaces: « Éloïse  Ben-Ali » → « eloise ben-ali ». */
export function foldText(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function byName(a: PickerClient, b: PickerClient): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

function activityTime(client: PickerClient): number {
  const time = client.lastActivityAt ? Date.parse(client.lastActivityAt) : NaN;
  return Number.isFinite(time) ? time : 0;
}

/** The clients the coach follows day to day first (most recent activity), then the others by name. */
export function orderForPicker<T extends PickerClient>(clients: T[]): T[] {
  return [...clients].sort((a, b) => activityTime(b) - activityTime(a) || byName(a, b));
}

/**
 * The clients matching what was typed: each word is found in the name or the email (accents and case ignored). A name
 * with a word starting like the text comes first; otherwise the order given is kept.
 */
export function filterForPicker<T extends PickerClient>(clients: T[], query: string): T[] {
  const words = foldText(query).split(' ').filter(Boolean);
  if (!words.length) return clients;
  const matches = clients.filter((client) => {
    const text = foldText(`${client.name} ${client.email ?? ''}`);
    return words.every((word) => text.includes(word));
  });
  const startsLikeQuery = (client: PickerClient): boolean =>
    foldText(client.name).split(/[\s'’-]+/).some((part) => part.startsWith(words[0]));
  return [...matches.filter(startsLikeQuery), ...matches.filter((client) => !startsLikeQuery(client))];
}

/** The highlighted row after ↑ (-1) or ↓ (+1), going round at both ends; -1 for an empty list. */
export function moveHighlight(index: number, delta: number, count: number): number {
  if (count <= 0) return -1;
  if (index < 0 || index >= count) return delta >= 0 ? 0 : count - 1;
  return (index + delta + count) % count;
}

/** Whole days between the last activity and now (calendar days); null: never active. */
export function daysSinceActivity(lastActivityAt: string | null | undefined, now: Date = new Date()): number | null {
  if (!lastActivityAt) return null;
  const last = new Date(lastActivityAt);
  if (Number.isNaN(last.getTime())) return null;
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.max(0, Math.round((day(now) - day(last)) / 86_400_000));
}

/**
 * Where the chosen client's flow goes on: the profile opens the same window as its own « Assigner » buttons (check-in
 * list, then programme or plan: existing or new), « Écrire à… » the conversation with that client.
 */
export function pickerDestination(action: PickerAction, clientId: string): { commands: string[]; queryParams: Record<string, string> } {
  switch (action) {
    case 'checkin':
      return { commands: ['/clients/profil-client', clientId], queryParams: { tab: 'checkins', openAssign: '1' } };
    case 'workout':
      return { commands: ['/clients/profil-client', clientId], queryParams: { tab: 'workouts', openAssign: 'workout' } };
    case 'nutrition':
      return { commands: ['/clients/profil-client', clientId], queryParams: { tab: 'nutrition', openAssign: 'nutrition' } };
    default:
      return { commands: ['/chat'], queryParams: { clientId } };
  }
}

import { TeamMe } from './team-space.service';

/**
 * Équipe 2026-12-29 (audit 10): the space a notification belongs to. The server writes `teamOwner=<head coach>` in the
 * link of every notification an assistant gets about a team; the others are the account's own. Before, every
 * notification opened the space in use and the bell counted the notifications of all the spaces together.
 */

/** The head coach named by a link (`?teamOwner=` or `&teamOwner=`), null when none. */
export function notificationTeamOwner(redirectUrl: string | null | undefined): string | null {
  const query = (redirectUrl || '').split('#')[0].split('?')[1] ?? '';
  const owner = new URLSearchParams(query).get('teamOwner');
  return owner && owner.trim() ? owner.trim() : null;
}

/** The link without `teamOwner` (the space is chosen before the page opens). */
export function withoutTeamOwner(redirectUrl: string | null | undefined): string {
  const [path, query = ''] = (redirectUrl || '').split('?');
  if (!query) return path;
  const params = new URLSearchParams(query);
  params.delete('teamOwner');
  const rest = params.toString();
  return rest ? `${path}?${rest}` : path;
}

/**
 * The space of a notification: the team it names when the account works in it (or when the teams are not known),
 * else null (the account's own; also a team the account has left, which can no longer be opened).
 */
export function notificationSpace(redirectUrl: string | null | undefined, me: TeamMe | null): string | null {
  const owner = notificationTeamOwner(redirectUrl);
  if (!owner) return null;
  return !me || me.teams.some((team) => team.ownerId === owner) ? owner : null;
}

/**
 * Shown (and counted) in the space open in this tab: team X shows those of X, one's own space those without a team.
 * An account without a space of its own (an assistant only) sees the ones without a team in every space.
 */
export function shownInSpace(redirectUrl: string | null | undefined, current: string | null, me: TeamMe | null): boolean {
  const space = notificationSpace(redirectUrl, me);
  if (space === current) return true;
  return !!current && space === null && !!me && !me.ownSpace;
}

/**
 * The space to open before the page of a notification: its team, or one's own space for a notification without a
 * team opened in a team space (when the account has one). The current space when nothing has to change.
 */
export function notificationTargetSpace(redirectUrl: string | null | undefined, current: string | null,
                                        me: TeamMe | null): string | null {
  const space = notificationSpace(redirectUrl, me);
  if (space) return space;
  if (notificationTeamOwner(redirectUrl)) return current; // a team left: opened where the account is
  return current && me?.ownSpace ? null : current;
}

/** Unread notifications of each space ('' = one's own), for the space selector. */
export function unreadBySpace(items: { seen: boolean; redirectUrl?: string | null }[], me: TeamMe | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.seen) continue;
    const key = notificationSpace(item.redirectUrl, me) ?? '';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

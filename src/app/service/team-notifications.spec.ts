import { TeamMe } from './team-space.service';
import {
  notificationTargetSpace,
  notificationTeamOwner,
  shownInSpace,
  unreadBySpace,
  withoutTeamOwner,
} from './team-notifications';

/** Équipe 2026-12-29 (audit 10): each notification belongs to a space. */
describe('team notifications', () => {
  const team = (ownerId: string) => ({ ownerId, ownerName: ownerId, scope: 'ALL' as const, permissions: {} });
  const coach: TeamMe = { ownSpace: true, teams: [team('A'), team('B')] };
  const assistant: TeamMe = { ownSpace: false, teams: [team('A'), team('B')] };

  it('reads and removes teamOwner, wherever it is in the link', () => {
    expect(notificationTeamOwner('/chat?conversationId=c1&teamOwner=A')).toBe('A');
    expect(notificationTeamOwner('/clients?teamOwner=B')).toBe('B');
    expect(notificationTeamOwner('/clients')).toBeNull();
    expect(withoutTeamOwner('/chat?teamOwner=A&conversationId=c1')).toBe('/chat?conversationId=c1');
    expect(withoutTeamOwner('/clients?teamOwner=B')).toBe('/clients');
  });

  it('shows in a space only its notifications', () => {
    expect(shownInSpace('/x?teamOwner=A', 'A', coach)).toBeTrue();
    expect(shownInSpace('/x?teamOwner=B', 'A', coach)).toBeFalse();
    expect(shownInSpace('/x', 'A', coach)).toBeFalse();
    expect(shownInSpace('/x', null, coach)).toBeTrue();
    expect(shownInSpace('/x?teamOwner=A', null, coach)).toBeFalse();
  });

  it('an assistant without a space of his own sees the ones without a team in every space', () => {
    expect(shownInSpace('/x', 'A', assistant)).toBeTrue();
    expect(shownInSpace('/x', 'B', assistant)).toBeTrue();
    expect(shownInSpace('/x?teamOwner=B', 'A', assistant)).toBeFalse();
  });

  it('opens the right space first', () => {
    expect(notificationTargetSpace('/x?teamOwner=B', 'A', coach)).toBe('B');
    expect(notificationTargetSpace('/x?teamOwner=A', null, coach)).toBe('A');
    expect(notificationTargetSpace('/x', 'A', coach)).toBeNull();
    expect(notificationTargetSpace('/x', 'A', assistant)).toBe('A');
    // A team the account has left: it stays where it is.
    expect(notificationTargetSpace('/x?teamOwner=Z', 'A', coach)).toBe('A');
  });

  it('counts the unread ones of each space', () => {
    const counts = unreadBySpace([
      { seen: false, redirectUrl: '/x?teamOwner=A' },
      { seen: false, redirectUrl: '/y?teamOwner=A' },
      { seen: true, redirectUrl: '/z?teamOwner=B' },
      { seen: false, redirectUrl: '/w' },
    ], coach);
    expect(counts.get('A')).toBe(2);
    expect(counts.get('B')).toBeUndefined();
    expect(counts.get('')).toBe(1);
  });
});

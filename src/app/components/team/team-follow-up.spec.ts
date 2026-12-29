import { TeamFollowUpMember, TeamMember } from '../../service/team-api.service';
import { FollowUpChip, calendarDaysAgo, followUpLine, hasFollowUp, lastSeenText, waitingSinceText } from './team-follow-up';

/** Équipe 2026-12-29: the follow-up of each assistant on the head coach's team page (Karim, with Sami and Lina). */
describe('team follow-up', () => {
  // Local time: « today » and « yesterday » are the coach's own days.
  const now = new Date(2026, 11, 29, 15, 0);
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const data = (over: Partial<TeamFollowUpMember> = {}): TeamFollowUpMember => ({
    memberId: 'm1', userId: 'u1', clients: 12, lastSeenAt: hoursAgo(1), lastChannel: 'WEB',
    messagesWaiting: 2, oldestWaitingAt: hoursAgo(50), checkInsToReview: 1,
    adherenceRate: 78, adherenceDone: 7, adherencePlanned: 9, ...over,
  });
  const sami = (over: Partial<TeamMember> = {}): TeamMember => ({
    id: 'm1', ownerId: 'karim', userId: 'u1', email: 'sami@team.test', firstName: 'Sami', lastName: 'B', scope: 'ALL',
    assignedClientIds: [], status: 'ACTIVE', invitedAt: null, invitationExpiresAt: null, acceptedAt: null, suspendedAt: null,
    permissions: { TRAINING: 'EDIT', NUTRITION: 'EDIT', TRACKING: 'EDIT', CHAT: 'READ', NOTES: 'READ' }, ...over,
  });
  const chip = (chips: FollowUpChip[], kind: string) => chips.find((c) => c.kind === kind);
  const line = (over: Partial<TeamFollowUpMember> = {}, member: TeamMember = sami()) =>
    followUpLine(data(over), member, 28, now, () => '29 déc. 14:00').chips;

  it('counts calendar days in the coach\'s time', () => {
    expect(calendarDaysAgo(new Date(2026, 11, 29, 0, 5), now)).toBe(0);
    expect(calendarDaysAgo(new Date(2026, 11, 28, 23, 59), now)).toBe(1);
    expect(calendarDaysAgo(new Date(2026, 11, 26, 16, 0), now)).toBe(3);
    expect(calendarDaysAgo(new Date(2026, 11, 30, 9, 0), now)).toBe(0); // a clock ahead: today, never « in -1 days »
  });

  it('says when he was last seen, and where', () => {
    expect(lastSeenText(null, now).key).toBe('TEAM_FOLLOW_UP.SEEN_NEVER');
    expect(lastSeenText(new Date(2026, 11, 29, 8, 0), now).key).toBe('TEAM_FOLLOW_UP.SEEN_TODAY');
    expect(lastSeenText(new Date(2026, 11, 28, 22, 0), now).key).toBe('TEAM_FOLLOW_UP.SEEN_YESTERDAY');
    expect(lastSeenText(new Date(2026, 11, 26, 10, 0), now)).toEqual({ key: 'TEAM_FOLLOW_UP.SEEN_DAYS_AGO', params: { count: 3 } });

    const web = chip(line(), 'SEEN')!;
    expect(web.text.key).toBe('TEAM_FOLLOW_UP.SEEN_TODAY');
    expect(web.more?.key).toBe('TEAM_FOLLOW_UP.CHANNEL_WEB');
    expect(web.icon).toBe('monitor');
    expect(web.hint).toEqual({ key: 'TEAM_FOLLOW_UP.SEEN_HINT', params: { date: '29 déc. 14:00' } });
    expect(chip(line({ lastChannel: 'APP' }), 'SEEN')!.more?.key).toBe('TEAM_FOLLOW_UP.CHANNEL_APP');

    const never = chip(line({ lastSeenAt: null, lastChannel: null }), 'SEEN')!;
    expect(never.text.key).toBe('TEAM_FOLLOW_UP.SEEN_NEVER');
    expect(never.more).toBeNull();
    expect(never.warn).toBeFalse();
  });

  it('highlights a visit more than 7 days ago, not for a suspended assistant', () => {
    expect(chip(line({ lastSeenAt: new Date(2026, 11, 22, 9, 0).toISOString() }), 'SEEN')!.warn).toBeFalse(); // 7 days
    const old = { lastSeenAt: new Date(2026, 11, 21, 9, 0).toISOString() }; // 8 days
    expect(chip(line(old), 'SEEN')!.warn).toBeTrue();
    expect(chip(line(old, sami({ status: 'SUSPENDED' })), 'SEEN')!.warn).toBeFalse();
  });

  it('counts the clients, one or many', () => {
    expect(chip(line(), 'CLIENTS')!.text).toEqual({ key: 'TEAM_FOLLOW_UP.CLIENTS_MANY', params: { count: 12 } });
    expect(chip(line({ clients: 1 }), 'CLIENTS')!.text.key).toBe('TEAM_FOLLOW_UP.CLIENTS_ONE');
    expect(chip(line({ clients: 0 }), 'CLIENTS')!.text.key).toBe('TEAM_FOLLOW_UP.CLIENTS_NONE');
  });

  it('says since when a client waits, and highlights more than 24 h', () => {
    expect(waitingSinceText(new Date(now.getTime() - 20 * 60_000), now)).toEqual({ key: 'TEAM_FOLLOW_UP.SINCE_MINUTES', params: { count: 20 } });
    expect(waitingSinceText(new Date(now.getTime() - 10_000), now).params['count']).toBe(1);
    expect(waitingSinceText(new Date(hoursAgo(5)), now)).toEqual({ key: 'TEAM_FOLLOW_UP.SINCE_HOURS', params: { count: 5 } });
    expect(waitingSinceText(new Date(hoursAgo(30)), now)).toEqual({ key: 'TEAM_FOLLOW_UP.SINCE_DAYS_ONE', params: { count: 1 } });
    expect(waitingSinceText(new Date(hoursAgo(50)), now)).toEqual({ key: 'TEAM_FOLLOW_UP.SINCE_DAYS_MANY', params: { count: 2 } });

    const waiting = chip(line(), 'MESSAGES')!;
    expect(waiting.text).toEqual({ key: 'TEAM_FOLLOW_UP.MESSAGES_MANY', params: { count: 2 } });
    expect(waiting.more?.key).toBe('TEAM_FOLLOW_UP.SINCE_DAYS_MANY');
    expect(waiting.warn).toBeTrue();
    expect(chip(line({ messagesWaiting: 1, oldestWaitingAt: hoursAgo(3) }), 'MESSAGES')!.warn).toBeFalse();

    const none = chip(line({ messagesWaiting: 0, oldestWaitingAt: null }), 'MESSAGES')!;
    expect(none.text.key).toBe('TEAM_FOLLOW_UP.MESSAGES_NONE');
    expect(none.more).toBeNull();
    expect(none.warn).toBeFalse();
  });

  it('counts the questionnaires to review', () => {
    expect(chip(line(), 'CHECKINS')!.text.key).toBe('TEAM_FOLLOW_UP.CHECKINS_ONE');
    expect(chip(line({ checkInsToReview: 4 }), 'CHECKINS')!.text).toEqual({ key: 'TEAM_FOLLOW_UP.CHECKINS_MANY', params: { count: 4 } });
    expect(chip(line({ checkInsToReview: 0 }), 'CHECKINS')!.text.key).toBe('TEAM_FOLLOW_UP.CHECKINS_NONE');
  });

  it('shows the adherence, « — » when nothing was planned (never 0 %), highlighted under 50 %', () => {
    const shown = chip(line(), 'ADHERENCE')!;
    expect(shown.text).toEqual({ key: 'TEAM_FOLLOW_UP.ADHERENCE', params: { rate: 78 } });
    expect(shown.hint).toEqual({ key: 'TEAM_FOLLOW_UP.ADHERENCE_HINT', params: { done: 7, planned: 9, days: 28 } });
    expect(shown.warn).toBeFalse();

    const low = chip(line({ adherenceRate: 44.6, adherenceDone: 4, adherencePlanned: 9 }), 'ADHERENCE')!;
    expect(low.text.params['rate']).toBe(45);
    expect(low.warn).toBeTrue();
    expect(chip(line({ adherenceRate: 50 }), 'ADHERENCE')!.warn).toBeFalse();

    const nothingPlanned = chip(line({ adherenceRate: null, adherenceDone: 0, adherencePlanned: 0 }), 'ADHERENCE')!;
    expect(nothingPlanned.text.key).toBe('TEAM_FOLLOW_UP.ADHERENCE_EMPTY');
    expect(nothingPlanned.hint).toEqual({ key: 'TEAM_FOLLOW_UP.ADHERENCE_EMPTY_HINT', params: { days: 28 } });
    expect(nothingPlanned.warn).toBeFalse();
    // A 0 sent with nothing planned is not a 0 %.
    expect(chip(line({ adherenceRate: 0, adherenceDone: 0, adherencePlanned: 0 }), 'ADHERENCE')!.text.key).toBe('TEAM_FOLLOW_UP.ADHERENCE_EMPTY');
    // A real 0 %: workouts were planned and none done.
    expect(chip(line({ adherenceRate: 0, adherenceDone: 0, adherencePlanned: 3 }), 'ADHERENCE')!.text.params['rate']).toBe(0);
  });

  it('leaves out what his right « Aucun » hides', () => {
    const blind = sami({ permissions: { TRAINING: 'NONE', NUTRITION: 'EDIT', TRACKING: 'NONE', CHAT: 'NONE', NOTES: 'READ' } });
    const chips = line({ messagesWaiting: null, oldestWaitingAt: null, checkInsToReview: null, adherenceRate: null,
      adherenceDone: 0, adherencePlanned: 0 }, blind);
    expect(chips.map((c) => c.kind)).toEqual(['CLIENTS', 'SEEN']);
    // The server's null alone is enough for messages and questionnaires.
    expect(line({ messagesWaiting: null, checkInsToReview: null }).map((c) => c.kind)).toEqual(['CLIENTS', 'SEEN', 'ADHERENCE']);
  });

  it('uses 28 days when the server does not say the window', () => {
    const chips = followUpLine(data({ adherenceRate: null, adherencePlanned: 0 }), sami(), null, now).chips;
    expect(chip(chips, 'ADHERENCE')!.hint!.params['days']).toBe(28);
  });

  it('is shown for active and suspended members only', () => {
    expect(hasFollowUp(sami())).toBeTrue();
    expect(hasFollowUp(sami({ status: 'SUSPENDED' }))).toBeTrue();
    expect(hasFollowUp(sami({ status: 'INVITED' }))).toBeFalse();
    expect(hasFollowUp(sami({ status: 'REMOVED' }))).toBeFalse();
  });
});

import { of, throwError } from 'rxjs';
import { TeamActivityItem } from '../../service/team-api.service';
import { TeamHistoryComponent, historyPeople } from './team-history.component';

describe('TeamHistoryComponent (TEAM-16)', () => {
  const item = (change: Partial<TeamActivityItem> = {}): TeamActivityItem => ({
    id: 'a', at: '2026-11-29T10:00:00Z', actorId: 'sarah', actorName: 'Sarah', assistant: true, module: 'TRAINING',
    resource: 'WORKOUT_PLAN', action: 'UPDATED', targetId: 'p1', targetName: 'Prise de masse', clientId: 'c1',
    clientName: 'Amine', ...change,
  });

  it('writes a change with its action, and a team event with its member', () => {
    const history = new TeamHistoryComponent({} as any);
    expect(history.sentenceKey(item())).toBe('COACH_TEAM_ACTION_UPDATED');
    expect(history.sentenceKey(item({ resource: 'TEAM_MEMBER', action: 'INVITED' }))).toBe('COACH_TEAM_EVENT_INVITED');
    // Équipe 2026-12-29: an assistant who left the team himself.
    expect(history.sentenceKey(item({ resource: 'TEAM_MEMBER', action: 'LEFT' }))).toBe('COACH_TEAM_EVENT_LEFT');
    expect(history.moduleLabel('NUTRITION')).toBe('COACH_TEAM_MODULE_NUTRITION');
    expect(history.moduleLabel('CLIENTS')).toBe('COACH_TEAM_HISTORY_MODULE_CLIENTS');
    expect(history.moduleLabel('TEAM')).toBe('COACH_TEAM_MENU');
    expect(history.moduleLabel('OTHER')).toBeNull();
  });

  it('writes the date in the language of the app, Arabic with digits 0-9', () => {
    const at = '2026-11-29T10:05:00';
    expect(new TeamHistoryComponent({} as any, { currentLang: 'fr' } as any).when(at)).toContain('29 nov.');
    expect(new TeamHistoryComponent({} as any, { currentLang: 'en' } as any).when(at)).toContain('Nov 29');
    expect(new TeamHistoryComponent({} as any, { currentLang: 'ar' } as any).when(at)).toMatch(/29/);
    expect(new TeamHistoryComponent({} as any).when('not a date')).toBe('');
  });

  it('asks the server with the filters, then appends the next page', async () => {
    const asked: any[] = [];
    const api = {
      activity: (filter: any) => {
        asked.push(filter);
        return of({ items: [item({ id: `page-${filter.page}` })], page: filter.page, size: 30, total: 2 });
      },
    };
    const history = new TeamHistoryComponent(api as any);
    history.actorId = 'sarah';
    history.clientId = 'c1';

    await history.load(true);
    await history.load(false);

    expect(asked.map((f) => [f.page, f.actorId, f.clientId, f.module])).toEqual([[0, 'sarah', 'c1', null], [1, 'sarah', 'c1', null]]);
    expect(history.items.map((i) => i.id)).toEqual(['page-0', 'page-1']);
    expect(history.total).toBe(2);
  });

  it('opens on the client of the client page, and offers only members who have an account', () => {
    const history = new TeamHistoryComponent({ activity: () => of({ items: [], page: 0, size: 30, total: 0 }) } as any);
    history.initialClientId = 'c1';
    history.ngOnChanges({ initialClientId: { currentValue: 'c1' } as any });
    expect(history.clientId).toBe('c1');

    history.members = [{ userId: null } as any, { userId: 'sarah' } as any];
    expect(history.people.length).toBe(1);
  });

  // Équipe 2026-12-29: « Voir ce qu'a fait … » of the team page, and ?historyPerson=.
  it('opens on one person, with every client and module', () => {
    const asked: any[] = [];
    const history = new TeamHistoryComponent({ activity: (filter: any) => { asked.push(filter); return of({ items: [], page: 0, size: 30, total: 0 }); } } as any);
    history.initialActorId = 'sami';
    history.ngOnChanges({ initialActorId: { currentValue: 'sami' } as any });
    expect(history.actorId).toBe('sami');

    history.clientId = 'c1';
    history.module = 'NUTRITION';
    history.showPerson('lina');
    expect([history.actorId, history.clientId, history.module]).toEqual(['lina', null, null]);
    history.showPerson('lina'); // asked again even when already chosen
    expect(asked.map((f) => f.actorId)).toEqual(['sami', 'lina', 'lina']);
  });

  // Équipe 2026-12-29: an assistant removed from the team stays in the filter « who », marked as a former member.
  it('lists the members first, then the former members of the history, each once', () => {
    const members = [
      { userId: 'sarah', firstName: 'Sarah', lastName: 'B' } as any,
      { userId: null, firstName: 'Invited', lastName: 'Only' } as any,
    ];
    const seen = [
      { userId: 'sarah', firstName: 'Sarah', lastName: 'B', removed: false },
      { userId: 'sami', firstName: 'Sami', lastName: 'K', removed: true },
      { userId: 'sami', firstName: 'Sami', lastName: 'K', removed: true },
    ];
    expect(historyPeople(members, seen)).toEqual([
      { userId: 'sarah', firstName: 'Sarah', lastName: 'B', former: false },
      { userId: 'sami', firstName: 'Sami', lastName: 'K', former: true },
    ]);
    expect(historyPeople(members, null).map((p) => p.userId)).toEqual(['sarah']);
    expect(historyPeople(null, seen).map((p) => p.userId)).toEqual(['sarah', 'sami']);
  });

  it('reads the people of the history, and keeps the members when that fails', async () => {
    const page = of({ items: [], page: 0, size: 30, total: 0 });
    const members = [{ userId: 'sarah', firstName: 'Sarah', lastName: 'B' } as any];

    const history = new TeamHistoryComponent({
      activity: () => page,
      activityPeople: () => of([{ userId: 'sami', firstName: 'Sami', lastName: 'K', removed: true }]),
    } as any);
    history.members = members;
    await history.loadPeople();
    expect(history.people.map((p) => [p.userId, p.former])).toEqual([['sarah', false], ['sami', true]]);

    const failing = new TeamHistoryComponent({ activity: () => page, activityPeople: () => throwError(() => new Error('403')) } as any);
    failing.members = members;
    await failing.loadPeople();
    expect(failing.people.map((p) => p.userId)).toEqual(['sarah']);
  });
});

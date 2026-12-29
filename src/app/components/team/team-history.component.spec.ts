import { of } from 'rxjs';
import { TeamActivityItem } from '../../service/team-api.service';
import { TeamHistoryComponent } from './team-history.component';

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
});

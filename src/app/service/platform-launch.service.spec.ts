// Lancement officiel (2026-12-29) : les règles de date de la page admin et ce que voit un coach invité ensuite.
import { launchTarget } from './platform-launch.service';
import { invitedAfterLaunch, offeredDaysLeft, offeredLastDay } from '../models/coach-subscription-state.model';
import { AdminLaunchComponent } from '../components/admin/launch/admin-launch.component';

describe('Lancement officiel', () => {
  const plan = {
    endMode: 'SAME_DATE' as const,
    invitedLastDay: '2027-03-15',
    exceptions: [
      { userId: 'sami', mode: 'DATE' as const, lastDay: '2027-06-30' },
      { userId: 'leila', mode: 'KEEP' as const },
    ],
  };

  it('the same last day for all, the own date, and the exceptions (as the server)', () => {
    expect(launchTarget(plan, 'karim', '2027-04-30')).toBe('2027-03-15');
    expect(launchTarget(plan, 'karim', null)).toBe('2027-03-15');
    expect(launchTarget(plan, 'sami', null)).toBe('2027-06-30');
    expect(launchTarget(plan, 'leila', '2027-05-01')).toBe('2027-05-01');
    expect(launchTarget(plan, 'leila', null)).toBeNull();
    const own = { ...plan, endMode: 'KEEP_OWN' as const };
    expect(launchTarget(own, 'karim', '2027-04-30')).toBe('2027-04-30');
    expect(launchTarget(own, 'karim', null)).toBe('2027-03-15');
  });

  it('the last day of the offered access, the days left, only after the launch', () => {
    const state = { complimentary: true, invited: true, launched: true, complimentaryEndsAt: '2027-03-15T23:00:00Z', timeZone: 'Africa/Tunis' };
    expect(offeredLastDay(state)).toBe('2027-03-15');
    expect(offeredLastDay({ ...state, complimentaryEndsAt: null })).toBeNull();
    expect(offeredDaysLeft(state, new Date('2027-03-13T09:00:00Z'))).toBe(3);
    expect(offeredDaysLeft(state, new Date('2027-03-15T20:00:00Z'))).toBe(1);
    expect(offeredDaysLeft(state, new Date('2027-03-20T09:00:00Z'))).toBe(0);
    expect(invitedAfterLaunch(state)).toBeTrue();
    expect(invitedAfterLaunch({ ...state, launched: false })).toBeFalse();
    expect(invitedAfterLaunch({ ...state, invited: false })).toBeFalse();
  });

  it('admin table: an access ending before the launch day is not changed', () => {
    const page = Object.create(AdminLaunchComponent.prototype) as AdminLaunchComponent;
    Object.assign(page, {
      view: { plan: null, invited: [], today: '2026-12-29', signupOpen: false, siteOpen: false, freeMax: 3 },
      launchDate: '2027-03-01', endMode: 'SAME_DATE', invitedLastDay: '2027-03-15', openSignup: true, openSite: true,
      choices: { karim: { mode: 'RULE', lastDay: '2027-03-15' }, nour: { mode: 'RULE', lastDay: '2027-03-15' } },
    });
    const karim = { userId: 'karim', name: 'Karim', foundingCoach: false, testAccount: false, currentLastDay: '2027-01-31', activeClients: 9, willBeLimited: true };
    const nour = { ...karim, userId: 'nour', currentLastDay: '2027-04-30' };
    expect(page.endsBefore(karim)).toBeTrue();
    expect(page.after(karim)).toBe('2027-01-31');
    expect(page.limited(karim)).toBeFalse();
    expect(page.endsBefore(nour)).toBeFalse();
    expect(page.after(nour)).toBe('2027-03-15');
    expect(page.limited(nour)).toBeTrue();
  });
});

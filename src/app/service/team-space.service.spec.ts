import { TeamSpaceService } from './team-space.service';
import { coachSettingsCacheKey } from './coach-settings.service';

describe('TeamSpaceService: one space per tab (audit équipe 2026-12-24)', () => {
  afterEach(() => {
    localStorage.removeItem('yc.teamOwnerId');
    TeamSpaceService.resetTabForTests();
  });

  it('keeps the space read when the page loaded, even if another tab opens another space', () => {
    localStorage.removeItem('yc.teamOwnerId');
    TeamSpaceService.resetTabForTests();
    expect(TeamSpaceService.storedOwnerId()).toBeNull();

    // Another tab opens the team of coach-1.
    localStorage.setItem('yc.teamOwnerId', 'coach-1');

    expect(TeamSpaceService.storedOwnerId()).toBeNull();
    expect(TeamSpaceService.effectiveRoles(['ROLE_COACH'])).toEqual(['ROLE_COACH']);
  });

  it('a new page load reads the last space chosen', () => {
    localStorage.setItem('yc.teamOwnerId', 'coach-1');
    TeamSpaceService.resetTabForTests();
    expect(TeamSpaceService.storedOwnerId()).toBe('coach-1');
  });

  // Équipe 2026-12-29: a page of the new space never starts with the data of the previous one.
  it('forgets the lists this tab kept for another space, and keeps them in the same space', () => {
    const plans = 'yo-coach:nutrition-plans:mine|ALL|';
    try {
      sessionStorage.setItem('yc.tabSpace', '');
      sessionStorage.setItem(plans, '[{"id":"own-plan"}]');
      sessionStorage.setItem('yo-coach.calendar-place', '{"client":"own-client"}');
      sessionStorage.setItem('yc.test.kept', 'kept');

      TeamSpaceService.forgetOtherSpaceData(null);
      expect(sessionStorage.getItem(plans)).not.toBeNull();

      TeamSpaceService.forgetOtherSpaceData('coach-1');
      expect(sessionStorage.getItem(plans)).toBeNull();
      expect(sessionStorage.getItem('yo-coach.calendar-place')).toBeNull();
      expect(sessionStorage.getItem('yc.test.kept')).toBe('kept');
      expect(sessionStorage.getItem('yc.tabSpace')).toBe('coach-1');
    } finally {
      ['yc.tabSpace', plans, 'yo-coach.calendar-place', 'yc.test.kept'].forEach((key) => sessionStorage.removeItem(key));
    }
  });

  it('keeps the settings of each space apart in the browser', () => {
    expect(coachSettingsCacheKey(null)).toBe('coach-settings-config-cache');
    expect(coachSettingsCacheKey('coach-1')).toBe('coach-settings-config-cache:coach-1');
  });

  it('sign-out forgets the space of this tab', () => {
    localStorage.setItem('yc.teamOwnerId', 'coach-1');
    TeamSpaceService.resetTabForTests();
    TeamSpaceService.clear();
    expect(TeamSpaceService.storedOwnerId()).toBeNull();
  });
});

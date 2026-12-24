import { TeamSpaceService } from './team-space.service';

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

  it('sign-out forgets the space of this tab', () => {
    localStorage.setItem('yc.teamOwnerId', 'coach-1');
    TeamSpaceService.resetTabForTests();
    TeamSpaceService.clear();
    expect(TeamSpaceService.storedOwnerId()).toBeNull();
  });
});

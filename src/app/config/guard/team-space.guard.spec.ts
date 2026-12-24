import { teamPageOpen } from './team-space.guard';

describe('teamPageOpen (TEAM-10)', () => {
  // Nutrition not granted by the head coach.
  const canRead = (module: string) => module !== 'NUTRITION';

  it('closes the head coach\'s own pages', () => {
    for (const url of ['/team', '/subscription', '/billing/pay/12', '/websites/leads', '/configuration', '/referral',
      '/grow/contact-form', '/theme']) {
      expect(teamPageOpen(url, canRead)).withContext(url).toBeFalse();
    }
  });

  it('closes the pages of a module not granted, and keeps the others', () => {
    expect(teamPageOpen('/nutrition/plans', canRead)).toBeFalse();
    expect(teamPageOpen('/clients/client-nutrition?clientId=1', canRead)).toBeFalse();
    expect(teamPageOpen('/workout/program-library', canRead)).toBeTrue();
    expect(teamPageOpen('/forms', canRead)).toBeTrue();
    // 2026-12-24: an assistant who follows check-ins makes his own (it was closed, « Créer » sent him to the clients).
    expect(teamPageOpen('/forms/create-form', canRead)).toBeTrue();
    expect(teamPageOpen('/forms/create-form', () => false)).toBeFalse();
    expect(teamPageOpen('/clients', canRead)).toBeTrue();
    expect(teamPageOpen('/calendar#week', canRead)).toBeTrue();
  });

  it('reads the menu paths written without a leading slash', () => {
    expect(teamPageOpen('nutrition/plans', canRead)).toBeFalse();
    expect(teamPageOpen('clients', canRead)).toBeTrue();
  });
});

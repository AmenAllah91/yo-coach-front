import { of, throwError } from 'rxjs';
import { TeamJoinComponent } from './team-join.component';

/** Équipe 2026-12-29: an expired invitation link asks the head coach for a new one. */
describe('TeamJoinComponent: « Demander un nouveau lien »', () => {
  const route = { snapshot: { queryParamMap: { get: () => 'token-1' } } };
  const expired = { ownerName: 'Karim', email: 'sami@example.com', firstName: 'Sami', lastName: 'K', state: 'EXPIRED', accountExists: false };

  const page = async (askAgain: () => any) => {
    const api = { viewInvitation: () => of(expired), askAgain: jasmine.createSpy('askAgain').and.callFake(askAgain) };
    const join = new TeamJoinComponent(route as any, api as any, { isLoggedIn: () => false } as any, {} as any);
    await join.ngOnInit();
    return { join, api };
  };

  it('sends the request once, then says it was sent', async () => {
    const { join, api } = await page(() => of(null));
    expect(join.step).toBe('expired');
    await join.askAgain();
    await join.askAgain();
    expect(api.askAgain).toHaveBeenCalledOnceWith('token-1');
    expect(join.askState).toBe('sent');
    expect(join.owner).toBe('Karim');
  });

  it('says « too many » on 429, « failed » otherwise, and « not valid » for an unknown link', async () => {
    const tooMany = (await page(() => throwError(() => ({ status: 429 })))).join;
    await tooMany.askAgain();
    expect(tooMany.askState).toBe('tooMany');

    const failed = (await page(() => throwError(() => ({ status: 500 })))).join;
    await failed.askAgain();
    expect(failed.askState).toBe('failed');

    const unknown = (await page(() => throwError(() => ({ status: 404 })))).join;
    await unknown.askAgain();
    expect(unknown.step).toBe('notFound');
  });
});

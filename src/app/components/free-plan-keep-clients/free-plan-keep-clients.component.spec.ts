import { of, throwError } from 'rxjs';

import { FreePlanKeepClientsComponent } from './free-plan-keep-clients.component';
import { CoachSubscriptionState } from 'app/models/coach-subscription-state.model';

/** Test 15 (2026-12-19): « Continuer gratuitement »: the coach ticks at most the limit; the others are archived. */
describe('FreePlanKeepClientsComponent (test 15)', () => {
  const over: CoachSubscriptionState = {
    status: 'ACTIVE', freePlan: true, readOnly: true, brandingAllowed: false, freePlanOverLimit: true,
    maxActiveClients: 3, activeClients: 5, clientsToArchive: 2,
  };
  const clients = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, firstName: id.toUpperCase(), lastName: '', email: `${id}@x.tn` }));
  const demo = { id: 'demo', demo: true, firstName: 'Exemple', lastName: '', email: '' };

  function create(state: CoachSubscriptionState | null = over, keep = of({ archived: 2, kept: 3, maxClients: 3 }), answer = true) {
    sessionStorage.setItem('userId', 'coach');
    const clientService = jasmine.createSpyObj('ClientService', ['getActiveClientsForAssignment']);
    clientService.getActiveClientsForAssignment.and.returnValue(of([...clients, demo]));
    const billing = jasmine.createSpyObj('CoachBillingService', ['keepClientsOnFreePlan']);
    billing.keepClientsOnFreePlan.and.returnValue(keep);
    const states = { refresh: jasmine.createSpy('refresh').and.returnValue(of(state)) };
    const router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.returnValue(Promise.resolve(true));
    const confirmDialog = jasmine.createSpyObj('ConfirmDialogService', ['ask']);
    confirmDialog.ask.and.returnValue(Promise.resolve(answer));
    const c = new FreePlanKeepClientsComponent(clientService, billing, states as any, router, confirmDialog);
    c.ngOnInit();
    return { c, clientService, billing, states, router, confirmDialog };
  }

  it('lists the active clients without the demo client, and ticks at most the limit', () => {
    const { c, clientService } = create();
    expect(clientService.getActiveClientsForAssignment).toHaveBeenCalledWith('coach');
    expect(c.clients.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(c.overLimit).toBeTrue();
    expect(c.max).toBe(3);

    c.clients.forEach((x) => c.toggle(x));
    expect([...c.kept]).toEqual(['a', 'b', 'c']);
    expect(c.canTick(c.clients[3])).toBeFalse();
    expect(c.canTick(c.clients[0])).toBeTrue();
    expect(c.archivedCount).toBe(2);

    c.toggle(c.clients[1]);
    c.toggle(c.clients[4]);
    expect([...c.kept]).toEqual(['a', 'c', 'e']);
  });

  it('asks first, keeps the clients ticked, reads the state again and goes back to the clients', async () => {
    const { c, billing, states, router, confirmDialog } = create();
    c.toggle(c.clients[0]);
    c.toggle(c.clients[2]);

    await c.keep();

    expect(confirmDialog.ask).toHaveBeenCalledWith(jasmine.objectContaining({
      title: 'FREE_PLAN_KEEP_ASK_TITLE_MANY', text: 'FREE_PLAN_KEEP_ASK_TEXT', params: { archived: 3, kept: 2, total: 5 },
    }));
    expect(billing.keepClientsOnFreePlan).toHaveBeenCalledWith(['a', 'c'], false);
    expect(states.refresh).toHaveBeenCalledTimes(2);
    expect(router.navigate).toHaveBeenCalledWith(['/clients']);
    expect(c.saveError).toBeFalse();
  });

  it('audit 2026-12-25 (point 5): nothing ticked asks how many clients are archived, then confirms it to the server', async () => {
    const { c, billing, confirmDialog } = create();
    expect(c.archivesAll).toBeTrue();

    await c.keep();

    expect(confirmDialog.ask).toHaveBeenCalledWith(jasmine.objectContaining({
      title: 'FREE_PLAN_KEEP_ASK_TITLE_MANY', text: 'FREE_PLAN_KEEP_ASK_ALL_TEXT', params: { archived: 5, kept: 0, total: 5 },
    }));
    expect(billing.keepClientsOnFreePlan).toHaveBeenCalledWith([], true);
  });

  it('« Annuler » in the question archives nobody', async () => {
    const { c, billing, router } = create(over, undefined, false);
    await c.keep();
    c.toggle(c.clients[0]);
    await c.keep();

    expect(billing.keepClientsOnFreePlan).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(c.saving).toBeFalse();
  });

  it('a refusal of the server says so and leaves the page', async () => {
    const { c, router } = create(over, throwError(() => new Error('400')));
    c.toggle(c.clients[0]);
    await c.keep();
    expect(c.saveError).toBeTrue();
    expect(c.saving).toBeFalse();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('nothing to do within the limit; « Choose a plan » opens the payment screen', () => {
    const { c, router } = create({ ...over, readOnly: false, freePlanOverLimit: false });
    expect(c.overLimit).toBeFalse();
    c.choosePlan();
    expect(router.navigate).toHaveBeenCalledWith(['/subscription/checkout']);
  });
});

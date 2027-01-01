import { of, throwError } from 'rxjs';

import { AdminCoachInvitesComponent } from './admin-coach-invites.component';
import { CoachInvite } from 'app/service/coach-invites.service';

describe('AdminCoachInvitesComponent (personal invitations, 2026-12-13)', () => {
  let api: jasmine.SpyObj<any>;
  let billing: jasmine.SpyObj<any>;
  let confirm: jasmine.SpyObj<any>;
  let toast: jasmine.SpyObj<any>;
  let coaches: jasmine.SpyObj<any>;
  let component: AdminCoachInvitesComponent;
  const translate = { instant: (key: string, params?: object) => params ? `${key}:${JSON.stringify(params)}` : key } as any;
  const switches = { isOn: () => true } as any;

  const invite = (over: Partial<CoachInvite> = {}): CoachInvite => ({
    id: 'inv-1', code: 'YO-7KD3-QF2M', name: 'Sami', email: null, note: null, planId: 9, planName: 'Illimite',
    duration: 'DATE', amount: null, endDate: '2027-03-31', status: 'PENDING', createdBy: 'admin',
    createdAt: '2026-12-13T10:00:00Z', usedByUserId: null, usedByLogin: null, usedAt: null, grantStatus: null,
    cancelledAt: null, ...over,
  });

  beforeEach(() => {
    api = jasmine.createSpyObj('CoachInvitesService', ['list', 'create', 'cancel', 'ending']);
    api.list.and.returnValue(of([invite({ id: 'old', status: 'USED' })]));
    api.ending.and.returnValue(of([]));
    billing = jasmine.createSpyObj('AdminBillingService', ['plans']);
    billing.plans.and.returnValue(of([
      { id: 8, name: '10 clients', toUnits: 10, active: true },
      { id: 9, name: 'Illimite', toUnits: 2147483647, active: true },
      { id: 4, name: 'Old', toUnits: 50, active: true, archived: true },
    ]));
    confirm = jasmine.createSpyObj('ConfirmDialogService', ['ask']);
    toast = jasmine.createSpyObj('ToastService', ['show']);
    coaches = jasmine.createSpyObj('AdminCoachesService', ['detail']);
    component = new AdminCoachInvitesComponent(api, billing, switches, confirm, toast, translate, { back: () => undefined } as any, coaches);
    component.ngOnInit();
  });

  it('lists the invitations and offers the biggest plan first', () => {
    expect(component.items.length).toBe(1);
    expect(component.plans.map((p) => p.id)).toEqual([9, 8]);
    component.openNew();
    expect(component.form.planId).toBe('9');
  });

  it('makes a code for a tester and shows it to copy', () => {
    const created = invite();
    api.create.and.returnValue(of(created));
    component.openNew();
    component.form.name = ' Sami ';
    component.form.endDate = '2027-03-31';

    component.save();

    expect(api.create).toHaveBeenCalledOnceWith({
      name: 'Sami', email: null, note: null, planId: 9, duration: 'DATE', amount: null, endDate: '2027-03-31',
      foundingCoach: false, testAccount: false, fenkoCredits: null,
    });
    expect(component.lastCreated).toBe(created);
    expect(component.items[0]).toBe(created);
    expect(component.link(created)).toBe(`${window.location.origin}/register?invite=YO-7KD3-QF2M`);
    expect(component.period(created)).toBe('INVITE_PERIOD_DATE:{"count":0,"date":"31/03/2027"}');
  });

  it('sends the Founding Coach box when ticked', () => {
    api.create.and.returnValue(of(invite()));
    component.openNew();
    component.form.name = 'Sami';
    component.form.planId = '9';
    component.form.duration = 'INDEFINITE';
    component.form.foundingCoach = true;
    component.save();
    expect(api.create.calls.mostRecent().args[0].foundingCoach).toBeTrue();
  });

  describe('Fenko credits (2026-12-28)', () => {
    afterEach(() => sessionStorage.removeItem('roles'));

    const ready = () => {
      api.create.and.returnValue(of(invite({ fenkoCredits: 500 })));
      component.openNew();
      component.form.name = 'Sami';
      component.form.duration = 'INDEFINITE';
    };

    it('an administrator chooses how many credits the invitation gives', () => {
      sessionStorage.setItem('roles', JSON.stringify(['ROLE_ADMIN']));
      ready();
      expect(component.canGiveCredits).toBeTrue();
      expect(component.form.fenkoCredits).toBe(0);
      component.form.fenkoCredits = 500;

      component.save();

      expect(api.create.calls.mostRecent().args[0].fenkoCredits).toBe(500);
    });

    it('no credit chosen sends none', () => {
      sessionStorage.setItem('roles', JSON.stringify(['ROLE_ADMIN']));
      ready();
      component.form.fenkoCredits = null;
      expect(component.valid).toBeTrue();
      component.save();
      expect(api.create.calls.mostRecent().args[0].fenkoCredits).toBeNull();
    });

    it('a wrong number of credits blocks the invitation', () => {
      sessionStorage.setItem('roles', JSON.stringify(['ROLE_ADMIN']));
      ready();
      for (const wrong of [-1, 12.5, 10001]) {
        component.form.fenkoCredits = wrong;
        expect(component.creditsOk).withContext(String(wrong)).toBeFalse();
        expect(component.valid).withContext(String(wrong)).toBeFalse();
      }
      component.save();
      expect(api.create).not.toHaveBeenCalled();
    });

    it('the Support role never sends credits', () => {
      sessionStorage.setItem('roles', JSON.stringify(['ROLE_SUPPORT']));
      ready();
      expect(component.canGiveCredits).toBeFalse();
      component.form.fenkoCredits = 500;
      component.save();
      expect(api.create.calls.mostRecent().args[0].fenkoCredits).toBeNull();
    });
  });

  it('never sends an incomplete invitation', () => {
    component.openNew();
    component.form.name = 'Sami';
    component.form.duration = 'MONTHS';
    component.form.amount = 0;
    expect(component.valid).toBeFalse();
    component.save();
    expect(api.create).not.toHaveBeenCalled();
    expect(component.formError).toBe('INVITE_ERR_FORM');
  });

  it('keeps the form open with a message when the server says no', () => {
    api.create.and.returnValue(throwError(() => ({ status: 400 })));
    component.openNew();
    component.form.name = 'Sami';
    component.form.duration = 'INDEFINITE';
    component.save();
    expect(component.formOpen).toBeTrue();
    expect(component.formError).toBe('INVITE_ERR_SAVE');
  });

  it('cancels a code not used yet after confirmation', async () => {
    component.items = [invite()];
    confirm.ask.and.returnValue(Promise.resolve(true));
    api.cancel.and.returnValue(of(invite({ status: 'CANCELLED' })));

    await component.cancelInvite(component.items[0]);

    expect(api.cancel).toHaveBeenCalledOnceWith('inv-1');
    expect(component.items[0].status).toBe('CANCELLED');
  });

  // 2027-01-01: the coaches already signed up want to share their card.
  it('opens the card of a code already used with the badge the coach really has', () => {
    coaches.detail.and.returnValue(of({ id: 'u-seif', foundingCoach: true }));
    const used = invite({ status: 'USED', usedByUserId: 'u-seif', usedByLogin: 'seif', foundingCoach: false });

    component.openCard(used);

    expect(component.cardInvite).toBe(used);
    expect(coaches.detail).toHaveBeenCalledOnceWith('u-seif');
    expect(component.cardFounding).toBeTrue();

    component.closeCard();
    expect(component.cardInvite).toBeNull();
    expect(component.cardFounding).toBeNull();
  });

  it('keeps the code box when the coach cannot be read, and never asks for a code not used', () => {
    coaches.detail.and.returnValue(throwError(() => ({ status: 500 })));
    component.openCard(invite({ status: 'USED', usedByUserId: 'u-may' }));
    expect(component.cardFounding).toBeNull();

    coaches.detail.calls.reset();
    component.openCard(invite());
    expect(coaches.detail).not.toHaveBeenCalled();
    expect(component.cardFounding).toBeNull();
  });
});

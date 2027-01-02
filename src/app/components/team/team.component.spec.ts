import { of, throwError } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { TeamApiService } from '../../service/team-api.service';
import { TeamComponent } from './team.component';

/** « Peut modifier la bibliothèque » (2026-12-24): « Non » at the start, sent with the access. */
describe('TeamComponent: the library box', () => {
  let api: any;
  let page: TeamComponent;
  let confirm: jasmine.Spy;
  const member = (over = {}) => ({ id: 'm1', email: 'sami@team.test', firstName: 'Sami', lastName: null, scope: 'ALL', assignedClientIds: [],
    permissions: { TRAINING: 'EDIT' }, status: 'ACTIVE', ...over }) as any;

  beforeEach(() => {
    api = jasmine.createSpyObj('TeamApiService', ['invite', 'update', 'team']);
    api.invite.and.returnValue(of(member()));
    api.update.and.returnValue(of(member()));
    api.team.and.returnValue(of({ members: [], seats: { used: 1, limit: null } }));
    confirm = jasmine.createSpy('ask').and.returnValue(Promise.resolve(true));
    TestBed.configureTestingModule({ providers: [{ provide: ConfirmDialogService, useValue: { ask: confirm } }] });
    page = TestBed.runInInjectionContext(() => new TeamComponent(api, {} as any, {} as any, { instant: (key: string) => key } as any, {} as any, {} as any));
  });

  it('an invitation starts on « Non »', async () => {
    page.openInvite();
    expect(page.draft!.libraryEdit).toBeFalse();
    page.draft!.email = 'sami@team.test';
    await page.save();
    expect(api.invite.calls.mostRecent().args[0].libraryEdit).toBeFalse();
  });

  it('an assistant from before (no value) is on « Non »; « Oui » is sent', async () => {
    page.openEdit(member());
    expect(page.draft!.libraryEdit).toBeFalse();
    page.draft!.libraryEdit = true;
    await page.save();
    expect(api.update.calls.mostRecent().args[1].libraryEdit).toBeTrue();
    page.openEdit(member({ libraryEdit: true }));
    expect(page.draft!.libraryEdit).toBeTrue();
  });

  it('asked only of somebody who writes in a module that has a library', () => {
    page.openInvite();
    expect(page.asksLibrary(page.draft!)).toBeTrue();
    page.draft!.permissions = { TRAINING: 'READ', NUTRITION: 'NONE', TRACKING: 'READ', PHOTOS: 'EDIT', CHAT: 'EDIT', NOTES: 'EDIT' };
    expect(page.asksLibrary(page.draft!)).toBeFalse();
  });
});

/** Équipe 2026-12-29 (audit 11): the invite form. */
describe('TeamComponent: the invite form', () => {
  let api: any;
  let page: TeamComponent;
  let confirm: jasmine.Spy;

  beforeEach(() => {
    api = jasmine.createSpyObj('TeamApiService', ['invite', 'team']);
    api.invite.and.returnValue(of({}));
    api.team.and.returnValue(of({ members: [], seats: { used: 1, limit: null } }));
    confirm = jasmine.createSpy('ask').and.returnValue(Promise.resolve(false));
    TestBed.configureTestingModule({ providers: [{ provide: ConfirmDialogService, useValue: { ask: confirm } }] });
    page = TestBed.runInInjectionContext(() => new TeamComponent(api, {} as any, {} as any, { instant: (key: string) => key } as any, {} as any, {} as any));
  });

  it('starts with notes and messages in « Lecture », the rest in « Modification »', () => {
    page.openInvite();
    expect(page.draft!.permissions).toEqual({ TRAINING: 'EDIT', NUTRITION: 'EDIT', TRACKING: 'EDIT', PHOTOS: 'EDIT', CHAT: 'READ', NOTES: 'READ' });
  });

  it('asks before inviting with « Clients assignés » and no client', async () => {
    page.openInvite();
    page.draft!.email = 'sami@team.test';
    expect(page.noClientChosen(page.draft!)).toBeTrue();
    await page.save();
    expect(confirm).toHaveBeenCalled();
    expect(api.invite).not.toHaveBeenCalled();
    page.draft!.assignedClientIds = ['c1'];
    confirm.calls.reset();
    await page.save();
    expect(confirm).not.toHaveBeenCalled();
    expect(api.invite).toHaveBeenCalled();
  });

  it('Escape closes an untouched form, and asks when something was typed', async () => {
    page.openInvite();
    await page.requestCloseDraft();
    expect(page.draft).toBeNull();
    page.openInvite();
    page.draft!.email = 'sami@';
    await page.requestCloseDraft();
    expect(confirm).toHaveBeenCalled();
    expect(page.draft).not.toBeNull();
  });
});

/** Audit équipe 2026-12-28: an invitation past its date is « Expirée », not pending; « Renvoyer » stays. */
describe('TeamComponent: expired invitations', () => {
  let page: TeamComponent;
  const invited = (expiresAt: string | null) => ({ id: 'm1', email: 'sami@team.test', status: 'INVITED',
    invitationExpiresAt: expiresAt, permissions: {}, assignedClientIds: [] }) as any;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: ConfirmDialogService, useValue: {} }] });
    page = TestBed.runInInjectionContext(() => new TeamComponent({} as any, {} as any, {} as any, { instant: (key: string) => key } as any, {} as any, {} as any));
  });

  it('past its date: « Expirée », and no longer counted as waiting', () => {
    const past = invited(new Date(Date.now() - 60_000).toISOString());
    const future = invited(new Date(Date.now() + 86_400_000).toISOString());
    page.team = { members: [past, { ...future, id: 'm2' }], seats: { used: 1, limit: null } };
    expect(page.statusOf(past)).toBe('EXPIRED');
    expect(page.statusOf(future)).toBe('INVITED');
    expect(page.invitedCount).toBe(1);
  });

  it('without a date, or once accepted, never expired', () => {
    expect(page.isExpired(invited(null))).toBeFalse();
    expect(page.isExpired({ ...invited('2020-01-01T00:00:00Z'), status: 'ACTIVE' })).toBeFalse();
  });
});

/** Équipe 2026-12-29: the follow-up of each assistant, read with the team and after each change, never in the way. */
describe('TeamComponent: follow-up of each assistant', () => {
  let api: any;
  let page: TeamComponent;
  const member = (id: string, status: string, over = {}) => ({ id, userId: `u-${id}`, email: `${id}@team.test`, firstName: id,
    lastName: '', scope: 'ALL', assignedClientIds: [], permissions: { TRAINING: 'EDIT', TRACKING: 'EDIT', CHAT: 'READ' }, status,
    ...over }) as any;
  const follow = (memberId: string, over = {}) => ({ memberId, userId: `u-${memberId}`, clients: 12, lastSeenAt: new Date().toISOString(),
    lastChannel: 'APP', messagesWaiting: 0, oldestWaitingAt: null, checkInsToReview: 1, adherenceRate: 78, adherenceDone: 7,
    adherencePlanned: 9, ...over });
  const team = { members: [member('sami', 'ACTIVE'), member('lina', 'SUSPENDED'), member('nour', 'INVITED', { userId: null })],
    seats: { used: 3, limit: null } };
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    api = jasmine.createSpyObj('TeamApiService', ['team', 'followUp', 'suspend']);
    api.team.and.returnValue(of(team));
    api.followUp.and.returnValue(of({ days: 28, members: [follow('sami'), follow('lina'), follow('nour'), follow('gone')] }));
    api.suspend.and.returnValue(of({}));
    TestBed.configureTestingModule({ providers: [{ provide: ConfirmDialogService, useValue: { ask: () => Promise.resolve(true) } }] });
    page = TestBed.runInInjectionContext(() => new TeamComponent(api, {} as any, {} as any, { instant: (key: string) => key } as any, {} as any, {} as any));
  });

  it('reads it with the team, and shows it for active and suspended members, matched by member id', async () => {
    await page.run(of(undefined));
    await settle();
    expect(api.followUp).toHaveBeenCalled();
    const [sami, lina, nour] = team.members;
    expect(page.followUpOf(sami)!.chips.map((c) => c.kind)).toEqual(['CLIENTS', 'SEEN', 'MESSAGES', 'CHECKINS', 'ADHERENCE']);
    expect(page.followUpOf(lina)).not.toBeNull();
    expect(page.followUpOf(nour)).toBeNull(); // an invitation: nothing
    // Same line between two readings of the template (no flicker).
    expect(page.followUpOf(sami)).toBe(page.followUpOf(sami));
  });

  it('is read again after a change of the team', async () => {
    await page.run(of(undefined));
    await page.suspend(team.members[0]);
    await settle();
    expect(api.followUp).toHaveBeenCalledTimes(2);
  });

  it('when it fails, the page works as before: no line, no message', async () => {
    api.followUp.and.returnValue(throwError(() => ({ status: 500 })));
    await page.run(of(undefined));
    await settle();
    expect(page.team).toEqual(team as any);
    expect(page.followUpOf(team.members[0])).toBeNull();
    expect(page.error).toBe('');
  });

  it('a member missing from the follow-up has no line', async () => {
    api.followUp.and.returnValue(of({ days: 28, members: [follow('lina')] }));
    await page.run(of(undefined));
    await settle();
    expect(page.followUpOf(team.members[0])).toBeNull();
    expect(page.followUpOf(team.members[1])).not.toBeNull();
  });

  it('« Voir ce qu\'a fait … » opens the history on that person', () => {
    const showPerson = jasmine.createSpy('showPerson');
    (page as any).history = { showPerson };
    page.showWork(team.members[0]);
    expect(showPerson).toHaveBeenCalledWith('u-sami');
    expect(page.firstNameOf(team.members[0])).toBe('sami');
    expect(page.firstNameOf(member('x', 'ACTIVE', { firstName: '  ', lastName: 'Ben' }))).toBe('Ben');
  });

  it('asks GET /api/team/follow-up quietly (no toast, no loader)', () => {
    const http = { get: jasmine.createSpy('get').and.returnValue(of({ days: 28, members: [] })) };
    new TeamApiService(http as any).followUp();
    const [url, options] = http.get.calls.mostRecent().args;
    expect(url).toMatch(/\/api\/team\/follow-up$/);
    expect(options.headers['X-Skip-Toast']).toBe('1');
    expect(options.headers['X-Skip-Loader']).toBe('1');
  });
});

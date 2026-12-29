import { Subject, of, throwError } from 'rxjs';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ToastrModule } from 'ngx-toastr';
import { ChatService } from 'app/service/chat.service';
import { ChatUnreadService } from 'app/service/chat-unread.service';

import { ProfilClientComponent } from './profil-client.component';

/** The client profile opens with the app's real services, the server left unanswered (2026-12-03: was missing its setup). */
describe('ProfilClientComponent', () => {
  let component: ProfilClientComponent;
  let fixture: ComponentFixture<ProfilClientComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfilClientComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons), ToastrModule.forRoot()],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideNoopAnimations(),
        // The chat opens a websocket with the signed-in user: not needed to open the page.
        { provide: ChatService, useValue: jasmine.createSpyObj('ChatService', ['openPanelWithClient']) },
        // The unread messages of the badge on « Envoyer un message » (2026-12-29): none here.
        { provide: ChatUnreadService, useValue: { unreadCounts$: of(new Map<string, number>()) } },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(ProfilClientComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => TestBed.inject(HttpTestingController).match(() => true));

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  /** 2026-12-03: the « Planifiés » cards are gone; their end, reminder and « stop » live in the automatic send window. */
  it('the automatic send window shows its end and reminder, and can stop it', () => {
    component.selectedSchedule = {
      id: 's1', kind: 'PLANNED', formId: 'f1', formTitle: 'Bilan hebdo', dueAt: '2026-12-08T08:00:00',
      createdAt: '2026-11-01T08:00:00', stopAt: null, reminderEnabled: true, reminderTime: '07:30:00',
      schedule: { frequency: 'WEEKLY', time: '08:00', daysOfWeek: ['MONDAY'] },
    } as any;
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('SCHED.NO_END');
    expect(el.textContent).toContain('SCHED.REMINDER_AT');

    el.querySelector<HTMLButtonElement>('.btn-stop-schedule')!.click();
    fixture.detectChanges();

    expect(component.confirmScheduledDeleteOpen).toBeTrue();
    expect(el.querySelector('.pc-confirm-modal')).not.toBeNull();
  });

  /** 2026-12-08: a missed check-in can be reminded, and any unanswered one withdrawn from its row, without opening it. */
  it('unanswered rows offer « Relancer » (late or missed) and « Retirer »', () => {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
    const row = (id: string, formName: string, dueAt: string) =>
      ({ id, formId: 'f-' + id, formName, ownerId: 'coach', assigneeId: 'c1', status: 'ASSIGNED', assignedAt: day(-25), dueAt }) as any;
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', { PROFILE_CHECKINS: { WITHDRAW_WHAT: '« {{title}} », envoyé le {{date}}' } }, true);
    translate.use('fr');
    const c: any = component;
    Object.assign(c, {
      profileLoading: false, client: { id: 'c1', firstName: 'Sara', lastName: 'Ben Ali' },
      activeTab: 'checkins', openedTabs: new Set(['checkins']), submissionsLoaded: true, assignedLoaded: true, allSubmissions: [], showMissed: true,
      assignedAssignments: [row('late', 'Bilan retard', day(-2)), row('due', 'Bilan à venir', day(3)), row('gone', 'Bilan manqué', day(-20))],
    });
    c.groupAssigned();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rowOf = (title: string) => Array.from(el.querySelectorAll<HTMLElement>('.ck-item'))
      .find(r => r.querySelector('.ck-item__title')?.textContent?.trim() === title)!;

    expect(rowOf('Bilan retard').querySelector('.ck-nudge')).not.toBeNull();
    expect(rowOf('Bilan manqué').querySelector('.ck-nudge')).not.toBeNull();
    expect(rowOf('Bilan à venir').querySelector('.ck-nudge')).toBeNull();
    ['Bilan retard', 'Bilan à venir', 'Bilan manqué'].forEach(t => expect(rowOf(t).querySelector('.ck-withdraw')).not.toBeNull());

    // « Retirer » on the row asks first, naming the check-in, and does not open it.
    rowOf('Bilan à venir').querySelector<HTMLButtonElement>('.ck-withdraw')!.click();
    fixture.detectChanges();
    expect(c.withdrawTarget?.id).toBe('due');
    expect(c.checkinDetailOpen).toBeFalse();
    expect(el.querySelector('.pc-confirm-what')?.textContent).toContain('Bilan à venir');
    c.closeWithdraw();

    // A missed check-in opened on the right can be reminded too.
    c.selectCheckin('gone');
    fixture.detectChanges();
    expect(el.querySelector('.ck-pane__actions .ck-nudge')).not.toBeNull();
    expect(el.querySelector('.ck-pane__actions .ck-withdraw')).not.toBeNull();
  });

  /** 2026-12-08: « Changer la date » on a waiting check-in; « Demander une correction » and « Remettre à relire » on answered ones. */
  it('the chosen check-in offers the actions that fit it', () => {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
    const row = (id: string, status: string, extra: any = {}) =>
      ({ id, formId: 'f-' + id, formName: 'Bilan ' + id, ownerId: 'coach', assigneeId: 'c1', status, assignedAt: day(-5), ...extra }) as any;
    const c: any = component;
    Object.assign(c, {
      profileLoading: false, client: { id: 'c1', firstName: 'Sara', lastName: 'Ben Ali' },
      activeTab: 'checkins', openedTabs: new Set(['checkins']), submissionsLoaded: true, assignedLoaded: true,
      allSubmissions: [row('new', 'SUBMITTED', { submittedAt: day(-1) }), row('done', 'REVIEWED', { submittedAt: day(-8), reviewedAt: day(-7) })],
      assignedAssignments: [row('wait', 'OPENED', { dueAt: day(2), correctionRequestedAt: day(0), correctionNote: 'La photo de profil' })],
    });
    c.groupAssigned();
    const el = fixture.nativeElement as HTMLElement;
    const actions = () => Array.from(el.querySelectorAll('.ck-pane__actions .ck-action')).map(b => b.textContent!.trim());

    c.selectCheckin('wait');
    fixture.detectChanges();
    expect(actions()).toEqual(['PROFILE_CHECKINS.CHANGE_DATE']);
    expect(el.querySelector('.ck-correction')?.textContent).toContain('La photo de profil');
    el.querySelector<HTMLButtonElement>('.ck-pane__actions .ck-action')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.ck-edit input[type=date]')).not.toBeNull();

    c.selectCheckin('new');
    fixture.detectChanges();
    expect(el.querySelector('.ck-edit')).toBeNull();
    expect(actions()).toEqual(['PROFILE_CHECKINS.ASK_CORRECTION']);
    el.querySelector<HTMLButtonElement>('.ck-pane__actions .ck-action')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.ck-edit textarea')).not.toBeNull();

    c.selectCheckin('done');
    fixture.detectChanges();
    expect(actions()).toEqual(['PROFILE_CHECKINS.ASK_CORRECTION', 'PROFILE_CHECKINS.UNREVIEW']);
  });
});

/** What the coach reads in the profile, checked on the getters alone (the page needs the whole app to be created). */
describe('ProfilClientComponent (names and dates shown)', () => {
  const getter = (name: string) => Object.getOwnPropertyDescriptor(ProfilClientComponent.prototype, name)!.get!;

  it('shows the client name with a capital on each word, the client data unchanged', () => {
    const client = { firstName: 'khalil', lastName: "arfaoui-ben o'neil" };
    expect(getter('fullName').call({ client })).toBe("Khalil Arfaoui-Ben O'Neil");
    expect(client.firstName).toBe('khalil');
    expect(getter('fullName').call({ client: { firstName: 'Anna', lastName: 'McDonald' } })).toBe('Anna McDonald');
    expect(getter('fullName').call({ client: undefined })).toBe('');
  });

  it('the next automatic send shows its year when it is not this one', () => {
    const year = new Date().getFullYear();
    const sendDate = ProfilClientComponent.prototype.plannedSendDate;
    const next = sendDate.call({ currentLang: 'fr' }, { dueAt: `${year + 1}-07-20T09:00:00` } as any);
    expect(next).toContain(String(year + 1));
    const soon = sendDate.call({ currentLang: 'fr' }, { dueAt: `${year}-06-15T09:00:00` } as any);
    expect(soon).not.toContain(String(year));
  });
});

/**
 * 2026-12-24: another client never shows the previous one's file, an answer for a client already left is dropped, and a
 * program created to be assigned is assigned once only. Checked on the component's own logic.
 */
describe('ProfilClientComponent (changing client, errors, assign after create)', () => {
  function page(extra: Record<string, unknown> = {}): any {
    const c: any = Object.create(ProfilClientComponent.prototype);
    Object.assign(c, {
      clientId: 'c2', userid: 'coach', activeTab: 'dashboard', seededClientId: 'c1',
      client: { id: 'c1', firstName: 'Ancien', lastName: 'Client' },
      profileLoading: false, clientLoadError: false, openedTabs: new Set(),
      programSchedule: { prefetchOverviews: () => {} },
      profileCache: { snapshot: () => null, isFresh: () => false, forget: () => {} },
      toastService: jasmine.createSpyObj('ToastService', ['show', 'success', 'error']),
      translate: { instant: (key: string) => key, currentLang: 'fr' },
      destroy$: new Subject<void>(),
      ...extra,
    });
    return c;
  }

  function silenceLoads(c: any): void {
    for (const name of ['loadHeaderOverviews', 'loadBodyMeasurements', 'loadDashboardPrograms', 'loadTabData', 'prefetchCheckins', 'loadSheet', 'loadGlance']) {
      spyOn(c, name);
    }
  }

  it('opening another client with nothing known about them does not keep the previous identity', () => {
    const c = page();
    silenceLoads(c);
    spyOn(c, 'getClientById');

    c.loadClientData();

    expect(c.client).toBeUndefined();
    expect(c.profileLoading).toBeTrue();
    expect(c.getClientById).toHaveBeenCalledWith('c2', false);
  });

  it('a client chosen in the list keeps its identity while it is read', () => {
    const c = page({ seededClientId: 'c2', client: { id: 'c2', firstName: 'Julie' } });
    silenceLoads(c);
    spyOn(c, 'getClientById');

    c.loadClientData();

    expect(c.client.id).toBe('c2');
    expect(c.profileLoading).toBeFalse();
  });

  it('a client that cannot be read shows « Impossible de charger ce client », and « Réessayer » reads it again', () => {
    const answer = new Subject<any>();
    const c = page({ client: undefined, profileCache: { snapshot: () => null, isFresh: () => false, forget: jasmine.createSpy('forget'), load: () => answer } });
    c.getClientById('c2');
    answer.error({ status: 500 });

    expect(c.clientLoadError).toBeTrue();
    expect(c.client).toBeUndefined();
    expect(c.profileLoading).toBeFalse();

    const load = spyOn(c, 'loadClientData');
    c.retryClientLoad();
    expect(c.clientLoadError).toBeFalse();
    expect(c.profileCache.forget).toHaveBeenCalledWith('client', 'c2');
    expect(load).toHaveBeenCalled();
  });

  it('a failed answer for a client already left changes nothing', () => {
    const answer = new Subject<any>();
    const c = page({ client: { id: 'c2', firstName: 'Julie' }, profileCache: { load: () => answer } });
    c.getClientById('c1');
    answer.error({ status: 500 });

    expect(c.clientLoadError).toBeFalse();
    expect(c.client.id).toBe('c2');
  });

  it('the received check-ins failing for a previous client do not touch the new list', () => {
    const answer = new Subject<any>();
    const c = page({
      clientId: 'c1', allSubmissions: [], submissionsLoaded: false,
      assignmentsApi: { pageOwnerAssignmentsByAssigneeIdStatuses: () => answer },
      SUBMISSIONS_FETCH_SIZE: 200, SUBMISSIONS_MAX_EXTRA_PAGES: 4,
    });
    c.loadSubmissionsPage();
    c.clientId = 'c2';
    answer.error({ status: 500 });

    expect(c.submissionsError).toBeFalsy();
    expect(c.submissionsLoaded).toBeFalse();
  });

  it('the check-ins stay « loading » until both lists are read, and a failed one offers « Réessayer »', () => {
    const received = new Subject<any>();
    const waiting = new Subject<any>();
    const c = page({
      clientId: 'c1', allSubmissions: [], assignedAssignments: [], submissionForms: [], submissionFormFilter: '',
      SUBMISSIONS_FETCH_SIZE: 200, SUBMISSIONS_MAX_EXTRA_PAGES: 4, MISSED_AFTER_DAYS: 7,
      assignmentsApi: {
        pageOwnerAssignmentsByAssigneeIdStatuses: (_p: number, _s: number, sortBy: string) => (sortBy === 'submittedAt' ? received : waiting),
      },
    });
    spyOn(c, 'chooseDefaultCheckin');
    spyOn(c, 'attachFormNames').and.returnValue(Promise.resolve());
    c.loadSubmissionsPage();
    c.loadAssignedPage();

    received.next({ content: [], totalPages: 1 });
    received.complete();
    expect(c.loadingAssignments).toBeTrue();

    waiting.error({ status: 500 });
    expect(c.loadingAssignments).toBeFalse();
    expect(c.checkinsLoadError).toBeTrue();
    expect(c.assignedLoaded).toBeTrue();

    const reload = spyOn(c, 'loadAssignedPage');
    const reloadReceived = spyOn(c, 'loadSubmissionsPage');
    c.retryCheckins();
    expect(reload).toHaveBeenCalled();
    expect(reloadReceived).not.toHaveBeenCalled();
    expect(c.assignedLoaded).toBeFalse();
  });

  it('leaving the page stops what still runs for it', () => {
    const c = page();
    let stopped = false;
    c.destroy$.subscribe({ complete: () => (stopped = true) });
    c.ngOnDestroy();
    expect(stopped).toBeTrue();
  });

  it('a program to assign is read once, then taken out of the history (F5 / Retour do not assign it again)', () => {
    const before = history.state;
    history.replaceState({ navigationId: 7, assignAfterCreate: { type: 'workout', item: { id: 'w1' } } }, '');
    try {
      const c = page();
      c.takePendingAssignAfterCreate();
      expect(c.pendingCreatedWorkoutToAssign).toEqual({ id: 'w1' });
      expect(history.state.assignAfterCreate).toBeUndefined();
      expect(history.state.navigationId).toBe(7);

      const again = page();
      again.takePendingAssignAfterCreate();
      expect(again.pendingCreatedWorkoutToAssign).toBeUndefined();
    } finally {
      history.replaceState(before, '');
    }
  });

  it('an automatic assignment that fails tells the coach', () => {
    const c = page({
      client: { id: 'c2', firstName: 'Julie' },
      pendingCreatedWorkoutToAssign: { id: 'w1', startDate: '2026-12-24', workoutDays: [{ workoutSessions: [{ exercises: [{ id: 'e1' }] }] }] },
      workoutService: { assignWorkout: () => throwError(() => ({ status: 500 })) },
    });
    spyOn(console, 'error');
    c.assignPendingCreatedWorkoutIfNeeded();
    expect(c.toastService.error).toHaveBeenCalledWith(jasmine.stringContaining('n’a pas pu être assigné'));
  });

  /* 2026-12-24: « 2026-12-24 » is that day for the coach (it was the day before in Canada / the USA). */
  it('reads a day without hour as that day here', () => {
    const c = page();
    const day: Date = c.safeDate('2026-12-24');
    expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2026, 11, 24]);
    expect(c.getProgramDateRange({ startDate: '2026-12-24' })).toBe('À partir du 24/12/2026');
    expect(c.getProgramDateRange({})).toBe('Sans dates');
  });

  it('a program assigned without a start starts today here (not the UTC day, the day before after midnight in Tunisia)', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 24, 0, 30));
    try {
      let sent: any = null;
      const c = page({
        client: { id: 'c2', firstName: 'Julie' },
        pendingCreatedWorkoutToAssign: { id: 'w1', workoutDays: [{ workoutSessions: [{ exercises: [{ id: 'e1' }] }] }, {}, {}] },
        workoutService: { assignWorkout: (_id: string, item: any) => { sent = item; return new Subject<void>(); } },
      });
      c.assignPendingCreatedWorkoutIfNeeded();
      expect(sent.startDate).toBe('2026-12-24');
      expect(sent.endDate).toBe('2026-12-26');
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('the window to delete a scheduled check-in names it, and says it when the delete fails', () => {
    const c = page({
      formsApi: { deleteClientScheduleItem: () => throwError(() => ({ status: 500 })) },
      assignmentsApi: { hardDelete: () => throwError(() => ({ status: 500 })) },
    });
    spyOn(console, 'error');
    c.openDeleteScheduled({ id: 's1', kind: 'PLANNED', formTitle: 'Bilan hebdo', dueAt: '2026-12-28T08:00:00' });
    expect(c.scheduledDeleteTitle).toBe('Supprimer le questionnaire « Bilan hebdo » ?');

    c.confirmScheduledDelete();
    expect(c.confirmScheduledDeleteOpen).toBeTrue();
    expect(c.deletingScheduled).toBeFalse();
    expect(c.scheduledDeleteError).toContain('La suppression a échoué');

    c.closeScheduledDelete();
    expect(c.scheduledDeleteError).toBeNull();
  });
});

/**
 * Fiche client lot B (2026-12-29): « Blessures et limites » on top of the profile (the coach's text, else the signup
 * answer), the pinned notes, the profile corrected by the coach, the client's language for the preview.
 */
describe('ProfilClientComponent (fiche d\'identité, lot B)', () => {
  function page(extra: Record<string, unknown> = {}): any {
    const sheets: Record<string, Subject<any>> = {};
    const c: any = Object.create(ProfilClientComponent.prototype);
    Object.assign(c, {
      clientId: 'c1',
      client: { id: 'c1', clientStatus: 'ACTIVE', firstName: 'Sara', targetWeight: 70 },
      clientSheets: {
        sheet: jasmine.createSpy('sheet').and.callFake((id: string) => (sheets['sheet:' + id] = new Subject<any>())),
        setLimits: jasmine.createSpy('setLimits').and.callFake((id: string) => (sheets['limits:' + id] = new Subject<any>())),
      },
      clientNotesApi: { notes: jasmine.createSpy('notes').and.returnValue(of([])) },
      teamSpace: { canRead: () => true, canEdit: () => true, isTeamSpace: () => false },
      profileCache: { forget: jasmine.createSpy('forget') },
      toastService: jasmine.createSpyObj('ToastService', ['error']),
      translate: { instant: (key: string) => key, currentLang: 'fr' },
      destroy$: new Subject<void>(),
      ...extra,
    });
    return { c, sheets };
  }

  const sheetOf = (text: string | null, fromSignup = false, language: string | null = 'fr') => ({
    coachingSince: '2026-03-14', timeZone: 'Africa/Tunis', language,
    limits: text ? { text, updatedAt: null, authorName: null, fromSignup } : null,
  });

  it('shows the injuries read for this client, never an answer for the previous one', () => {
    const { c, sheets } = page();
    c.loadSheet();
    c.clientId = 'c2';
    c.loadSheet();
    sheets['sheet:c1'].next(sheetOf('Genou gauche'));
    expect(c.sheet).toBeNull();
    sheets['sheet:c2'].next(sheetOf('Dos', true));
    expect(c.limitsText).toBe('Dos');
    expect(c.limitsFromSignup).toBeTrue();
  });

  it('the coach writes the injuries; an empty text clears them for good', () => {
    const { c, sheets } = page();
    c.sheet = sheetOf('Genou', true);
    c.startLimitsEdit();
    expect(c.limitsDraft).toBe('Genou');
    c.limitsDraft = '  Genou gauche opéré, pas de sauts ';
    c.saveLimits();
    expect(c.clientSheets.setLimits).toHaveBeenCalledWith('c1', 'Genou gauche opéré, pas de sauts');
    sheets['limits:c1'].next({ text: 'Genou gauche opéré, pas de sauts', updatedAt: '2026-12-29T10:00:00Z', authorName: null, fromSignup: false });
    expect(c.limitsEditing).toBeFalse();
    expect(c.limitsText).toBe('Genou gauche opéré, pas de sauts');
    expect(c.limitsFromSignup).toBeFalse();

    c.startLimitsEdit();
    c.limitsDraft = '';
    c.saveLimits();
    sheets['limits:c1'].next({ text: null, updatedAt: '2026-12-29T11:00:00Z', authorName: null, fromSignup: false });
    expect(c.sheet.limits).toBeNull();
    expect(c.sheet.coachingSince).toBe('2026-03-14');
  });

  it('a failed save keeps the text being written and says so', () => {
    const { c, sheets } = page();
    c.sheet = sheetOf(null);
    c.startLimitsEdit();
    c.limitsDraft = 'Épaule';
    c.saveLimits();
    sheets['limits:c1'].error({ status: 500 });
    expect(c.limitsEditing).toBeTrue();
    expect(c.limitsDraft).toBe('Épaule');
    expect(c.toastService.error).toHaveBeenCalledWith('CLIENT_LIMITS_SAVE_ERROR');
  });

  it('nothing to write for an archived client or an assistant in « Lecture »', () => {
    const archived = page({ client: { id: 'c1', clientStatus: 'ARCHIVED' } }).c;
    expect(archived.canEditLimits).toBeFalse();
    const reader = page({ teamSpace: { canRead: () => true, canEdit: () => false, isTeamSpace: () => true } }).c;
    expect(reader.canEditLimits).toBeFalse();
    expect(reader.canEditProfile).toBeFalse();
    archived.startLimitsEdit();
    expect(archived.limitsEditing).toBeFalsy();
  });

  it('the profile fields: the head coach only, for an active client that is not the example one', () => {
    expect(page().c.canEditProfile).toBeTrue();
    expect(page({ client: { id: 'c1', clientStatus: 'ACTIVE', demo: true } }).c.canEditProfile).toBeFalse();
    expect(page({ client: { id: 'c1', clientStatus: 'ACTIVE', formerClient: true } }).c.canEditProfile).toBeFalse();
  });

  it('the pinned notes follow the notes card', () => {
    const { c } = page();
    c.onNotesChanged([{ id: 'a', pinned: true }, { id: 'b' }, { id: 'c', pinned: true }]);
    expect(c.pinnedNotes.map((n: any) => n.id)).toEqual(['a', 'c']);
  });

  it('a corrected profile shows at once and is read again next time', () => {
    const { c } = page();
    c.onProfileSaved({ targetWeight: 65, mainObjectives: ['LOSE_WEIGHT'], mainObjective: 'LOSE_WEIGHT', phoneNumber: null, birthDate: '1990-04-12' });
    expect(c.client.targetWeight).toBe(65);
    expect(c.client.firstName).toBe('Sara');
    expect(c.profileCache.forget).toHaveBeenCalledWith('client', 'c1');
  });

  it('the preview speaks the client\'s language, read from the sheet', () => {
    const { c } = page();
    c.sheet = sheetOf(null, false, 'ar');
    expect(c.clientPreviewLanguage.text).toBe('العربية');
    c.sheet = null;
    expect(c.clientPreviewLanguage.text).toBe('Français');
  });

  it('« aujourd\'hui » is the client\'s day, in their time zone (M4)', () => {
    const { c } = page();
    c.sheet = null;
    const coach = new Date();
    expect(c.clientToday().getTime()).toBe(new Date(coach.getFullYear(), coach.getMonth(), coach.getDate()).getTime());
    c.sheet = { timeZone: 'Pacific/Kiritimati' };
    const ahead = c.clientToday().getTime();
    c.sheet = { timeZone: 'Pacific/Pago_Pago' };
    const behind = c.clientToday().getTime();
    expect(Math.round((ahead - behind) / 86_400_000)).toBeGreaterThanOrEqual(1);
    c.sheet = { timeZone: 'Not/AZone' };
    expect(c.clientToday().getHours()).toBe(0);
    // The server's own reading of the client's day comes first (as in the app).
    c.headerWorkout = { today: '2027-01-02' };
    expect(c.clientToday().getTime()).toBe(new Date(2027, 0, 2).getTime());
  });

  it('the AI program is asked with the client\'s injuries', () => {
    const open = jasmine.createSpy('open');
    const { c } = page({ workoutAi: { open }, closeClientWorkoutCreateModal: () => {}, clientWorkoutStartDate: '' });
    c.sheet = sheetOf('Genou gauche : pas de sauts');
    c.openClientWorkoutAi();
    expect(open.calls.mostRecent().args[0].injuryOther).toBe('Genou gauche : pas de sauts');
  });
});

/**
 * Fiche client lot C (2026-12-29): 4 figures under the name, as in the client list, and why the client is
 * « à surveiller », each reason with its button.
 */
describe('ProfilClientComponent (en-tête en un coup d\'œil, lot C)', () => {
  function page(extra: Record<string, unknown> = {}): any {
    const answers: Record<string, Subject<any>> = {};
    const c: any = Object.create(ProfilClientComponent.prototype);
    Object.assign(c, {
      clientId: 'c1',
      client: { id: 'c1', clientStatus: 'ACTIVE', firstName: 'Sara' },
      coachDashboard: {
        getClientGlance: jasmine.createSpy('getClientGlance').and.callFake((id: string) => (answers[id] = new Subject<any>())),
      },
      teamSpace: { canRead: () => true, canEdit: () => true, isTeamSpace: () => false },
      translate: { instant: (key: string, p?: any) => (p ? key + ' ' + JSON.stringify(p) : key), currentLang: 'fr' },
      destroy$: new Subject<void>(),
      ...extra,
    });
    return { c, answers };
  }

  const glance = (more: Record<string, unknown> = {}) => ({
    clientId: 'c1', lastActivity: new Date().toISOString(), done: 3, planned: 4, rate: 75, previousRate: 40,
    toReview: 0, nextCheckInAt: null, paymentState: null, paidUntil: null,
    noProgram: false, expiredProgram: false, inactive: false, inactiveDays: null, overdueCheckIns: 0, lowAdherence: false,
    ...more,
  });

  it('shows this client\'s figures, never an answer for the previous one', () => {
    const { c, answers } = page();
    c.loadGlance();
    c.clientId = 'c2';
    c.loadGlance();
    answers['c1'].next(glance());
    expect(c.glance).toBeNull();
    answers['c2'].next(glance({ clientId: 'c2' }));
    expect(c.glance.clientId).toBe('c2');
    expect(c.listLastActivityAt).toBeTruthy();
  });

  it('the adherence has its colour and its arrow against the 4 weeks before', () => {
    const { c } = page();
    c.glance = glance();
    expect(c.glanceAdherenceShown).toBeTrue();
    expect(c.glanceAdherenceLevel).toBe('good');
    expect(c.glanceTrend).toBe('up');
    c.glance = glance({ planned: null, rate: null });
    expect(c.glanceAdherenceShown).toBeFalse();
  });

  it('says what waits in the questionnaires, otherwise the next send', () => {
    const { c } = page();
    c.glance = glance({ toReview: 2 });
    expect(c.glanceCheckinsLabel).toContain('CLIENT_GLANCE_TO_REVIEW_MANY');
    c.glance = glance({ toReview: 0, nextCheckInAt: '2027-01-04T07:00:00Z' });
    expect(c.glanceCheckinsLabel).toContain('CLIENT_GLANCE_NEXT_SEND');
    c.glance = glance({ toReview: 0 });
    expect(c.glanceCheckinsLabel).toBe('CLIENT_GLANCE_NONE_PLANNED');
  });

  it('the payment says until when it is paid, or that it ended', () => {
    const { c } = page();
    c.glance = glance({ paymentState: 'PAID', paidUntil: '2027-01-10' });
    expect(c.glancePaymentLabel).toContain('CLIENT_GLANCE_PAID_UNTIL');
    c.glance = glance({ paymentState: 'EXPIRED', paidUntil: '2026-12-10' });
    expect(c.glancePaymentLabel).toContain('CLIENT_GLANCE_PAID_ENDED');
  });

  it('each reason to watch has its button: assign, write, see the questionnaires', () => {
    const { c, answers } = page();
    c.openAssignProgramModal = jasmine.createSpy('assign');
    c.openChatPanel = jasmine.createSpy('chat');
    c.setTab = jasmine.createSpy('setTab');
    c.loadGlance();
    answers['c1'].next(glance({ expiredProgram: true, overdueCheckIns: 1, lowAdherence: true }));
    expect(c.glanceReasons.map((r: any) => r.key)).toEqual(
      ['CLIENT_WATCH_CHECKIN_LATE_ONE', 'CLIENT_WATCH_PROGRAM_ENDED', 'CLIENT_WATCH_LOW_ADHERENCE']);
    c.glanceReasons.forEach((reason: any) => c.glanceAct(reason));
    expect(c.setTab).toHaveBeenCalledWith('checkins');
    expect(c.openAssignProgramModal).toHaveBeenCalledWith('WORKOUT');
    expect(c.openChatPanel).toHaveBeenCalled();
  });

  it('an assistant without the messages sees the reason without « Écrire »', () => {
    const { c } = page({ teamSpace: { canRead: (m: string) => m !== 'CHAT', canEdit: () => false, isTeamSpace: () => true } });
    const write = { key: 'CLIENT_WATCH_LOW_ADHERENCE', action: 'message', actionKey: 'CLIENT_GLANCE_ACT_WRITE' };
    expect(c.glanceActionOpen(write)).toBeFalse();
    expect(c.glanceActionOpen({ key: 'CLIENT_WATCH_NO_PROGRAM', action: 'assign', actionKey: 'x' })).toBeFalse();
  });

  it('an archived client has no reason to watch', () => {
    const { c, answers } = page({ client: { id: 'c1', clientStatus: 'ARCHIVED' } });
    Object.defineProperty(c, 'clientArchived', { get: () => true });
    c.loadGlance();
    answers['c1'].next(glance({ noProgram: true }));
    expect(c.glanceReasons).toEqual([]);
  });
});

import { fakeAsync, tick } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { FormAssignment } from '../../forms/services/assignments-api.service';
import { ProfilClientComponent } from './profil-client.component';

/**
 * The profile's « Check-ins » tab (2026-12-03): one list (late, waiting, to review, reviewed), the chosen one read beside
 * it. Checked on the component's own logic (the page needs the whole app to be created).
 */
describe('ProfilClientComponent check-ins list', () => {
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
  const a = (id: string, status: FormAssignment['status'], extra: Partial<FormAssignment> = {}): FormAssignment =>
    ({ id, formId: 'f1', formName: 'Bilan', ownerId: 'coach', assigneeId: 'c1', status, ...extra }) as FormAssignment;

  function page(): ProfilClientComponent {
    const c: any = Object.create(ProfilClientComponent.prototype);
    Object.assign(c, {
      clientId: 'c1', activeTab: 'checkins', submissionFormFilter: '', checkinFilter: 'all', reviewedShown: 10,
      selectedCheckinKey: null, checkinDetailOpen: false, linkedCheckin: null, signupAnswers: null,
      submissionsLoaded: true, assignedLoaded: true, MISSED_AFTER_DAYS: 7,
      allSubmissions: [
        a('r-new', 'SUBMITTED', { submittedAt: day(-1) }),
        a('ok-1', 'REVIEWED', { submittedAt: day(-8) }),
        a('r-old', 'SUBMITTED', { submittedAt: day(-15) }),
      ],
      assignedAssignments: [],
    });
    c.assignedAssignments = [a('late', 'ASSIGNED', { dueAt: day(-2) }), a('due', 'OPENED', { dueAt: day(3) }), a('gone', 'ASSIGNED', { dueAt: day(-20) })];
    c.groupAssigned();
    return c as ProfilClientComponent;
  }

  it('lists late, waiting, to review then reviewed; the missed ones apart', () => {
    const c = page();
    expect(c.checkinItems.map(i => `${i.kind}:${i.key}`)).toEqual(['late:late', 'due:due', 'to_review:r-new', 'to_review:r-old', 'reviewed:ok-1']);
    expect(c.missedItems.map(i => i.key)).toEqual(['gone']);
    expect(c.pendingSubmissionsCount).toBe(2);
    expect(c.lateCount).toBe(1);
  });

  it('the chips show only what to review, or only what is late', () => {
    const c = page();
    c.setCheckinFilter('to_review');
    expect(c.checkinItems.map(i => i.key)).toEqual(['r-new', 'r-old']);
    c.setCheckinFilter('late');
    expect(c.checkinItems.map(i => i.key)).toEqual(['late']);
    c.setCheckinFilter('late');
    expect(c.checkinFilter).toBe('all');
  });

  it('opens on the first to review, else the newest one received', () => {
    const c = page();
    (c as any).chooseDefaultCheckin();
    expect(c.selectedCheckinKey).toBe('r-new');

    const reviewedOnly = page();
    reviewedOnly.allSubmissions = [a('ok-1', 'REVIEWED', { submittedAt: day(-8) })];
    (reviewedOnly as any).chooseDefaultCheckin();
    expect(reviewedOnly.selectedCheckinKey).toBe('ok-1');
  });

  it('after « Relu, suivant », the next one to review is shown and the list follows', () => {
    const c = page();
    c.selectedCheckinKey = 'r-new';
    expect(c.nextToReview?.id).toBe('r-old');

    c.onCheckinReviewed({ updated: a('r-new', 'REVIEWED', { submittedAt: day(-1), coachFeedback: 'Bravo' }), goNext: true });

    expect(c.selectedCheckinKey).toBe('r-old');
    expect(c.pendingSubmissionsCount).toBe(1);
    expect(c.allSubmissions.find(x => x.id === 'r-new')?.coachFeedback).toBe('Bravo');
  });

  it('a check-in from a link that is in no list is still shown', () => {
    const c = page();
    const old = a('elsewhere', 'REVIEWED', { submittedAt: day(-90) });
    c.showCheckin(old);
    expect(c.selectedCheckinKey).toBe('elsewhere');
    expect(c.selectedCheckin?.id).toBe('elsewhere');
    expect(c.checkinDetailOpen).toBeTrue();
  });

  it('keeps the oldest reviewed ones behind « Voir plus »', () => {
    const c = page();
    c.allSubmissions = Array.from({ length: 13 }, (_, i) => a(`ok-${i}`, 'REVIEWED', { submittedAt: day(-i - 1) }));
    expect(c.checkinItems.filter(i => i.kind === 'reviewed').length).toBe(10);
    expect(c.hiddenReviewedCount).toBe(3);
    c.showMoreReviewed();
    expect(c.hiddenReviewedCount).toBe(0);
  });
});

/**
 * A check-in sent by mistake (2026-12-08): « Annuler l'envoi » right after sending, and the withdraw window naming the
 * check-in withdrawn from its row.
 */
describe('ProfilClientComponent check-in sent by mistake', () => {
  const a = (id: string, extra: Partial<FormAssignment> = {}): FormAssignment =>
    ({ id, formId: 'f1', formName: 'Bilan', ownerId: 'coach', assigneeId: 'c1', status: 'ASSIGNED', ...extra }) as FormAssignment;

  function page() {
    const c: any = Object.create(ProfilClientComponent.prototype);
    const toastService = jasmine.createSpyObj('ToastService', ['show', 'success', 'error']);
    const assignmentsApi = jasmine.createSpyObj('AssignmentsApiService', ['cancel', 'bulkCancel']);
    assignmentsApi.cancel.and.returnValue(of(undefined));
    assignmentsApi.bulkCancel.and.returnValue(of({}));
    Object.assign(c, {
      clientId: 'c1', selectedCheckinKey: null, checkinDetailOpen: false, withdrawTarget: null,
      toastService, assignmentsApi,
      translate: { instant: (key: string, params?: any) => (params ? `${key} ${JSON.stringify(params)}` : key), currentLang: 'fr' },
    });
    spyOn(c, 'loadAssignedPage');
    return { c, toastService, assignmentsApi };
  }

  it('after sending now, offers to undo it; undoing withdraws the check-in', () => {
    const { c, toastService, assignmentsApi } = page();
    c.selectedCheckinKey = 'new-1';
    c.checkinDetailOpen = true;

    c.offerUndoSend([a('new-1')], 'Bilan hebdo');

    expect(toastService.show).toHaveBeenCalledTimes(1);
    const toast = toastService.show.calls.mostRecent().args[0];
    expect(toast.title).toContain('PROFILE_CHECKINS.SENT_NOW');
    expect(toast.title).toContain('Bilan hebdo');
    expect(toast.actions.length).toBe(1);

    toast.actions[0].run();

    expect(assignmentsApi.cancel).toHaveBeenCalledWith('new-1');
    expect(toastService.success).toHaveBeenCalledWith('PROFILE_CHECKINS.SEND_UNDONE');
    expect(c.selectedCheckinKey).toBeNull();
    expect(c.checkinDetailOpen).toBeFalse();
    expect(c.loadAssignedPage).toHaveBeenCalled();
  });

  it('a send planned for later has nothing to undo yet', () => {
    const { c, toastService } = page();
    c.offerUndoSend([], 'Bilan hebdo');
    c.offerUndoSend(undefined, 'Bilan hebdo');
    expect(toastService.show).not.toHaveBeenCalled();
  });

  it('undoing after leaving for another client withdraws it without touching the new list', () => {
    const { c, assignmentsApi } = page();
    c.offerUndoSend([a('x-1'), a('x-2')], 'Bilan');
    const toast = (c.toastService.show as jasmine.Spy).calls.mostRecent().args[0];
    c.clientId = 'other';

    toast.actions[0].run();

    expect(assignmentsApi.bulkCancel).toHaveBeenCalledWith(['x-1', 'x-2']);
    expect(c.loadAssignedPage).not.toHaveBeenCalled();
  });

  it('the withdraw window names the check-in and its day, short (2026-12-29)', () => {
    const { c } = page();
    c.client = { firstName: 'Sami', lastName: 'Ben Ali' };
    c.withdrawTarget = a('w-1', { formName: 'Bilan hebdo', assignedAt: '2026-12-08T09:00:00Z' });
    expect(c.withdrawTitle).toContain('CHECKIN_REMOVE.WITHDRAW_TITLE');
    expect(c.withdrawTitle).toContain('Bilan hebdo');
    expect(c.withdrawText).toContain('CHECKIN_REMOVE.WITHDRAW_TEXT ');
    expect(c.withdrawText).toContain('"client":"Sami"');
    expect(c.withdrawText).toContain('8');
    expect(c.withdrawText).not.toContain('jamais');

    // « Tout retirer »: the count in the title, the client in the text.
    c.withdrawTarget = 'missed';
    Object.defineProperty(c, 'withdrawableMissed', { value: [a('x-1'), a('x-2')] });
    expect(c.withdrawTitle).toContain('PROFILE_CHECKINS.WITHDRAW_ALL_TITLE');
    expect(c.withdrawText).toContain('CHECKIN_REMOVE.WITHDRAW_ALL_TEXT');
  });

  it('« Arrêter les envois » for a send that comes back, « Arrêter l\'envoi » for a single one (2026-12-29)', () => {
    const { c } = page();
    c.client = { firstName: 'Sami' };
    const series = { id: 'p1', kind: 'PLANNED', formTitle: 'Bilan', source: 'FORM_SCHEDULE', schedule: { frequency: 'WEEKLY' } };
    const once = { id: 'p2', kind: 'PLANNED', formTitle: 'Bilan', source: 'ONE_TIME', dueAt: '2026-12-12T07:00:00Z' };
    expect(c.stopActionKey(series)).toBe('CHECKIN_REMOVE.STOP');
    expect(c.stopActionKey(once)).toBe('CHECKIN_REMOVE.STOP_ONCE');
    expect(c.stopActionKey({ id: 'a1', kind: 'ASSIGNED' })).toBe('CHECKIN_REMOVE.WITHDRAW');

    c.selectedScheduledToDelete = series;
    expect(c.scheduledDeleteTitle).toContain('CHECKIN_REMOVE.STOP_TITLE');
    expect(c.scheduledDeleteText).toContain('CHECKIN_REMOVE.STOP_TEXT');
    c.selectedScheduledToDelete = once;
    expect(c.scheduledDeleteTitle).toContain('CHECKIN_REMOVE.STOP_ONCE_TITLE');
    expect(c.scheduledDeleteText).toContain('CHECKIN_REMOVE.STOP_ONCE_TEXT');
    expect(c.scheduledDeleteText).toContain('12');
  });
});

/**
 * 2026-12-08: the tab read in the background, and on the chosen check-in: change its date, ask for a correction, put it
 * back to review.
 */
describe('ProfilClientComponent check-in actions', () => {
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
  const a = (id: string, status: FormAssignment['status'], extra: Partial<FormAssignment> = {}): FormAssignment =>
    ({ id, formId: 'f1', formName: 'Bilan', ownerId: 'coach', assigneeId: 'c1', status, ...extra }) as FormAssignment;

  function page() {
    const c: any = Object.create(ProfilClientComponent.prototype);
    const toastService = jasmine.createSpyObj('ToastService', ['show', 'success', 'error']);
    const assignmentsApi = jasmine.createSpyObj('AssignmentsApiService', ['changeDueDate', 'requestCorrection', 'unreview']);
    Object.assign(c, {
      clientId: 'c1', activeTab: 'overview', submissionFormFilter: '', checkinFilter: 'all', reviewedShown: 10,
      selectedCheckinKey: null, checkinDetailOpen: false, linkedCheckin: null, signupAnswers: null,
      submissionsLoaded: true, assignedLoaded: true, checkinsLoaded: false, openedTabs: new Set(['overview']),
      checkinEdit: null, checkinEditDate: '', checkinEditNote: '', checkinEditBusy: false,
      allSubmissions: [a('r1', 'SUBMITTED', { submittedAt: day(-1) }), a('ok1', 'REVIEWED', { submittedAt: day(-8), reviewedAt: day(-7), coachFeedback: 'Bravo' })],
      assignedAssignments: [a('late', 'ASSIGNED', { dueAt: day(-2) })],
      toastService, assignmentsApi, destroy$: new Subject<void>(),
      teamSpace: { canRead: () => true },
      translate: { instant: (key: string, params?: any) => (params ? `${key} ${JSON.stringify(params)}` : key), currentLang: 'fr' },
    });
    c.groupAssigned();
    return { c, toastService, assignmentsApi };
  }

  it('reads the check-ins in the background shortly after the profile opens', fakeAsync(() => {
    const { c } = page();
    const load = spyOn(c, 'loadClientAssignments');
    c.prefetchCheckins();
    expect(load).not.toHaveBeenCalled();
    tick(400);
    expect(load).toHaveBeenCalledTimes(1);
    expect(c.isTabOpened('checkins')).toBeTrue();

    // Opening the tab afterwards reads nothing again.
    c.loadTabData('checkins');
    expect(load).toHaveBeenCalledTimes(1);
  }));

  it('does not read them for a team member who cannot see the check-ins', fakeAsync(() => {
    const { c } = page();
    c.teamSpace = { canRead: () => false };
    const load = spyOn(c, 'loadClientAssignments');
    c.prefetchCheckins();
    tick(1000);
    expect(load).not.toHaveBeenCalled();
  }));

  it('a late check-in given a new date in three days is waiting again', () => {
    const { c, assignmentsApi, toastService } = page();
    const later = day(3);
    assignmentsApi.changeDueDate.and.returnValue(of({ ...a('late', 'ASSIGNED'), dueAt: later }));
    c.openDateEdit(c.assignedAssignments[0]);
    expect(c.checkinEdit).toBe('date');
    expect(c.checkinEditDate >= c.todayInput).toBeTrue();

    c.saveDueDate(c.assignedAssignments[0]);

    expect(assignmentsApi.changeDueDate).toHaveBeenCalledWith('late', c.checkinEditDate);
    expect(c.lateCount).toBe(0);
    expect(c.checkinItems.find((i: any) => i.key === 'late').kind).toBe('due');
    expect(c.checkinEdit).toBeNull();
    expect(toastService.success).toHaveBeenCalledWith('PROFILE_CHECKINS.DATE_SAVED');
  });

  it('a date in the past is not sent', () => {
    const { c, assignmentsApi } = page();
    c.checkinEdit = 'date';
    c.checkinEditDate = '2020-01-01';
    c.saveDueDate(c.assignedAssignments[0]);
    expect(assignmentsApi.changeDueDate).not.toHaveBeenCalled();
  });

  it('an answered check-in sent back to correct waits for the client, still chosen, « À corriger »', () => {
    const { c, assignmentsApi, toastService } = page();
    c.selectedCheckinKey = 'r1';
    assignmentsApi.requestCorrection.and.returnValue(of(a('r1', 'ASSIGNED', {
      formName: null as any, submittedAt: null, dueAt: day(3), correctionRequestedAt: day(0), correctionNote: 'La photo',
    })));
    c.openCorrectionEdit();
    c.checkinEditNote = '  La photo ';

    c.sendCorrectionRequest(c.selectedCheckin);

    expect(assignmentsApi.requestCorrection).toHaveBeenCalledWith('r1', 'La photo');
    expect(c.pendingSubmissionsCount).toBe(0);
    expect(c.selectedCheckin.status).toBe('ASSIGNED');
    expect(c.selectedCheckin.formName).toBe('Bilan');
    const row = c.checkinItems.find((i: any) => i.key === 'r1');
    expect(row.kind).toBe('due');
    expect(c.checkinItemStatus(row)).toBe('PROFILE_CHECKINS.CHIP_TO_FIX');
    expect(c.correctionLine(c.selectedCheckin)).toContain('PROFILE_CHECKINS.CORRECTION_ASKED');
    expect(toastService.success).toHaveBeenCalledWith('PROFILE_CHECKINS.CORRECTION_SENT');
  });

  it('a reviewed check-in put back to review keeps its comment', () => {
    const { c, assignmentsApi } = page();
    assignmentsApi.unreview.and.returnValue(of(a('ok1', 'SUBMITTED')));
    c.unreviewCheckin(c.allSubmissions[1]);
    const back = c.allSubmissions.find((x: FormAssignment) => x.id === 'ok1');
    expect(back.status).toBe('SUBMITTED');
    expect(back.reviewedAt).toBeNull();
    expect(back.coachFeedback).toBe('Bravo');
    expect(c.pendingSubmissionsCount).toBe(2);
  });

  it('choosing another check-in closes the small form', () => {
    const { c } = page();
    c.selectedCheckinKey = 'r1';
    c.openCorrectionEdit();
    c.selectCheckin('ok1');
    expect(c.checkinEdit).toBeNull();
  });
});

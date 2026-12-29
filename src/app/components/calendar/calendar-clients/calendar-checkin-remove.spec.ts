import { Subject, of, throwError } from 'rxjs';
import { CalendarCheckIn } from 'app/service/program-schedule.service';
import { CalendarClientsComponent } from './calendar-clients.component';

/**
 * 2026-12-29: a check-in is withdrawn, or its sends stopped, from the calendar's day panel, like a program: one short
 * window that names it, then the calendar reads its days again.
 */
describe('CalendarClientsComponent check-in withdrawn or stopped from the day panel', () => {
  const checkIn = (extra: Partial<CalendarCheckIn>): CalendarCheckIn => ({
    id: 'a1', formId: 'f1', title: 'Bilan hebdo', date: '2026-12-15', state: 'UPCOMING', reviewed: false,
    status: 'ASSIGNED', dueAt: null, submittedAt: null, assignedAt: '2026-12-08T09:00:00Z', repeats: false,
    hasAnswers: false, ...extra,
  });

  function calendar(options: { team?: boolean; canEdit?: boolean; answer?: boolean } = {}) {
    const c: any = Object.create(CalendarClientsComponent.prototype);
    const confirmDialog = jasmine.createSpyObj('ConfirmDialogService', ['ask']);
    confirmDialog.ask.and.returnValue(Promise.resolve(options.answer ?? true));
    const assignmentsApi = jasmine.createSpyObj('AssignmentsApiService', ['cancel']);
    assignmentsApi.cancel.and.returnValue(of(undefined));
    const formsApi = jasmine.createSpyObj('FormsApiService', ['deleteClientScheduleItem']);
    formsApi.deleteClientScheduleItem.and.returnValue(of(undefined));
    const toast = jasmine.createSpyObj('ToastService', ['show']);
    const changed$ = new Subject<void>();
    const changed = jasmine.createSpy('changed');
    changed$.subscribe(changed);
    Object.assign(c, {
      confirmDialog, assignmentsApi, formsApi, toast, checkInBusy: null,
      programSchedule: { changed$ },
      teamSpace: { isTeamSpace: () => !!options.team, canEdit: () => options.canEdit ?? true, canRead: () => true },
      translate: { instant: (key: string, params?: any) => (params ? `${key} ${JSON.stringify(params)}` : key), currentLang: 'fr' },
      selectedClient: 'c1',
    });
    Object.defineProperty(c, 'selectedClientRecord', { value: { id: 'c1', firstName: 'Sami', lastName: 'Ben Ali' } });
    return { c, confirmDialog, assignmentsApi, formsApi, toast, changed };
  }

  it('offers « Retirer ce questionnaire » on one sent and not answered, nothing on an answered one', () => {
    const { c } = calendar();
    expect(c.checkInAction(checkIn({}))).toBe('withdraw');
    expect(c.checkInAction(checkIn({ state: 'LATE' }))).toBe('withdraw');
    expect(c.checkInAction(checkIn({ state: 'RECEIVED', status: 'SUBMITTED', submittedAt: '2026-12-10T09:00:00Z' }))).toBeNull();
    // Sent back for a correction: the answers are there.
    expect(c.checkInAction(checkIn({ hasAnswers: true }))).toBeNull();
  });

  it('offers « Arrêter les envois » on a series to come, « Arrêter l\'envoi » on a single send', () => {
    const { c } = calendar();
    expect(c.checkInAction(checkIn({ state: 'PLANNED', status: 'PENDING', repeats: true }))).toBe('stop');
    expect(c.checkInAction(checkIn({ state: 'PLANNED', status: 'PENDING', repeats: false }))).toBe('stopOnce');
    // An older server says nothing: the series' words.
    expect(c.checkInAction(checkIn({ state: 'PLANNED', status: 'PENDING', repeats: undefined }))).toBe('stop');
  });

  it('offers nothing to an assistant who only reads « Suivi »', () => {
    const { c } = calendar({ team: true, canEdit: false });
    expect(c.checkInAction(checkIn({}))).toBeNull();
    expect(c.checkInAction(checkIn({ state: 'PLANNED', repeats: true }))).toBeNull();
  });

  it('« Retirer » asks once, naming the check-in, its day and the client, then withdraws it', async () => {
    const { c, confirmDialog, assignmentsApi, toast, changed } = calendar();
    await c.removeCheckIn(checkIn({}));

    const asked = confirmDialog.ask.calls.mostRecent().args[0];
    expect(asked.title).toBe('CHECKIN_REMOVE.WITHDRAW_TITLE');
    expect(asked.text).toBe('CHECKIN_REMOVE.WITHDRAW_TEXT');
    expect(asked.params.title).toBe('Bilan hebdo');
    expect(asked.params.client).toBe('Sami');
    expect(asked.params.date).toContain('8');
    expect(asked.params.date).not.toMatch(/\.$/);
    expect(assignmentsApi.cancel).toHaveBeenCalledWith('a1');
    expect(toast.show.calls.mostRecent().args[0].type).toBe('success');
    expect(changed).toHaveBeenCalled();
  });

  it('« Arrêter les envois » stops the series to come', async () => {
    const { c, confirmDialog, formsApi, assignmentsApi } = calendar();
    await c.removeCheckIn(checkIn({ id: 'plan-1', state: 'PLANNED', status: 'PENDING', repeats: true, assignedAt: null }));

    const asked = confirmDialog.ask.calls.mostRecent().args[0];
    expect(asked.title).toBe('CHECKIN_REMOVE.STOP_TITLE');
    expect(asked.confirm).toBe('CHECKIN_REMOVE.STOP');
    expect(formsApi.deleteClientScheduleItem).toHaveBeenCalledWith('plan-1');
    expect(assignmentsApi.cancel).not.toHaveBeenCalled();
  });

  it('nothing changes when the coach answers « Annuler »', async () => {
    const { c, assignmentsApi, changed } = calendar({ answer: false });
    await c.removeCheckIn(checkIn({}));
    expect(assignmentsApi.cancel).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it('the client answered meanwhile: it stays, said plainly, and the calendar reads it again', async () => {
    const { c, assignmentsApi, toast, changed } = calendar();
    assignmentsApi.cancel.and.returnValue(throwError(() => ({ status: 409, error: { code: 'CHECKIN_HAS_ANSWERS' } })));
    await c.removeCheckIn(checkIn({}));
    expect(toast.show.calls.mostRecent().args[0].title).toBe('CHECKIN_REMOVE.HAS_ANSWERS');
    expect(changed).toHaveBeenCalled();
  });
});

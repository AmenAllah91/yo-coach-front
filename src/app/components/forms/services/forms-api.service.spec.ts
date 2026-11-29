import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { FormDetails, FormSchedule, FormsApiService } from './forms-api.service';

describe('FormsApiService publish validation', () => {
  let service: FormsApiService;
  let http: HttpTestingController;

  const published = (schedule?: unknown): FormDetails => ({
    title: 'Weekly check-in',
    status: 'PUBLISHED',
    questions: [{ id: 'q1', type: 'TEXT', label: 'How was your week?', required: true, order: 0 }],
    ...(schedule === undefined ? {} : { schedule: schedule as FormSchedule }),
  });

  /** Runs createForm and reports either the request it sent or the error it refused with. */
  const create = (payload: FormDetails) => {
    let error: string | null = null;
    service.createForm(payload).subscribe({ error: (e: Error) => (error = e.message) });
    const sent = http.match(req => req.method === 'POST');
    sent.forEach(req => req.flush({}));
    return { sent: sent.length, error };
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(FormsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('automatic sending off', () => {
    it('publishes with an empty schedule (what the editor sends when « Envoi automatique » is off)', () => {
      expect(create(published({}))).toEqual({ sent: 1, error: null });
    });

    it('publishes on update with an empty schedule', () => {
      let error: string | null = null;
      service.updateForm('form-1', published({})).subscribe({ error: (e: Error) => (error = e.message) });
      const sent = http.match(req => req.method === 'PUT');
      sent.forEach(req => req.flush({}));
      expect({ sent: sent.length, error }).toEqual({ sent: 1, error: null });
    });

    it('publishes with no schedule or a null one', () => {
      expect(create(published())).toEqual({ sent: 1, error: null });
      expect(create(published(null))).toEqual({ sent: 1, error: null });
    });
  });

  describe('a real schedule is still checked', () => {
    it('publishes a complete weekly schedule', () => {
      expect(create(published({ frequency: 'WEEKLY', time: '09:00', daysOfWeek: ['MONDAY'] }))).toEqual({ sent: 1, error: null });
    });

    it('refuses a send time that is missing or invalid', () => {
      expect(create(published({ frequency: 'DAILY', time: '' }))).toEqual({
        sent: 0,
        error: 'An automatic check-in schedule requires a valid send time.',
      });
      expect(create(published({ frequency: 'DAILY', time: '25:00' }))).toEqual({
        sent: 0,
        error: 'An automatic check-in schedule requires a valid send time.',
      });
    });

    it('refuses a weekly or biweekly schedule without a weekday', () => {
      expect(create(published({ frequency: 'WEEKLY', time: '09:00', daysOfWeek: [] }))).toEqual({
        sent: 0,
        error: 'Weekly check-ins require a weekday.',
      });
      expect(create(published({ frequency: 'BIWEEKLY', time: '09:00' }))).toEqual({
        sent: 0,
        error: 'Biweekly check-ins require a weekday.',
      });
    });

    it('refuses a monthly schedule without a day of month between 1 and 31', () => {
      expect(create(published({ frequency: 'MONTHLY', time: '09:00', monthlyMode: 'SPECIFIC' }))).toEqual({
        sent: 0,
        error: 'Monthly check-ins require a day of month between 1 and 31.',
      });
      expect(create(published({ frequency: 'MONTHLY', time: '09:00', monthlyMode: 'SPECIFIC', monthlyDay: 32 }))).toEqual({
        sent: 0,
        error: 'Monthly check-ins require a day of month between 1 and 31.',
      });
    });
  });
});

import { TranslateService } from '@ngx-translate/core';
import { ClientScheduleItemDto } from '../../models/client-schedule.model';
import { DEFAULT_SEND_TIME, isRepeatingSend, plannedSendDate, scheduleRhythm, sendDate } from './schedule-rhythm';

/** How a planned check-in send is said, on the client profile and in « Programmés » (2026-12-09). */
describe('schedule-rhythm', () => {
  const translate = { instant: (key: string, params?: Record<string, unknown>) => params ? `${key}${JSON.stringify(params)}` : key } as unknown as TranslateService;
  const item = (extra: Partial<ClientScheduleItemDto>): ClientScheduleItemDto => ({
    kind: 'PLANNED', id: 'p1', formId: 'f1', formTitle: 'Bilan', dueAt: '2026-12-15T07:00:00Z', createdAt: '2026-12-09T10:00:00Z', ...extra,
  });

  it('a send planned once is never read as already sent', () => {
    const once = item({ source: 'ONE_TIME', schedule: null });
    expect(isRepeatingSend(once)).toBeFalse();
    expect(scheduleRhythm(translate, once)).toBe('SCHED.ONE_TIME_DETAIL');
    // A one-time send of a form that got a rhythm later still leaves once.
    expect(isRepeatingSend(item({ source: 'ONE_TIME', schedule: { frequency: 'WEEKLY' } }))).toBeFalse();
  });

  it('a series says its rhythm and its hour', () => {
    const weekly = item({ source: 'FORM_SCHEDULE', schedule: { frequency: 'WEEKLY', daysOfWeek: ['MONDAY'], time: '08:00:00' } });
    expect(isRepeatingSend(weekly)).toBeTrue();
    expect(scheduleRhythm(translate, weekly)).toBe('SCHED.WEEKLY_ON{"days":"DAY_MONDAY"} SCHED.AT_TIME{"time":"08:00"}');
  });

  it('gives the day and the hour it leaves, nothing without a date', () => {
    expect(sendDate('2026-12-15T07:00:00Z', 'fr')).toMatch(/15 déc\..*\d{2}:\d{2}/);
    expect(sendDate(null, 'fr')).toBe('');
    expect(sendDate('not a date', 'fr')).toBe('');
  });

  it("gives the client's day and hour when the zone is known (2026-12-22)", () => {
    expect(sendDate('2026-12-15T07:00:00Z', 'fr', 'America/Montreal')).toMatch(/15 déc\..*02:00/);
    expect(sendDate('2026-12-15T07:00:00Z', 'fr', 'Africa/Tunis')).toMatch(/15 déc\..*08:00/);
    // An unknown zone: the browser's, never an error.
    expect(sendDate('2026-12-15T07:00:00Z', 'fr', 'Nowhere/Town')).toBe(sendDate('2026-12-15T07:00:00Z', 'fr'));
    const tr = { instant: (_: string, p: { who: string }) => `(heure de ${p.who})` } as unknown as TranslateService;
    const other = new Date().getTimezoneOffset() === -840 ? 'Pacific/Honolulu' : 'Pacific/Kiritimati';
    expect(plannedSendDate(tr, item({ timeZone: other }), 'Julie', 'fr')).toMatch(/\(heure de Julie\)$/);
    const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(plannedSendDate(tr, item({ timeZone: mine }), 'Julie', 'fr')).not.toContain('Julie');
  });

  it('a later date leaves at 08:00 unless the coach changes it', () => {
    expect(DEFAULT_SEND_TIME).toBe('08:00');
  });
});

import { fileDayState } from './calendar-files';

/** Audit PDF/Excel du calendrier 2026-12-25, point 1: what the client did on a day of a PDF / Excel program. */
describe('fileDayState', () => {
  const plan = { fileDoneDates: ['2026-12-20', '2026-12-23T00:00:00'] };

  it('says « fait » on a day the client ticked', () => {
    expect(fileDayState(plan, '2026-12-20', '2026-12-25')).toBe('done');
    expect(fileDayState(plan, '2026-12-23', '2026-12-25')).toBe('done');
  });

  it('says « non coché » on a past day not ticked, « pas encore » today, nothing for a day to come', () => {
    expect(fileDayState(plan, '2026-12-21', '2026-12-25')).toBe('unticked');
    expect(fileDayState(plan, '2026-12-25', '2026-12-25')).toBe('today');
    expect(fileDayState(plan, '2026-12-26', '2026-12-25')).toBe('coming');
    expect(fileDayState({}, '2026-12-21', '2026-12-25')).toBe('unticked');
  });
});

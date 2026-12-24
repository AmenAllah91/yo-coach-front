import { localDate } from './program-schedule';

/** 2026-12-24: a day without hour is that day where the coach is (`new Date('2026-12-24')` is read in UTC). */
describe('localDate', () => {
  it('reads « 2026-12-24 » as that day here', () => {
    const day = localDate('2026-12-24')!;
    expect([day.getFullYear(), day.getMonth(), day.getDate(), day.getHours()]).toEqual([2026, 11, 24, 0]);
  });

  it('keeps a moment with its hour as it is', () => {
    expect(localDate('2026-12-24T10:15:00Z')!.getTime()).toBe(Date.UTC(2026, 11, 24, 10, 15));
  });

  it('copies a Date and refuses what is not a date', () => {
    const now = new Date(2026, 11, 24, 9);
    const copy = localDate(now)!;
    expect(copy).not.toBe(now);
    expect(copy.getTime()).toBe(now.getTime());
    expect(localDate('')).toBeNull();
    expect(localDate(null)).toBeNull();
    expect(localDate('pas une date')).toBeNull();
  });
});

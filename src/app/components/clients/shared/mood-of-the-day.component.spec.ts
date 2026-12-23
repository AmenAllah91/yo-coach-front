import { moodFace, moodWeek } from './mood-of-the-day.component';
import { isoDate } from '@shared/models/program-schedule';

describe('MoodOfTheDay', () => {
  it('the week is the last 7 days, today last, across the month', () => {
    const week = moodWeek(new Date(2027, 0, 2, 22, 30));
    expect(week.length).toBe(7);
    expect(isoDate(week[0])).toBe('2026-12-27');
    expect(isoDate(week[6])).toBe('2027-01-02');
  });

  it('three faces, a dot when there is none', () => {
    expect(moodFace(1)).toBe('😞');
    expect(moodFace(3)).toBe('🙂');
    expect(moodFace(undefined)).toBe('·');
    expect(moodFace(4)).toBe('·');
  });
});

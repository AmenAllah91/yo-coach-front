import { isOtherYear, yearIfOther } from './date-year';

describe('yearIfOther', () => {
  const today = new Date(2026, 10, 26);

  it('adds the year to a date of another year only', () => {
    expect(isOtherYear(new Date(2027, 6, 20), today)).toBeTrue();
    expect(isOtherYear(new Date(2026, 0, 1), today)).toBeFalse();
    expect(yearIfOther(new Date(2027, 6, 20), today)).toEqual({ year: 'numeric' });
    expect(yearIfOther(new Date(2026, 6, 20), today)).toEqual({});
  });

  it('« mar. 20 juil. 2027 » for a send next year', () => {
    const date = new Date(2027, 6, 20);
    const label = date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', ...yearIfOther(date, today) });
    expect(label).toContain('2027');
  });
});

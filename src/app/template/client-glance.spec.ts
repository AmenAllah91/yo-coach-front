import { adherenceLevel, adherenceTrend, daysSince, glanceReasons } from './client-glance';

describe('client-glance (fiche client lot C)', () => {
  it('gives the list\'s reasons, then « Assiduité faible », each with its button', () => {
    const reasons = glanceReasons({ clientId: 'c', noProgram: true, inactive: true, inactiveDays: 9, overdueCheckIns: 3, lowAdherence: true });
    expect(reasons.map((r) => [r.key, r.action])).toEqual([
      ['CLIENT_WATCH_CHECKIN_LATE_MANY', 'checkins'],
      ['CLIENT_WATCH_NO_PROGRAM', 'assign'],
      ['CLIENT_WATCH_INACTIVE_DAYS', 'message'],
      ['CLIENT_WATCH_LOW_ADHERENCE', 'message'],
    ]);
    expect(reasons[2].count).toBe(9);
    expect(glanceReasons({ clientId: 'c', expiredProgram: true })[0].actionKey).toBe('CLIENT_GLANCE_ACT_NEXT');
    expect(glanceReasons(null)).toEqual([]);
  });

  it('shows an arrow only for a move of 5 points or more', () => {
    expect(adherenceTrend({ clientId: 'c', rate: 80, previousRate: 60 })).toBe('up');
    expect(adherenceTrend({ clientId: 'c', rate: 50, previousRate: 70 })).toBe('down');
    expect(adherenceTrend({ clientId: 'c', rate: 72, previousRate: 70 })).toBeNull();
    expect(adherenceTrend({ clientId: 'c', rate: 72, previousRate: null })).toBeNull();
  });

  it('colours as the client list', () => {
    expect(adherenceLevel(40)).toBe('low');
    expect(adherenceLevel(60)).toBe('mid');
    expect(adherenceLevel(90)).toBe('good');
    expect(adherenceLevel(null)).toBe('none');
  });

  it('counts calendar days', () => {
    const now = new Date(2026, 11, 29, 9);
    expect(daysSince(new Date(2026, 11, 28, 23).toISOString(), now)).toBe(1);
    expect(daysSince(new Date(2026, 11, 29, 1).toISOString(), now)).toBe(0);
    expect(daysSince(null, now)).toBeNull();
  });
});

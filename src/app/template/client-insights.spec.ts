import {
  ClientTrends, attendanceTrend, eatenTrend, fenkoReviewRequest, trendsEmpty, weightLine, weightTrend, winsEmpty,
} from './client-insights';

function week(from: string, extra: Partial<ClientTrends['weeks'][number]> = {}) {
  return { from, to: from, ...extra };
}

function trends(weeks: ClientTrends['weeks'], extra: Partial<ClientTrends> = {}): ClientTrends {
  return { clientId: 'c', weeks, training: true, nutrition: true, tracking: true, ...extra };
}

describe('client insights (fiche client D1, D3, D4)', () => {
  it('attendance: one bar per week, empty when nothing was planned, the 8-week rate', () => {
    const result = attendanceTrend(trends([
      week('2026-11-02', { done: 3, planned: 4, rate: 75 }),
      week('2026-11-09', { done: 0, planned: 0 }),
      week('2026-11-16', { done: 2, planned: 2, rate: 100 }),
    ]))!;
    expect(result.bars.map((bar) => bar.label)).toEqual(['3/4', '–', '2/2']);
    expect(result.bars[1].height).toBeNull();
    expect(result.bars[0].tone).toBe('warn');
    expect(result.bars[2].tone).toBe('good');
    expect(result.rate).toBe(83);
  });

  it('attendance and eaten are not given to an assistant without the module', () => {
    const data = trends([week('2026-11-02', { done: 1, planned: 1 })], { training: false, nutrition: false });
    expect(attendanceTrend(data)).toBeNull();
    expect(eatenTrend(data)).toBeNull();
  });

  it('eaten: bars against the average target, the last week with meals for the line below', () => {
    const result = eatenTrend(trends([
      week('2026-11-02', { calories: 1800, loggedDays: 5, targetCalories: 2000, protein: 120 }),
      week('2026-11-09', { calories: null, loggedDays: 0 }),
      week('2026-11-16', { calories: 2600, loggedDays: 2, targetCalories: 2000 }),
    ]))!;
    expect(result.target).toBe(2000);
    expect(result.bars[1].height).toBeNull();
    expect(result.bars[0].tone).toBe('good');
    expect(result.bars[2].tone).toBe('bad');
    expect(result.bars[2].height).toBe(91);
    expect(result.targetHeight).toBe(70);
    expect(result.last?.from).toBe('2026-11-16');
  });

  it('weight: the weeks with a weigh-in, the change and the goal line when it is near', () => {
    const result = weightTrend(trends([
      week('2026-11-02', { weightKg: 82 }),
      week('2026-11-09'),
      week('2026-11-16', { weightKg: 80.5 }),
      week('2026-11-23', { weightKg: 79 }),
    ], { targetWeightKg: 75 }))!;
    expect(result.points.length).toBe(3);
    expect(result.change).toBe(-3);
    expect(result.points[0].x).toBe(12.5);
    expect(result.points[0].y).toBeLessThan(result.points[2].y);
    expect(result.goalY).not.toBeNull();
    expect(weightLine(result).split(' ').length).toBe(3);

    const far = weightTrend(trends([week('2026-11-02', { weightKg: 110 })], { targetWeightKg: 70 }))!;
    expect(far.goalY).withContext('a goal 40 kg away would flatten the curve').toBeNull();
  });

  it('a new client: one sentence instead of empty charts', () => {
    expect(trendsEmpty(trends([week('2026-11-02', { planned: 0, loggedDays: 0 })]))).toBeTrue();
    expect(trendsEmpty(trends([week('2026-11-02', { planned: 1, done: 0 })]))).toBeFalse();
  });

  it('wins: a run of 1 is not a win, a record or a habit is', () => {
    expect(winsEmpty({ streak: 1, bestStreak: 4, records: [], habits: [] })).toBeTrue();
    expect(winsEmpty({ streak: 3, bestStreak: 4, records: [], habits: [] })).toBeFalse();
    expect(winsEmpty({ streak: 0, bestStreak: 0, records: [], habits: [{ name: 'Eau', days: 5 }] })).toBeFalse();
    expect(winsEmpty(null)).toBeTrue();
  });

  it('the Fenko request names the client by id, the period, and asks for a message to reread', () => {
    const fr = fenkoReviewRequest('fr', { id: 'c1', fullName: 'Sami Ben Ali', firstName: 'Sami' }, 4);
    expect(fr).toContain('identifiant c1');
    expect(fr).toContain('4 dernières semaines');
    expect(fr).toContain('message pour Sami');
    expect(fr).toContain('relirai');
    const en = fenkoReviewRequest('en', { id: 'c1', fullName: 'Sami Ben Ali' }, 8);
    expect(en).toContain('last 8 weeks');
    expect(en).toContain('message to Sami Ben Ali');
    expect(fenkoReviewRequest('ar', { id: 'c1', fullName: 'Sami' }, 2)).toContain('آخر 2');
  });
});
